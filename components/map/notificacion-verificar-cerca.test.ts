/** Pruebas del envío local desde el navegador. */
import { afterEach, describe, expect, it, vi } from "vitest"

import { DESCARTE_AVISO_MS } from "@/lib/map/verificar-cerca"
import { mostrarNotificacionVerificar, recordarNotificacionVerificar } from "./notificacion-verificar-cerca"

const reporte = { tipo: "reporte", id: 7, titulo: "Bache", metros: 25 } as const

/** Simula las APIs sin tocar permisos ni almacenamiento reales. */
function simularNavegador(permiso: NotificationPermission) {
  const pedirPermiso = vi.fn()
  const mostrar = vi.fn().mockResolvedValue(undefined)
  const registro = { showNotification: mostrar }
  const listo = vi.fn(() => Promise.resolve(registro))
  const datos = new Map<string, string>()
  const almacen = {
    getItem: vi.fn((clave: string) => datos.get(clave) ?? null),
    setItem: vi.fn((clave: string, valor: string) => datos.set(clave, valor)),
  }
  vi.stubGlobal("Notification", { permission: permiso, requestPermission: pedirPermiso })
  vi.stubGlobal("navigator", { serviceWorker: { get ready() { return listo() } } })
  vi.stubGlobal("document", { visibilityState: "visible" })
  return { almacen, listo, mostrar, pedirPermiso }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("mostrarNotificacionVerificar", () => {
  it("usa el registro listo y no repite el aviso para el mismo reporte", async () => {
    const { almacen, listo, mostrar, pedirPermiso } = simularNavegador("granted")
    const senal = new AbortController().signal
    await Promise.all([
      mostrarNotificacionVerificar(reporte, senal, almacen),
      mostrarNotificacionVerificar({ ...reporte, metros: 20 }, senal, almacen),
    ])
    await mostrarNotificacionVerificar(reporte, senal, almacen)
    expect(listo).toHaveBeenCalled()
    expect(mostrar).toHaveBeenCalledExactlyOnceWith("Bache · a 25 m", expect.objectContaining({
      tag: "verificar-cerca-7", data: { url: "/reportes/7?returnTo=%2Fmapa&accion=verificar" },
    }))
    expect(almacen.setItem).toHaveBeenCalledOnce()
    expect(pedirPermiso).not.toHaveBeenCalled()
  })

  it("no pide permiso ni registra intentos si el permiso no está concedido", async () => {
    const { almacen, listo, mostrar, pedirPermiso } = simularNavegador("default")
    await mostrarNotificacionVerificar(reporte, new AbortController().signal, almacen)
    expect(listo).not.toHaveBeenCalled()
    expect(mostrar).not.toHaveBeenCalled()
    expect(pedirPermiso).not.toHaveBeenCalled()
    expect(almacen.setItem).not.toHaveBeenCalled()
  })

  it("no muestra ni registra un aviso que desaparece antes de que el registro esté listo", async () => {
    const { almacen, mostrar } = simularNavegador("granted")
    const control = new AbortController()
    const pendiente = mostrarNotificacionVerificar({ ...reporte, id: 9 }, control.signal, almacen)
    control.abort()
    await pendiente
    expect(mostrar).not.toHaveBeenCalled()
    expect(almacen.setItem).not.toHaveBeenCalled()
  })

  it("reserva en memoria mientras envía, libera al fallar y guarda solo al concretar el envío", async () => {
    const { almacen, mostrar } = simularNavegador("granted")
    const otroReporte = { ...reporte, id: 8 }
    const senal = new AbortController().signal
    const clave = "reporty:verificar-cerca-notificaciones"
    const entrega = Promise.withResolvers<void>()
    mostrar.mockReturnValueOnce(entrega.promise)
    const intento = mostrarNotificacionVerificar(otroReporte, senal, almacen)
    await mostrarNotificacionVerificar(otroReporte, senal, almacen)
    // Captura el estado antes de resolver para no dejar una promesa pendiente si falla el test.
    const guardadosDuranteEnvio = almacen.setItem.mock.calls.length
    entrega.reject(new Error("No disponible"))
    await expect(intento).resolves.toBeUndefined()
    expect(guardadosDuranteEnvio).toBe(0)
    expect(mostrar).toHaveBeenCalledOnce()
    expect(almacen.setItem).not.toHaveBeenCalled()
    expect(almacen.getItem(clave)).toBeNull()

    await mostrarNotificacionVerificar(otroReporte, senal, almacen)
    await mostrarNotificacionVerificar(otroReporte, senal, almacen)
    expect(mostrar).toHaveBeenCalledTimes(2)
    expect(almacen.setItem).toHaveBeenCalledOnce()
    expect(JSON.parse(almacen.getItem(clave)!)).toEqual({ 8: expect.any(Number) })
  })

  it("S22: conserva la entrega en la misma sesión si la página se oculta y falla la escritura", async () => {
    vi.useFakeTimers()
    const { almacen, mostrar } = simularNavegador("granted")
    const candidato = { ...reporte, id: 13 }
    const control = new AbortController()
    almacen.setItem.mockImplementation(() => { throw new Error("Almacenamiento bloqueado") })
    mostrar.mockImplementationOnce(async () => {
      vi.stubGlobal("document", { visibilityState: "hidden" })
      control.abort()
    })

    await expect(mostrarNotificacionVerificar(candidato, control.signal, almacen)).resolves.toBeUndefined()
    expect(almacen.setItem).toHaveBeenCalledOnce()
    expect(almacen.getItem("reporty:verificar-cerca-notificaciones")).toBeNull()

    vi.stubGlobal("document", { visibilityState: "visible" })
    await mostrarNotificacionVerificar(candidato, new AbortController().signal, almacen)
    vi.setSystemTime(Date.now() + DESCARTE_AVISO_MS)
    await mostrarNotificacionVerificar(candidato, new AbortController().signal, almacen)
    expect(mostrar).toHaveBeenCalledOnce()
    expect(almacen.setItem).toHaveBeenCalledOnce()
  })

  it("conserva la marca guardada al conceder permiso sin mostrar otra notificación", async () => {
    const { almacen, mostrar } = simularNavegador("granted")
    const id = 12
    const ahora = Date.now()
    recordarNotificacionVerificar(id, ahora, almacen)
    await mostrarNotificacionVerificar({ ...reporte, id }, new AbortController().signal, almacen)
    expect(mostrar).not.toHaveBeenCalled()
    expect(almacen.setItem).toHaveBeenCalledExactlyOnceWith(
      "reporty:verificar-cerca-notificaciones", JSON.stringify({ [id]: ahora }),
    )
  })

  it("no interrumpe el mapa si faltan las APIs", async () => {
    const { almacen, mostrar } = simularNavegador("granted")
    const senal = new AbortController().signal
    vi.stubGlobal("navigator", {})
    await expect(mostrarNotificacionVerificar({ ...reporte, id: 10 }, senal, almacen)).resolves.toBeUndefined()
    simularNavegador("granted")
    vi.stubGlobal("Notification", undefined)
    await expect(mostrarNotificacionVerificar({ ...reporte, id: 11 }, senal, almacen)).resolves.toBeUndefined()
    expect(almacen.setItem).not.toHaveBeenCalled()
    expect(mostrar).not.toHaveBeenCalled()
  })
})
