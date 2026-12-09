/** Pruebas del contenido visible del aviso de verificación. */
import { Children, createElement, type ComponentProps } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

import { toast } from "sonner"
import { guardarSuscripcionPushAction } from "@/app/cuenta/push-actions"
import { CLAVE_INVITACION_PUSH_DESCARTADA, debeOfrecerPush, descarteVigente } from "@/components/push/invitacion-push"
import { activarPushEnEsteDispositivo } from "@/lib/push/cliente"
import { AvisoVerificarCerca } from "./aviso-verificar-cerca"
import { mostrarNotificacionVerificar } from "./notificacion-verificar-cerca"

const textoOptIn = "Avisarme cuando pase cerca de otro"
const botones = vi.hoisted(() => new Map<string, () => unknown>())
const textoSoloLocal = "Solo quedaron activos los avisos cercanos con Reporty abierto."

vi.mock("sonner", () => ({ toast: { info: vi.fn() } }))

vi.mock("@/app/cuenta/push-actions", () => ({
  guardarSuscripcionPushAction: vi.fn(async () => ({ success: true })),
}))

vi.mock("@/lib/push/cliente", async (importar) => {
  const real = await importar<typeof import("@/lib/push/cliente")>()
  return { ...real, activarPushEnEsteDispositivo: vi.fn(real.activarPushEnEsteDispositivo) }
})

vi.mock("@/components/ui/button", async (importar) => {
  const real = await importar<typeof import("@/components/ui/button")>()
  return {
    /** Captura la acción real del botón sin cambiar el HTML. */
    Button: (props: ComponentProps<typeof real.Button>) => {
      const texto = Children.toArray(props.children).find((hijo) => typeof hijo === "string")
      const alTocar = props.onClick
      if (texto && alTocar) botones.set(texto, () => Reflect.apply(alTocar, undefined, []))
      return createElement(real.Button, props)
    },
  }
})

afterEach(() => {
  botones.clear()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Simula un registro disponible, con almacenamiento aislado y el permiso del navegador. */
function navegador(permiso: NotificationPermission, alPedir = permiso) {
  const guardar = new Map<string, string>()
  const localStorage = {
    getItem: (clave: string) => guardar.get(clave) ?? null,
    setItem: vi.fn((clave: string, valor: string) => { guardar.set(clave, valor) }),
  }
  const notificacion = {
    permission: permiso,
    requestPermission: vi.fn(async () => {
      notificacion.permission = alPedir
      return alPedir
    }),
  }
  const desuscribir = vi.fn(async () => { vigente = null; return true })
  const suscripcion = { toJSON: () => ({ endpoint: "https://example.com/push" }), unsubscribe: desuscribir }
  let vigente: typeof suscripcion | null = null
  const suscribir = vi.fn(async () => { vigente = suscripcion; return suscripcion })
  const mostrar = vi.fn(async () => {})
  const registro = { showNotification: mostrar, pushManager: { subscribe: suscribir, getSubscription: async () => vigente } } as unknown as ServiceWorkerRegistration
  vi.stubGlobal("Notification", notificacion)
  vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve(registro) } })
  vi.stubGlobal("window", { localStorage })
  vi.stubGlobal("document", { visibilityState: "visible" })
  return { notificacion, localStorage, mostrar, suscribir, desuscribir, optIn: { registro, clavePublica: "AQID" as string | null } }
}

vi.mock("@/app/reportes/[id]/sigue-igual-actions", () => ({
  registrarSigueIgualAction: vi.fn(),
  deshacerSigueIgualAction: vi.fn(),
}))

