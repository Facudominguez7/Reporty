"use client"

/** Busca reportes para verificar con las lecturas que ya tiene el mapa, sin pedir ubicación. */
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { obtenerEstadoPushAction } from "@/app/cuenta/push-actions"
import { navegadorSoportaPush } from "@/lib/push/cliente"
import type { OptInVerificar } from "./aviso-verificar-cerca"
import {
  almacenLocalVerificar, mostrarNotificacionVerificar, permisoPendienteParaVerificar,
} from "./notificacion-verificar-cerca"

import type { UbicacionPrecisa } from "@/lib/geolocalizacion/ubicacion-precisa"
import { leerEstadoPermiso, pedirCercanos } from "@/lib/map/ubicacion-al-abrir"
import {
  guardarDescarteVerificar, leerDescartesVerificar, RADIO_CONSULTA,
  ubicacionAptaParaVerificar, type LecturaParaVerificar,
} from "@/lib/map/verificar-cerca"
import {
  comprobarReportes, conservarLote, demoraAutomatica, elegirAviso, fallaronTodasLasLecturas,
  mensajeInicioManual, mensajeResultadoManual, pedidoVigente, registrarResultadoAutomatico, reportesAComprobar, resolverLote, unirDescartes,
  type AvisoVerificar, type IntentoVerificar, type LoteVerificar, type MensajeVerificar,
} from "@/lib/map/orquestacion-verificar"
import type { EstadoSigueIgual } from "@/lib/reportes/sigue-igual"
import { leerEstadoSigueIgual } from "@/lib/reportes/sigue-igual-cliente"

/** Muestra únicamente el mensaje decidido por la orquestación. */
function mostrarMensaje(mensaje: MensajeVerificar | null) {
  if (mensaje) toast[mensaje.tipo](mensaje.texto)
}

