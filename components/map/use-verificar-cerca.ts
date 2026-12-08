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
  demoraConsultaVerificar, guardarDescarteVerificar, leerDescartesVerificar,
  RADIO_CONSULTA, reportesEnDistanciaDeVerificar, reporteVisibleParaVerificar,
  seleccionarReporteCercano, ubicacionAptaParaVerificar, type LecturaParaVerificar,
} from "@/lib/map/verificar-cerca"
import type { EstadoSigueIgual } from "@/lib/reportes/sigue-igual"
import { leerEstadoSigueIgual } from "@/lib/reportes/sigue-igual-cliente"

type Aviso = {
  reporte: NonNullable<ReturnType<typeof seleccionarReporteCercano>>
  estado: EstadoSigueIgual
  origen: UbicacionPrecisa
}

/** Coordina la verificación y prepara el opt-in sin pedir permiso durante la visita al mapa. */
export function useVerificarCerca(ubicacion: LecturaParaVerificar | null) {
  const [habilitado, setHabilitado] = useState(false)
  const [operador, setOperador] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [optIn, setOptIn] = useState<OptInVerificar | null>(null)
  const control = useRef<AbortController | null>(null)
  const permitido = useRef(false)
  const ultimoPedido = useRef<{ origen: UbicacionPrecisa; instante: number } | null>(null)
  const descartes = useRef<Record<number, number>>({})
  const verificados = useRef<Record<number, string | null>>({})
  const apta = ubicacionAptaParaVerificar(ubicacion) ? ubicacion : null
  const activa = habilitado && !operador

  useEffect(() => {
    let vigente = true
    let permiso: PermissionStatus | null = null
    let leido = false

    /** Apaga las búsquedas de inmediato, antes de que React vuelva a renderizar. */
    const actualizar = () => {
      const permitir = leido && document.visibilityState === "visible" && (!permiso || permiso.state === "granted")
      permitido.current = permitir
      if (!permitir) control.current?.abort()
      if (permiso && permiso.state !== "granted") setAviso(null)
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
    ultimoPedido.current = { origen, instante: Date.now() }

    /** Evita publicar el resultado de un pedido cancelado o de un mapa oculto. */
    const vigente = () => !pedido.signal.aborted && permitido.current && document.visibilityState === "visible"

    try {
      const resultados = await pedirCercanos({ lat: origen.lat, lon: origen.lon, radio: RADIO_CONSULTA, solo: "para-verificar" }, pedido.signal)
      if (!vigente()) return
      const cercanos = reportesEnDistanciaDeVerificar(resultados)
      const estados = await Promise.all(cercanos.map(({ id }) => leerEstadoSigueIgual(id)))
      if (!vigente()) return
      if (estados.some((estado) => estado?.participacion === "no")) {
        permitido.current = false
        setOperador(true)
        setAviso(null)
        return
      }
      const porId = Object.fromEntries(cercanos.map(({ id }, indice) => [id, estados[indice]]))
      const disponibilidad = Object.fromEntries(cercanos.flatMap(({ id }) => {
        const estado = porId[id]
        return estado ? [[id, verificados.current[id] ?? estado.disponibleDesde]] : []
      }))
      const ahora = Date.now()
      const reporte = seleccionarReporteCercano(origen, cercanos, disponibilidad, {
        ...leerDescartesVerificar(almacenLocalVerificar(), ahora), ...descartes.current,
      }, ahora)
      const estado = reporte ? porId[reporte.id] : null
      setAviso(reporte && estado ? { reporte, estado: { ...estado, disponibleDesde: null }, origen } : null)
      if (manual && !reporte) {
        if (estados.some((estado) => !estado)) toast.error("No pudimos comprobar todos los reportes cercanos. Probá de nuevo.")
        else toast.info("No hay reportes pendientes para verificar cerca tuyo.")
      }
    } catch {
      if (vigente()) {
        setAviso(null)
        if (manual) toast.error("No pudimos buscar reportes cerca tuyo. Probá de nuevo.")
      }
    }
  }, [])

  useEffect(() => {
    if (!activa || !apta) return
    let espera: ReturnType<typeof setTimeout>

    /** Programa un único pedido, sin sondear mientras la persona no se mueva. */
    const programar = () => {
      const demora = demoraConsultaVerificar(ultimoPedido.current, apta, Date.now())
      if (demora === null) return
      espera = setTimeout(() => {
        if (!permitido.current || document.visibilityState !== "visible") return
        // Una consulta manual pudo cambiar el origen o el tiempo de espera.
        if (demoraConsultaVerificar(ultimoPedido.current, apta, Date.now()) !== 0) return programar()
        void consultar(apta, false)
      }, demora)
    }

    programar()
    return () => clearTimeout(espera)
  }, [activa, apta, consultar])

  /** Comprueba la posición actual sin esperar el turno automático ni pedir permiso. */
  const verificarAhora = () => {
    if (operador || document.visibilityState !== "visible") return
    if (!permitido.current || !ubicacion) return toast.info("Todavía no tenemos tu ubicación en el mapa.")
    if (!apta) return toast.info("Necesitamos una ubicación más precisa para buscar reportes cerca tuyo.")
    void consultar(apta, true)
  }

  /** Recuerda el descarte durante 24 h, también sin acceso a localStorage en esta visita. */
  const cerrar = (id: number) => {
    descartes.current = { ...descartes.current, ...guardarDescarteVerificar(almacenLocalVerificar(), id, Date.now()) }
    setAviso((anterior) => anterior?.reporte.id === id ? null : anterior)
  }

  /** Respeta la próxima fecha devuelta por la acción existente. */
  const alVerificar = (id: number, estado: EstadoSigueIgual) => {
    verificados.current[id] = estado.disponibleDesde
    setAviso((anterior) => anterior?.reporte.id === id ? null : anterior)
  }

  const avisoVisible = activa && aviso && reporteVisibleParaVerificar(aviso.reporte, aviso.origen, apta) ? aviso : null
  const reporteVisible = useRef<Aviso["reporte"] | null>(null)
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
