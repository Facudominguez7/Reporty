/** Reglas de selección y descarte de avisos de verificación en el mapa (#286). */
import type { UbicacionPrecisa } from "@/lib/geolocalizacion/ubicacion-precisa"
import { dentroDePosadas, RADIO_CERCANOS_MINIMO, type ElementoCercano } from "@/lib/map/cercanos"

export const DISTANCIA_AVISO_VERIFICAR_M = 60
export const PRECISION_MAXIMA_VERIFICAR_M = 30
export const RADIO_CONSULTA = RADIO_CERCANOS_MINIMO
export const DESCARTE_AVISO_MS = 24 * 60 * 60 * 1000
export const MOVIMIENTO_MINIMO_CONSULTA_M = 10
export const INTERVALO_MINIMO_CONSULTA_MS = 5_000
export const INTERVALO_ACTUALIZAR_CONSULTA_MS = 60_000

const CLAVE_DESCARTES = "reporty:verificar-cerca-descartes"
type Descartes = Record<number, number>
type ReporteCercano = ElementoCercano & { tipo: "reporte" }

/** Solo sirve una lectura dentro del mapa con precisión suficiente. */
export function ubicacionAptaParaVerificar(ubicacion: UbicacionPrecisa | null): ubicacion is UbicacionPrecisa {
  return ubicacion !== null && dentroDePosadas(ubicacion.lat, ubicacion.lon) &&
    ubicacion.precision >= 0 && ubicacion.precision <= PRECISION_MAXIMA_VERIFICAR_M
}

/** De los resultados de esa lectura, filtra reportes dentro del umbral. */
export function reportesEnDistanciaDeVerificar(cercanos: readonly ElementoCercano[]): ReporteCercano[] {
  return cercanos.filter((elemento): elemento is ReporteCercano =>
    elemento.tipo === "reporte" && elemento.metros >= 0 && elemento.metros <= DISTANCIA_AVISO_VERIFICAR_M,
  )
}

/** Elige el único reporte más cercano; si no se pudo leer su disponibilidad, no lo ofrece. */
export function seleccionarReporteCercano(
  ubicacion: UbicacionPrecisa | null,
  cercanos: readonly ElementoCercano[],
  disponibilidad: Readonly<Partial<Record<number, string | null>>>,
  descartes: Readonly<Descartes>,
  ahora: number,
): ReporteCercano | null {
  if (!ubicacionAptaParaVerificar(ubicacion)) return null
  let elegido: ReporteCercano | null = null
  for (const reporte of reportesEnDistanciaDeVerificar(cercanos)) {
    if (ahora - descartes[reporte.id] < DESCARTE_AVISO_MS) continue
    const desde = disponibilidad[reporte.id]
    if (desde !== null && !(desde && Date.parse(desde) <= ahora)) continue
    if (!elegido || reporte.metros < elegido.metros) elegido = reporte
  }
  return elegido
}

/** Lee solo descartes vigentes, tolerando almacenamiento inaccesible o datos rotos. */
export function leerDescartesVerificar(almacen: Pick<Storage, "getItem"> | undefined, ahora: number): Descartes {
  try {
    const guardado: unknown = JSON.parse(almacen?.getItem(CLAVE_DESCARTES) ?? "{}")
    if (!guardado || typeof guardado !== "object" || Array.isArray(guardado)) return {}
    return Object.fromEntries(Object.entries(guardado).filter(([id, fecha]) =>
      /^[1-9]\d*$/.test(id) && typeof fecha === "number" && fecha <= ahora && ahora - fecha < DESCARTE_AVISO_MS,
    ))
  } catch {
    return {}
  }
}

/** Persiste únicamente IDs y fechas; sin almacenamiento, devuelve el descarte para esta visita. */
export function guardarDescarteVerificar(almacen: Pick<Storage, "getItem" | "setItem"> | undefined, id: number, ahora: number): Descartes {
  const descartes = { ...leerDescartesVerificar(almacen, ahora), [id]: ahora }
  try {
    almacen?.setItem(CLAVE_DESCARTES, JSON.stringify(descartes))
  } catch {
    // El mapa igualmente puede recordarlo mientras esté abierto.
  }
  return descartes
}