/** Coordina la verificación y prepara el opt-in sin pedir permiso durante la visita al mapa. */
export function useVerificarCerca(ubicacion: LecturaParaVerificar | null) {
  const [habilitado, setHabilitado] = useState(false)
  const [operador, setOperador] = useState(false)
  const [lote, setLote] = useState<LoteVerificar | null>(null)
  const [optIn, setOptIn] = useState<OptInVerificar | null>(null)
  const control = useRef<AbortController | null>(null)
  const permitido = useRef(false)
  const ultimoPedido = useRef<IntentoVerificar | null>(null)
  const [reintentos, setReintentos] = useState(0)
  const [guardados, setGuardados] = useState<Record<number, number>>({})
  const [descartes, setDescartes] = useState<Record<number, number>>({})
  const [verificados, setVerificados] = useState<Partial<Record<number, string | null>>>({})
  const [instante, setInstante] = useState(0)
  const apta = ubicacionAptaParaVerificar(ubicacion) ? ubicacion : null
  const activa = habilitado && !operador
  const actual = useRef({ apta, descartes, verificados, lote })

  useEffect(() => {
    actual.current = { apta, descartes, verificados, lote }
  }, [apta, descartes, verificados, lote])

  useEffect(() => {
    let vigente = true
    let permiso: PermissionStatus | null = null
    let leido = false

    /** Apaga las búsquedas de inmediato, antes de que React vuelva a renderizar. */
    const actualizar = () => {
      const permitir = leido && document.visibilityState === "visible" && (!permiso || permiso.state === "granted")
      permitido.current = permitir
      if (!permitir) {
        const revocado = permiso && permiso.state !== "granted"
        if ((control.current || revocado) && ultimoPedido.current) ultimoPedido.current.reintentar = true
        control.current?.abort()
        control.current = null
        const estadoPermiso = permiso?.state
        setLote((anterior) => conservarLote(anterior, estadoPermiso))
      }
      setHabilitado(permitir)
    }

    void leerEstadoPermiso(navigator.permissions).then(({ seguimiento }) => {
      if (!vigente) return
      permiso = seguimiento
      leido = true
      permiso?.addEventListener("change", actualizar)
      actualizar()
    })
    document.addEventListener("visibilitychange", actualizar)
    return () => {
      vigente = false
      permitido.current = false
      permiso?.removeEventListener("change", actualizar)
      document.removeEventListener("visibilitychange", actualizar)
      control.current?.abort()
      ultimoPedido.current = null
    }
  }, [])

  /** Consulta una sola lectura y aplica la disponibilidad de la cuenta y del dispositivo. */
  const consultar = useCallback(async (origen: UbicacionPrecisa, manual: boolean) => {
    if (!permitido.current || document.visibilityState !== "visible") return
    control.current?.abort()
    const pedido = new AbortController()
    control.current = pedido
    const intento: IntentoVerificar = {
      origen, instante: Date.now(), reintentar: false, fallosConsecutivos: ultimoPedido.current?.fallosConsecutivos ?? 0,
    }
    ultimoPedido.current = intento

    /** Evita publicar el resultado de un pedido cancelado o de un mapa oculto. */
    const vigente = () => pedidoVigente(pedido.signal.aborted, permitido.current, document.visibilityState === "visible")
    /** Registra el resultado y despierta el programador aunque no llegue otra lectura. */
    const registrarResultado = (fallo: boolean, faltan = false) => {
      const registrado = registrarResultadoAutomatico(intento, { fallo, faltan, manual })
      ultimoPedido.current = registrado
      if (registrado.reintentar) setReintentos((total) => total + 1)
    }

    try {
      const resultados = await pedirCercanos({ lat: origen.lat, lon: origen.lon, radio: RADIO_CONSULTA, solo: "para-verificar" }, pedido.signal)
      if (!vigente()) return
      const antes = actual.current
      const inicio = Date.now()
      const estados = await comprobarReportes(resultados, leerEstadoSigueIgual, {
        anteriores: antes.lote?.estados ?? {}, verificados: antes.verificados, ahora: inicio,
        descartes: unirDescartes(leerDescartesVerificar(almacenLocalVerificar(), inicio), antes.descartes),
      })
      if (!vigente()) return
      const resultado = resolverLote(resultados, estados)
      setLote(resultado.lote)
      if (resultado.operador) {
        permitido.current = false
        setOperador(true)
        return
      }
      const ahora = Date.now()
      const persistidos = leerDescartesVerificar(almacenLocalVerificar(), ahora)
      setGuardados(persistidos)
      setInstante(ahora)
      const { apta, descartes, verificados } = actual.current
      const faltan = reportesAComprobar(resultados, {
        anteriores: estados, descartes: unirDescartes(persistidos, descartes), verificados, ahora,
      }).length > 0
      registrarResultado(fallaronTodasLasLecturas(estados), faltan)
      if (manual) {
        // Si hay un candidato pero no corresponde avisar por velocidad, no mostramos un mensaje vacío.
        const lectura = apta && { ...apta, velocidadMps: 0 }
        mostrarMensaje(mensajeResultadoManual(elegirAviso(resultado.lote, lectura, persistidos, descartes, verificados, ahora), estados, faltan))
      }
    } catch {
      if (vigente()) {
        registrarResultado(true)
        if (manual) mostrarMensaje(mensajeResultadoManual(null, null))
      }
    } finally {
      if (control.current === pedido) control.current = null
    }
  }, [])

  useEffect(() => {
    if (!activa || !apta) return
    let espera: ReturnType<typeof setTimeout>

    /** Programa un único pedido si hubo movimiento o si falló el anterior. */
    const programar = () => {
      const demora = demoraAutomatica(ultimoPedido.current, apta, Date.now())
      if (demora === null) return
      espera = setTimeout(() => {
        if (!permitido.current || document.visibilityState !== "visible") return
        // Una consulta manual pudo cambiar el origen o el tiempo de espera.
        if (demoraAutomatica(ultimoPedido.current, apta, Date.now()) !== 0) return programar()
        void consultar(apta, false)
      }, demora)
    }

    programar()
    return () => clearTimeout(espera)
  }, [activa, apta, consultar, reintentos])

  /** Comprueba la posición actual sin esperar el turno automático ni pedir permiso. */
  const verificarAhora = () => {
    if (operador || document.visibilityState !== "visible") return
    const mensaje = mensajeInicioManual(permitido.current, ubicacion)
    if (mensaje) return mostrarMensaje(mensaje)
    if (apta) void consultar(apta, true)
  }

  /** Recuerda el descarte durante 24 h, también sin acceso a localStorage en esta visita. */
  const cerrar = (id: number) => {
    const ahora = Date.now()
    const marcas = guardarDescarteVerificar(almacenLocalVerificar(), id, ahora)
    setDescartes((memoria) => unirDescartes(marcas, memoria))
    setInstante(ahora)
  }

  /** Respeta la próxima fecha devuelta por la acción existente. */
  const alVerificar = (id: number, estado: EstadoSigueIgual) => {
    setVerificados((anteriores) => ({ ...anteriores, [id]: estado.disponibleDesde }))
    setInstante(Date.now())
  }

  const avisoVisible = activa
    ? elegirAviso(lote, apta, guardados, descartes, verificados, Math.max(instante, apta?.instante ?? 0))
    : null
  const reporteVisible = useRef<AvisoVerificar["reporte"] | null>(null)
  const idVisible = avisoVisible?.reporte.id
  const hayAviso = Boolean(avisoVisible)

  useEffect(() => {
    if (!hayAviso || optIn || !permisoPendienteParaVerificar()) return
    let vigente = true

    void navigator.serviceWorker.ready.then(async (registro) => {
      if (!vigente || typeof registro.showNotification !== "function") return
      const estadoPush = navegadorSoportaPush() && registro.pushManager
        ? await obtenerEstadoPushAction().catch(() => null)
        : null
      if (vigente) setOptIn({ registro, clavePublica: estadoPush?.disponible ? estadoPush.clavePublica : null })
    }).catch(() => {})

    return () => { vigente = false }
  }, [hayAviso, optIn])

  useEffect(() => {
    reporteVisible.current = avisoVisible?.reporte ?? null
  }, [avisoVisible])

  useEffect(() => {
    const reporte = reporteVisible.current
    if (!reporte) return

    // Dispara solo al aparecer el aviso, no al actualizar la distancia del mismo reporte.
    const entrega = new AbortController()
    void mostrarNotificacionVerificar(reporte, entrega.signal, almacenLocalVerificar())
    return () => entrega.abort()
  }, [idVisible])

  return {
    aviso: avisoVisible,
    optIn,
    verificarAhora: operador ? undefined : verificarAhora,
    cerrar,
    alVerificar,
  }
}
