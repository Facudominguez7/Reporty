/** Decisiones de la verificación cercana, sin depender de React ni del navegador. */
import type { UbicacionPrecisa } from "@/lib/geolocalizacion/ubicacion-precisa"
import type { EstadoSigueIgual } from "@/lib/reportes/sigue-igual"
import { distanciaEnMetros } from "@/lib/reportes/duplicados"
import { redondearCoordenada, type ElementoCercano } from "./cercanos"
import {
  demoraConsultaVerificar, DESCARTE_AVISO_MS, RADIO_CONSULTA, reporteVisibleParaVerificar,
  seleccionarReporteCercano, ubicacionAptaParaVerificar, type LecturaParaVerificar,
} from "./verificar-cerca"

type Marcas = Record<number, number>
type Estados = Partial<Record<number, EstadoSigueIgual | null>>
type ContextoComprobacion = { anteriores: Estados; descartes: Marcas; verificados: Partial<Record<number, string | null>>; ahora: number }
export type AvisoVerificar = {
  reporte: NonNullable<ReturnType<typeof seleccionarReporteCercano>>
  estado: EstadoSigueIgual
}
export type LoteVerificar = { candidatos: readonly ElementoCercano[]; estados: Estados }
export type IntentoVerificar = { origen: UbicacionPrecisa; instante: number; reintentar: boolean; fallosConsecutivos?: number }
export type MensajeVerificar = { tipo: "info" | "error"; texto: string }

/** No aplica resultados de pedidos cancelados ni fuera del mapa visible. */
export function pedidoVigente(cancelado: boolean, habilitado: boolean, visible: boolean) {
  return !cancelado && habilitado && visible
}

/** La revocación descarta lo buscado; ocultar solo suspende la presentación. */
export function conservarLote(lote: LoteVerificar | null, permiso: PermissionState | undefined) {
  return permiso && permiso !== "granted" ? null : lote
}

/** Une los descartes sin pisar una marca más reciente del mismo dispositivo. */
export function unirDescartes(guardados: Marcas, memoria: Marcas): Marcas {
  const unidos = { ...guardados }
  for (const [id, fecha] of Object.entries(memoria)) unidos[Number(id)] = Math.max(fecha, unidos[Number(id)] ?? fecha)
  return unidos
}

/** Prioriza hasta tres reportes del radio que aún necesitan una comprobación. */
export function reportesAComprobar(resultados: readonly ElementoCercano[], contexto?: ContextoComprobacion) {
  return resultados.filter(({ id, tipo, metros }) => tipo === "reporte" && metros >= 0 && metros <= RADIO_CONSULTA &&
    (!contexto || (!Object.hasOwn(contexto.anteriores, id) &&
      !(contexto.ahora - contexto.descartes[id] < DESCARTE_AVISO_MS) &&
      !(Date.parse(contexto.verificados[id] ?? "") > contexto.ahora))))
    .sort((a, b) => a.metros - b.metros).slice(0, 3)
}

/** Avanza entre los candidatos y reintenta un fallo total solo tras agotar los no comprobados. */
export async function comprobarReportes(resultados: readonly ElementoCercano[],
  leer: (id: number) => Promise<EstadoSigueIgual | null>, contexto?: ContextoComprobacion): Promise<Estados> {
  let anteriores: Estados = {}
  for (const { id } of resultados) {
    if (contexto && Object.hasOwn(contexto.anteriores, id)) anteriores[id] = contexto.anteriores[id]
  }
  let candidatos = reportesAComprobar(resultados, contexto && { ...contexto, anteriores })
  if (!candidatos.length && contexto && fallaronTodasLasLecturas(anteriores)) {
    anteriores = {}
    candidatos = reportesAComprobar(resultados, { ...contexto, anteriores })
  }
  const estados = await Promise.allSettled(candidatos.map(async ({ id }) => leer(id)))
  return { ...anteriores, ...Object.fromEntries(candidatos.map(({ id }, indice) => {
    const estado = estados[indice]
    return [id, estado.status === "fulfilled" ? estado.value : null]
  })) }
}

/** Retiene el lote completo; un estado de operador invalida todo el resultado. */
export function resolverLote(candidatos: readonly ElementoCercano[], estados: Estados) {
  if (Object.values(estados).some((estado) => estado?.participacion === "no")) return { operador: true, lote: null }
  return { operador: false, lote: { candidatos, estados } }
}

