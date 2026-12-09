/** Reglas de selección y descarte de avisos de verificación en el mapa (#286). */
import type { UbicacionPrecisa } from "@/lib/geolocalizacion/ubicacion-precisa"
import { dentroDePosadas, describirDistancia, nombreElementoCercano, RADIO_CERCANOS_MINIMO, redondearCoordenada, type ElementoCercano } from "@/lib/map/cercanos"
import { distanciaEnMetros, type PuntoGeografico } from "@/lib/reportes/duplicados"
import { enlaceAccionRapida } from "@/lib/reportes/sigue-igual"

export const DISTANCIA_AVISO_VERIFICAR_M = 60
export const PRECISION_MAXIMA_VERIFICAR_M = 30
export const RADIO_CONSULTA = RADIO_CERCANOS_MINIMO
export const DESCARTE_AVISO_MS = 24 * 60 * 60 * 1000
const MOVIMIENTO_MINIMO_CONSULTA_M = RADIO_CONSULTA - DISTANCIA_AVISO_VERIFICAR_M
const INTERVALO_MINIMO_CONSULTA_MS = 15_000
const VELOCIDAD_MAXIMA_AVISO_MPS = 15 / 3.6
const BASE_MINIMA_VELOCIDAD_MS = 15_000
const BASE_MAXIMA_VELOCIDAD_MS = 2 * BASE_MINIMA_VELOCIDAD_MS

/** Lectura puntual del seguimiento GPS, con tiempo en ms y velocidad en m/s. */
export type LecturaParaVerificar = UbicacionPrecisa & { instante: number; velocidadMps: number | null }

/**
 * Prioriza la velocidad del GPS. Si falta, estima sobre 15–30 s: incluso dos errores
 * opuestos de 30 m dan como máximo 60 m / 15 s = 14,4 km/h en reposo. No resta la
 * precisión al desplazamiento: a 30 km/h en línea recta son al menos 65 m en 15 s
 * aun con esos mismos errores en contra del movimiento (15,6 km/h estimados).
 * La cota supone errores dentro de la precisión declarada; no mide curvas ni paradas.
 */
export function velocidadDeLectura(actual: LecturaParaVerificar, anterior: LecturaParaVerificar | null): number | null {
  if (actual.velocidadMps !== null && Number.isFinite(actual.velocidadMps) && actual.velocidadMps >= 0) return actual.velocidadMps
  if (!anterior || !ubicacionAptaParaVerificar(anterior) || !ubicacionAptaParaVerificar(actual)) return null
  const lapso = actual.instante - anterior.instante
  if (!(lapso >= BASE_MINIMA_VELOCIDAD_MS && lapso <= BASE_MAXIMA_VELOCIDAD_MS)) return null
  return distanciaEnMetros(anterior, actual) * 1000 / lapso
}

/** Mantiene la base larga y hasta cinco segundos de lecturas en memoria mientras el mapa está visible. */
export function crearEstimadorVelocidadVerificar(): (actual: LecturaParaVerificar | null) => number | null {
  let base: LecturaParaVerificar | null = null
  let relevo: LecturaParaVerificar | null = null

  let recientes: LecturaParaVerificar[] = []

  /** Renueva la base sin perder una referencia con al menos 15 s; null reinicia el seguimiento. */
  return (actual) => {
    if (actual === null || !ubicacionAptaParaVerificar(actual) || !Number.isFinite(actual.instante)) {
      base = relevo = null
      recientes = []
      return null
    }
    if (actual.instante < (recientes.at(-1)?.instante ?? actual.instante)) {
      base = relevo = null
      recientes = []
    }
    recientes = recientes.filter(({ instante }) => actual.instante > instante && actual.instante - instante <= 5000)
    /** Solo cuenta como rápida si supera tanto el margen de error como el umbral de velocidad. */
    const rapidezReciente = recientes.reduce((maxima, anterior) => {
      const metros = distanciaEnMetros(anterior, actual)
      return metros > anterior.precision + actual.precision
        ? Math.max(maxima, metros * 1000 / (actual.instante - anterior.instante)) : maxima
    }, 0)
    recientes.push(actual)
    if (relevo && actual.instante - relevo.instante >= BASE_MINIMA_VELOCIDAD_MS) {
      base = relevo
      relevo = null
    }
    if (!base || actual.instante - base.instante > BASE_MAXIMA_VELOCIDAD_MS) {
      base = actual
      relevo = null
    }
    if (!relevo && actual.instante - base.instante >= BASE_MINIMA_VELOCIDAD_MS) relevo = actual
    const gps = velocidadDeLectura(actual, null)
    const larga = velocidadDeLectura(actual, base)
    return gps ?? (rapidezReciente > VELOCIDAD_MAXIMA_AVISO_MPS ? Math.max(rapidezReciente, larga ?? 0) : larga)
  }
}

/**
 * Usa el mismo punto redondeado que recibe el RPC para acotar la distancia real.
 * Sin velocidad conocida (ni del GPS ni estimada) no avisa: podría estar manejando.
 */
