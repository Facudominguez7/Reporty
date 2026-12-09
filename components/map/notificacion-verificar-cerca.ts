/** Entrega el aviso cercano al service worker del navegador. */
import {
  DESCARTE_AVISO_MS, guardarNotificacionVerificar, leerNotificacionesVerificar,
  prepararNotificacionVerificar, type seleccionarReporteCercano,
} from "@/lib/map/verificar-cerca"

const ultimasEnMemoria = new Map<number, number>()
const notificacionesEnCurso = new Set<number>()
const entregadasEnSesion = new Set<number>()

/** Accede al almacenamiento sin romper el mapa si el navegador lo bloquea. */
export function almacenLocalVerificar() {
  try { return window.localStorage } catch { return undefined }
}

/** Indica si el navegador puede pedir permiso y todavía no recibió una decisión. */
export function permisoPendienteParaVerificar(): boolean {
  return typeof Notification !== "undefined" && typeof Notification.requestPermission === "function" &&
    Notification.permission === "default" && typeof navigator !== "undefined" && Boolean(navigator.serviceWorker)
}

/** Recuerda que el reporte ya se mostró, sin descartar su aviso en pantalla. */
export function recordarNotificacionVerificar(
  id: number,
  ahora: number,
  almacen?: Pick<Storage, "getItem" | "setItem">,
): void {
  for (const [anterior, instante] of ultimasEnMemoria) {
    if (ahora - instante >= DESCARTE_AVISO_MS) ultimasEnMemoria.delete(anterior)
  }
  ultimasEnMemoria.set(id, ahora)
  guardarNotificacionVerificar(almacen, id, ahora)
}

/** Deduplica el envío local y registra el plazo solo al confirmar la entrega. */
export async function mostrarNotificacionVerificar(
  reporte: NonNullable<ReturnType<typeof seleccionarReporteCercano>>,
  senal: AbortSignal,
  almacen?: Pick<Storage, "getItem" | "setItem">,
): Promise<void> {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || !navigator.serviceWorker) return

    const registro = await navigator.serviceWorker.ready
    if (senal.aborted || document.visibilityState !== "visible" || typeof registro.showNotification !== "function") return

    const ahora = Date.now()
    const ultima = leerNotificacionesVerificar(almacen, ahora)[reporte.id]
    const ultimaEnMemoria = ultimasEnMemoria.get(reporte.id)
    const marca = ultima === undefined ? ultimaEnMemoria : Math.max(ultima, ultimaEnMemoria ?? ultima)
    const mensaje = prepararNotificacionVerificar(reporte, Notification.permission, marca, ahora)
    if (!mensaje || notificacionesEnCurso.has(reporte.id) || entregadasEnSesion.has(reporte.id)) return

    notificacionesEnCurso.add(reporte.id)
    try {
      await registro.showNotification(mensaje.titulo, mensaje.opciones)
      // La entrega ya ocurrió: ni el aborto posterior ni un fallo de disco la deshacen.
      entregadasEnSesion.add(reporte.id)
      recordarNotificacionVerificar(reporte.id, Date.now(), almacen)
    } finally {
      notificacionesEnCurso.delete(reporte.id)
    }
  } catch {
    // El aviso del mapa sigue disponible aunque el dispositivo no pueda notificar.
  }
}