/** Elige por distancia a la lectura actual y aplica los descartes y fechas más recientes. */
export function elegirAviso(lote: LoteVerificar | null, lectura: LecturaParaVerificar | null,
  guardados: Marcas, memoria: Marcas, verificados: Partial<Record<number, string | null>>, ahora: number): AvisoVerificar | null {
  if (!lote || !lectura || !ubicacionAptaParaVerificar(lectura)) return null
  const disponibilidad = Object.fromEntries(Object.entries(lote.estados).flatMap(([id, estado]) =>
    estado ? [[id, Object.hasOwn(verificados, id) ? verificados[Number(id)] : estado.disponibleDesde]] : [],
  ))
  const medidos = lote.candidatos.flatMap((reporte) => {
    const { lat, lon } = reporte
    return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon)
      ? [{ ...reporte, metros: distanciaEnMetros(lectura, { lat, lon }) }]
      : []
  })
  const reporte = seleccionarReporteCercano(lectura, medidos, disponibilidad, unirDescartes(guardados, memoria), ahora)
  if (!reporte) return null
  // La distancia ya está medida desde la lectura actual: reutilizamos el filtro de velocidad
  // con origen y lectura coincidentes, sin sumar la cota de desplazamiento de una consulta vieja.
  const punto = { lat: redondearCoordenada(lectura.lat), lon: redondearCoordenada(lectura.lon) }
  if (!reporteVisibleParaVerificar(reporte, punto, { ...lectura, ...punto })) return null
  const estado = lote.estados[reporte.id]
  return estado ? { reporte, estado: { ...estado, disponibleDesde: null } } : null
}

/** Cinco fallos alcanzan el tope: 15 s × 2⁴ = 4 minutos. */
const MAXIMO_FALLOS_PARA_DEMORA = 5

/** Una tanda pendiente usa el intervalo base; solo los fallos automáticos acumulan demora. */
export function registrarResultadoAutomatico(
  intento: IntentoVerificar,
  { fallo, faltan, manual }: { fallo: boolean; faltan: boolean; manual: boolean },
): IntentoVerificar & { fallosConsecutivos: number } {
  const anteriores = intento.fallosConsecutivos ?? 0
  const fallosConsecutivos = fallo ? Math.min(MAXIMO_FALLOS_PARA_DEMORA, anteriores + (manual ? 0 : 1)) : 0
  return { ...intento, reintentar: fallo || faltan, fallosConsecutivos }
}

/** Comparte el intervalo base con el flujo normal; los fallos consecutivos amplían la espera. */
export function demoraAutomatica(intento: IntentoVerificar | null, ubicacion: UbicacionPrecisa, ahora: number) {
  const exponente = Math.max(0, Math.min(MAXIMO_FALLOS_PARA_DEMORA, intento?.fallosConsecutivos ?? 0) - 1)
  return demoraConsultaVerificar(intento, ubicacion, ahora, intento?.reintentar, 2 ** exponente)
}

/** Sin candidatos no hay fallo; si todos los estados fallaron no se pudo comprobar nada. */
export function fallaronTodasLasLecturas(estados: Estados) {
  const valores = Object.values(estados)
  return valores.length > 0 && valores.every((estado) => !estado)
}

/** Explica por qué no se pudo iniciar la búsqueda manual sin volver a pedir permiso. */
export function mensajeInicioManual(habilitado: boolean, ubicacion: UbicacionPrecisa | null): MensajeVerificar | null {
  if (!habilitado || !ubicacion) return { tipo: "info", texto: "Todavía no tenemos tu ubicación en el mapa." }
  if (!ubicacionAptaParaVerificar(ubicacion)) return { tipo: "info", texto: "Necesitamos una ubicación más precisa para buscar reportes cerca tuyo." }
  return null
}

/** Resume la búsqueda manual solo si no quedó un aviso para mostrar. */
export function mensajeResultadoManual(aviso: AvisoVerificar | null, estados: Estados | null, faltan = false): MensajeVerificar | null {
  if (aviso || faltan) return null
  if (!estados) return { tipo: "error", texto: "No pudimos buscar reportes cerca tuyo. Probá de nuevo." }
  if (fallaronTodasLasLecturas(estados)) return { tipo: "error", texto: "No pudimos comprobar todos los reportes cercanos. Probá de nuevo." }
  return { tipo: "info", texto: "No hay reportes pendientes para verificar cerca tuyo." }
}