export function reporteVisibleParaVerificar(
  reporte: ReporteCercano,
  origen: PuntoGeografico,
  actual: LecturaParaVerificar | null,
): ReporteCercano | null {
  if (!ubicacionAptaParaVerificar(actual) || actual.velocidadMps === null || actual.velocidadMps > VELOCIDAD_MAXIMA_AVISO_MPS) return null
  const puntoConsultado = { lat: redondearCoordenada(origen.lat), lon: redondearCoordenada(origen.lon) }
  return reporte.metros + distanciaEnMetros(puntoConsultado, actual) <= DISTANCIA_AVISO_VERIFICAR_M ? reporte : null
}

/** Devuelve cuánto esperar para la consulta automática, o null si todavía falta moverse. */
export function demoraConsultaVerificar(
  anterior: { origen: PuntoGeografico; instante: number } | null,
  actual: PuntoGeografico,
  ahora: number,
): number | null {
  if (!anterior) return 0
  if (distanciaEnMetros(anterior.origen, actual) < MOVIMIENTO_MINIMO_CONSULTA_M) return null
  return Math.max(0, anterior.instante + INTERVALO_MINIMO_CONSULTA_MS - ahora)
}

/** Prepara el contenido de la notificación local de un reporte elegible. */
export function prepararNotificacionVerificar(
  reporte: ReporteCercano | null,
  permiso: NotificationPermission | undefined,
  ultima: number | undefined,
  ahora: number,
): { titulo: string; opciones: NotificationOptions & { vibrate: number[] } } | null {
  if (!reporte || permiso !== "granted" || (ultima !== undefined && ahora - ultima < DESCARTE_AVISO_MS)) return null

  return {
    titulo: `${nombreElementoCercano(reporte)} · ${describirDistancia(reporte.metros)}`,
    opciones: {
      body: "Verificá cuando estés en un lugar seguro y no estés manejando.",
      icon: "/favicon_io/maskable-icon-192x192.png",
      lang: "es-AR",
      tag: `verificar-cerca-${reporte.id}`,
      vibrate: [150, 100, 150],
      data: { url: enlaceAccionRapida(reporte.id, "verificar", "/mapa") },
    },
  }
}

const CLAVE_DESCARTES = "reporty:verificar-cerca-descartes"
const CLAVE_NOTIFICACIONES = "reporty:verificar-cerca-notificaciones"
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

/** Escribe las marcas si el almacenamiento lo permite; también admite adaptadores de solo lectura. */
function persistirMarcas(almacen: Pick<Storage, "getItem"> | undefined, clave: string, marcas: Descartes): void {
  try {
    if (almacen && "setItem" in almacen && typeof almacen.setItem === "function") {
      almacen.setItem(clave, JSON.stringify(marcas))
    }
  } catch {
    // Aun si falla la escritura, se pueden usar las marcas vigentes en memoria.
  }
}

/** Lee marcas vigentes y purga las demás, salvo cuando la escritura siguiente ya las reemplaza. */
function leerMarcas(almacen: Pick<Storage, "getItem"> | undefined, clave: string, ahora: number, depurar = true): Descartes {
  try {
    const guardado: unknown = JSON.parse(almacen?.getItem(clave) ?? "{}")
    if (!guardado || typeof guardado !== "object" || Array.isArray(guardado)) return {}
    const entradas = Object.entries(guardado)
    const vigentes = entradas.filter(([id, fecha]) =>
      /^[1-9]\d*$/.test(id) && typeof fecha === "number" && fecha <= ahora && ahora - fecha < DESCARTE_AVISO_MS,
    )
    const marcas = Object.fromEntries(vigentes)
    if (depurar && vigentes.length < entradas.length) persistirMarcas(almacen, clave, marcas)
    return marcas
  } catch {
    return {}
  }
}

/** Persiste únicamente IDs y fechas, sin alterar las marcas de otros tipos de aviso. */
function guardarMarca(almacen: Pick<Storage, "getItem" | "setItem"> | undefined, clave: string, id: number, ahora: number): Descartes {
  const marcas = { ...leerMarcas(almacen, clave, ahora, false), [id]: ahora }
  persistirMarcas(almacen, clave, marcas)
  return marcas
}

/** Lee los descartes vigentes del aviso en el mapa y purga los vencidos. */
export function leerDescartesVerificar(almacen: Pick<Storage, "getItem"> | undefined, ahora: number): Descartes {
  return leerMarcas(almacen, CLAVE_DESCARTES, ahora)
}

/** Guarda un descarte del aviso en el mapa. */
export function guardarDescarteVerificar(almacen: Pick<Storage, "getItem" | "setItem"> | undefined, id: number, ahora: number): Descartes {
  return guardarMarca(almacen, CLAVE_DESCARTES, id, ahora)
}

/** Lee las notificaciones vigentes y purga las vencidas sin ocultar el aviso en el mapa. */
export function leerNotificacionesVerificar(almacen: Pick<Storage, "getItem"> | undefined, ahora: number): Descartes {
  return leerMarcas(almacen, CLAVE_NOTIFICACIONES, ahora)
}

/** Guarda una notificación sin registrar un descarte del aviso en el mapa. */
export function guardarNotificacionVerificar(almacen: Pick<Storage, "getItem" | "setItem"> | undefined, id: number, ahora: number): Descartes {
  return guardarMarca(almacen, CLAVE_NOTIFICACIONES, id, ahora)
}
