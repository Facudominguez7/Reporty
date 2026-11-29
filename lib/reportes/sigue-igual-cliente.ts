/**
 * Lectura por lote del estado «Sigue igual» desde el navegador: las tarjetas que se montan
 * juntas comparten un solo pedido a `/api/reportes/sigue-igual`.
 */
import { MAXIMO_REPORTES_SIGUE_IGUAL, type EstadoSigueIgual, type LecturaSigueIgual, type ParticipacionSigueIgual } from "./sigue-igual"

type Pendiente = { id: number; resolver: (estado: EstadoSigueIgual | null) => void }

let pendientes: Pendiente[] = []

/** Pide un grupo de reportes y resuelve cada uno; ante un error todos quedan sin estado. */
async function pedirGrupo(grupo: Pendiente[]) {
  try {
    const ids = [...new Set(grupo.map(({ id }) => id))]
    const respuesta = await fetch(`/api/reportes/sigue-igual?ids=${ids.join(",")}`, { cache: "no-store" })
    if (!respuesta.ok) throw new Error(`Respuesta ${respuesta.status}`)
    const { participacion, reportes } = (await respuesta.json()) as {
      participacion: ParticipacionSigueIgual
      reportes: Record<string, LecturaSigueIgual>
    }
    for (const { id, resolver } of grupo) resolver(reportes[id] ? { ...reportes[id], participacion } : null)
  } catch (error) {
    console.error("Error al leer las verificaciones:", error)
    for (const { resolver } of grupo) resolver(null)
  }
}

/** Envía lo acumulado, en grupos que respetan el tope de la API. */
function enviarPendientes() {
  const lote = pendientes
  pendientes = []
  for (let i = 0; i < lote.length; i += MAXIMO_REPORTES_SIGUE_IGUAL) {
    void pedirGrupo(lote.slice(i, i + MAXIMO_REPORTES_SIGUE_IGUAL))
  }
}

/**
 * Lee el estado de un reporte, junto con los demás que se pidan en el mismo instante.
 *
 * @param reporteId - Reporte.
 * @returns El estado, o `null` si no se pudo leer o el reporte ya no existe.
 */
export function leerEstadoSigueIgual(reporteId: number): Promise<EstadoSigueIgual | null> {
  return new Promise((resolver) => {
    if (pendientes.length === 0) setTimeout(enviarPendientes, 0)
    pendientes.push({ id: reporteId, resolver })
  })
}
