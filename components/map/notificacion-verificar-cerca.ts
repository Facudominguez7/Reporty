/** Entrega el aviso cercano al service worker del navegador. */
import {
  DESCARTE_AVISO_MS, guardarNotificacionVerificar, leerNotificacionesVerificar,
  prepararNotificacionVerificar, type seleccionarReporteCercano,
} from "@/lib/map/verificar-cerca"

const ultimasEnMemoria = new Map<number, number>()

/** Muestra la notificación local sin solicitar permisos ni afectar el aviso en pantalla. */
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
    if (!mensaje) return

    for (const [id, instante] of ultimasEnMemoria) {
      if (ahora - instante >= DESCARTE_AVISO_MS) ultimasEnMemoria.delete(id)
    }
    // Se reserva antes del envío para no repetirlo si dos avisos esperan el mismo registro.
    ultimasEnMemoria.set(reporte.id, ahora)
    guardarNotificacionVerificar(almacen, reporte.id, ahora)
    await registro.showNotification(mensaje.titulo, mensaje.opciones)
  } catch {
    // El aviso del mapa sigue disponible aunque el dispositivo no pueda notificar.
  }
}