describe("AvisoVerificarCerca", () => {
  const reporte = { tipo: "reporte", id: 7, titulo: "Bache de la esquina", metros: 25, estadoId: 1 } as const
  const estado = { vecinos: 0, reparados: 0, opinion: null, disponibleDesde: null, deshacible: false, fotoEnVerificacion: false } as const

  /** Renderiza el aviso con el registro que el mapa preparó antes de habilitar el botón. */
  function renderizar(optIn: ReturnType<typeof navegador>["optIn"] | null, candidato = { ...reporte, id: reporte.id as number }) {
    const props = { reporte: candidato, estado: { ...estado, participacion: "si" as const }, onCerrar: vi.fn(), onVerificado: vi.fn(), optIn }
    return renderToStaticMarkup(createElement(AvisoVerificarCerca, props))
  }

  it.each(["default", "granted", "denied", "sin Notification", "sin registro"] as const)(
    "solo ofrece el permiso pendiente con soporte y registro (%s)",
    (caso) => {
      const { notificacion, localStorage, optIn } = navegador(caso === "granted" || caso === "denied" ? caso : "default")
      if (caso === "sin Notification") vi.stubGlobal("Notification", undefined)
      const html = renderizar(caso === "sin registro" ? null : optIn)
      expect(html.includes(textoOptIn)).toBe(caso === "default")
      expect(notificacion.requestPermission).not.toHaveBeenCalled()
      expect(activarPushEnEsteDispositivo).not.toHaveBeenCalled()
      expect(localStorage.setItem).not.toHaveBeenCalled()
    },
  )

  it.each(["granted", "denied", "default"] as const)(
    "usa el opt-in compartido solo al tocar y registra la decisión (%s)",
    async (decision) => {
      const { notificacion, localStorage, mostrar, optIn, suscribir } = navegador("default", decision)
      expect(renderizar(optIn)).toContain(textoOptIn)
      const tocar = botones.get(textoOptIn)
      expect(tocar).toBeDefined()
      const intento = tocar?.()
      expect(activarPushEnEsteDispositivo).toHaveBeenCalledOnce()
      expect(notificacion.requestPermission).toHaveBeenCalledOnce()
      expect(localStorage.getItem(CLAVE_INVITACION_PUSH_DESCARTADA)).toBeNull()
      await intento
      expect(renderizar(optIn).includes(textoOptIn)).toBe(decision === "default")
      expect(suscribir).toHaveBeenCalledTimes(decision === "granted" ? 1 : 0)
      const descartada = descarteVigente(localStorage.getItem(CLAVE_INVITACION_PUSH_DESCARTADA), Date.now())
      expect(descartada).toBe(true)
      expect(toast.info).not.toHaveBeenCalled()
      expect(debeOfrecerPush({ disponible: true, soportado: true, suscripto: false, permiso: "granted", descartada })).toBe(false)
      expect(mostrar).not.toHaveBeenCalled()
      if (decision === "granted") {
        const senal = new AbortController().signal
        await mostrarNotificacionVerificar(reporte, senal, localStorage)
        expect(mostrar).not.toHaveBeenCalled()
        await mostrarNotificacionVerificar({ ...reporte, id: 8 }, senal, localStorage)
        expect(mostrar).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.objectContaining({ tag: "verificar-cerca-8" }))
      } else {
        expect(localStorage.setItem).toHaveBeenCalledOnce()
      }
    },
  )

  it.each(["sin clave", "falló la suscripción", "el servidor rechazó", "el servidor no respondió"] as const)(
    "activa solo los avisos locales y permite reofrecer push (%s)",
    async (caso) => {
      const { notificacion, localStorage, mostrar, optIn, suscribir, desuscribir } = navegador("default", "granted")
      const fallo = new Error("Sin conexión")
      const consola = vi.spyOn(console, "error").mockImplementation(() => {})
      if (caso === "falló la suscripción") suscribir.mockRejectedValueOnce(fallo)
      const rechazo = caso === "el servidor rechazó"
      const sinRespuesta = caso === "el servidor no respondió"
      if (rechazo) vi.mocked(guardarSuscripcionPushAction).mockResolvedValueOnce({ success: false, error: "No se pudo guardar" })
      if (sinRespuesta) vi.mocked(guardarSuscripcionPushAction).mockRejectedValueOnce(fallo)
      const opciones = caso === "sin clave" ? { ...optIn, clavePublica: null } : optIn
      const cercano = { ...reporte, id: 70 + ["sin clave", "falló la suscripción", "el servidor rechazó", "el servidor no respondió"].indexOf(caso) }
      expect(renderizar(opciones, cercano)).toContain(textoOptIn)
      await botones.get(textoOptIn)?.()
      expect(notificacion.requestPermission).toHaveBeenCalledOnce()
      expect(renderizar(opciones)).not.toContain(textoOptIn)
      expect(suscribir).toHaveBeenCalledTimes(caso === "sin clave" ? 0 : 1)
      expect(guardarSuscripcionPushAction).toHaveBeenCalledTimes(rechazo || sinRespuesta ? 1 : 0)
      const descartada = descarteVigente(localStorage.getItem(CLAVE_INVITACION_PUSH_DESCARTADA), Date.now())
      const suscripto = Boolean(await optIn.registro.pushManager.getSubscription())
      expect(debeOfrecerPush({ disponible: true, soportado: true, suscripto, permiso: notificacion.permission, descartada })).toBe(true)
      expect(desuscribir).toHaveBeenCalledTimes(rechazo || sinRespuesta ? 1 : 0)
      expect(toast.info).toHaveBeenCalledExactlyOnceWith(textoSoloLocal)
      if (sinRespuesta || caso === "falló la suscripción") {
        expect(consola).toHaveBeenCalledExactlyOnceWith("No pudimos activar las notificaciones push:", fallo)
      } else expect(consola).not.toHaveBeenCalled()

      const senal = new AbortController().signal
      await mostrarNotificacionVerificar(cercano, senal, localStorage)
      expect(mostrar).not.toHaveBeenCalled()
      const siguiente = { ...cercano, id: cercano.id + 10 }
      await mostrarNotificacionVerificar(siguiente, senal, localStorage)
      expect(mostrar).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.objectContaining({ tag: `verificar-cerca-${siguiente.id}` }))
    },
  )

  it("espera a que el servidor guarde la suscripción para empezar el plazo", async () => {
    const { localStorage, optIn } = navegador("default", "granted")
    const guardado = Promise.withResolvers<{ success: true }>()
    vi.mocked(guardarSuscripcionPushAction).mockReturnValueOnce(guardado.promise)
    expect(renderizar(optIn)).toContain(textoOptIn)
    const intento = botones.get(textoOptIn)?.()
    await vi.waitFor(() => expect(guardarSuscripcionPushAction).toHaveBeenCalledOnce())
    expect(localStorage.getItem(CLAVE_INVITACION_PUSH_DESCARTADA)).toBeNull()
    guardado.resolve({ success: true })
    await intento
    expect(descarteVigente(localStorage.getItem(CLAVE_INVITACION_PUSH_DESCARTADA), Date.now())).toBe(true)
  })

  it("muestra el reporte, ambos accesos rápidos, el cierre y la recomendación", () => {
    const html = renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte, estado: { ...estado, participacion: "si" }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))
    expect(html).toContain("Bache de la esquina")
    expect(html).toContain("a 25 m")
    expect(html).toContain("Sigue igual")
    expect(html).toContain("Está reparado")
    expect(html).toContain("/reportes/7?returnTo=%2Fmapa&amp;accion=reparado")
    expect(html).toContain('aria-label="Cerrar aviso de verificación"')
    expect(html).toContain("Verificá cuando estés en un lugar seguro y no estés manejando.")
  })

  it.each([4, undefined])("solo ofrece Sigue igual si el reporte no acepta reparación (%s)", (estadoId) => {
    const candidato = { ...reporte, estadoId }
    const html = renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte: candidato, estado: { ...estado, participacion: "ingresar" }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))
    expect(html).toContain("Sigue igual")
    expect(html).not.toContain("Está reparado")
  })

  it("enlaza a la verificación de la foto existente sin ofrecer cargar otra", () => {
    const html = renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte, estado: { ...estado, participacion: "ingresar", fotoEnVerificacion: true }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))
    expect(html).toContain("Está reparado")
    expect(html).toContain("/reportes/7?returnTo=%2Fmapa&amp;accion=verificar")
  })

  it("ofrece el aviso sin foto cuando la persona todavía no confirmó su cuenta", () => {
    const html = renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte, estado: { ...estado, participacion: "confirmar" }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))
    expect(html).toContain("Está reparado</button>")
    expect(html).not.toContain("accion=reparado")
  })

  it("no muestra el aviso a un operador", () => {
    expect(renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte, estado: { ...estado, participacion: "no" }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))).toBe("")
  })
})
