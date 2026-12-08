"use client"

/**
 * Ubicación de la persona y lo que tiene cerca, al abrir el mapa (#297).
 *
 * Corre el flujo de `iniciarUbicacionAlAbrir` una sola vez por visita y, con la ubicación, pide
 * los cercanos del radio elegido. Después sigue a la persona mientras el mapa está a la vista: el
 * punto se mueve con cada lectura y los cercanos se vuelven a pedir cuando se alejó más de 100 m.
 * Si vuelve a la app después de moverse más de 100 m, pide que el mapa se centre otra vez en ella.
 * Al cambiar el radio o el punto de búsqueda cancela el pedido anterior.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"

import type { EstadoAvisoUbicacion } from "@/components/map/aviso-ubicacion-fallida"
import type { EstadoCercanos } from "@/components/map/panel-cercanos"
import { RADIO_CERCANOS_INICIAL, type ElementoCercano } from "@/lib/map/cercanos"
import {
  debeActualizarCercanos,
  debeCentrarAlVolver,
  debeReintentarAlVolver,
  iniciarUbicacionAlAbrir,
  leerEstadoPermiso,
  pedirCercanos,
  seguirUbicacion,
} from "@/lib/map/ubicacion-al-abrir"
import { velocidadDeLectura, type LecturaParaVerificar } from "@/lib/map/verificar-cerca"
import type { PuntoGeografico } from "@/lib/reportes/duplicados"
import { esUbicacionAproximada, type UbicacionPrecisa } from "@/lib/geolocalizacion/ubicacion-precisa"
import { detectarAppAndroid } from "@/lib/pwa/app-android"

/** El reintento muestra «Buscando…» al menos este tiempo: un error inmediato no se notaría. */
const MINIMO_BUSCANDO_MS = 800

/** Si el reintento tarda más, el aviso vuelve a mostrar qué revisar (se sigue escuchando igual). */
const MAXIMO_BUSCANDO_MS = 20_000

/**
 * Ídem en la app, donde Android puede bloquear la pantalla que confirma el permiso y el pedido queda
 * sin respuesta ni error: ahí esperar más no sirve, hay que avisar.
 */
const MAXIMO_BUSCANDO_APP_MS = 10_000

/** Al volver de Ajustes, Chrome tarda en reconocer el cambio: reintentar antes vuelve a fallar. */
const ESPERA_AL_VOLVER_MS = 2_000

/** El lugar donde corre la página no cambia: no hay nada que escuchar. */
const sinCambios = () => () => {}

/** Lee si la página corre dentro de la app Android. */
function leerEnApp(): boolean {
  try {
    return detectarAppAndroid(document.referrer, window.sessionStorage)
  } catch {
    // Con el almacenamiento bloqueado, leer `sessionStorage` ya falla.
    return false
  }
}

/**
 * Mantiene la ubicación de la persona, el radio elegido y los cercanos.
 *
 * @returns `ubicacion` (o `null` si no hay), `ubicacionParaVerificar` (se invalida al perder permiso, salir de Posadas u ocultar el mapa), `aproximada`, `avisoDenegado`, `avisoFallo` (su estado, o
 *   `null`) con `reintentarUbicacion`, `enApp`, `cerrarAviso`,
 *   `pedidoCentrar` (crece cuando el mapa debe volver a centrarse en la persona), `radio` y `setRadio`, `estado` y `cercanos` de la búsqueda, y `reintentar`.
 */
export function useUbicacionCercana() {
  const [ubicacion, setUbicacion] = useState<UbicacionPrecisa | null>(null)
  const [ubicacionParaVerificar, setUbicacionParaVerificar] = useState<LecturaParaVerificar | null>(null)
  // Punto de la última búsqueda de cercanos: solo cambia cuando la persona se alejó más de 100 m.
  const [puntoBusqueda, setPuntoBusqueda] = useState<PuntoGeografico | null>(null)
  const [avisoDenegado, setAvisoDenegado] = useState(false)
  const [avisoFallo, setAvisoFallo] = useState<EstadoAvisoUbicacion | null>(null)
  const enApp = useSyncExternalStore(sinCambios, leerEnApp, () => false)
  const [radio, setRadio] = useState<number>(RADIO_CERCANOS_INICIAL)
  // Resultado del último pedido que terminó, con la clave del pedido que lo trajo. Mientras la
  // clave vigente no coincide, la búsqueda está cargando (y se siguen mostrando los anteriores).
  const [busqueda, setBusqueda] = useState<{ clave: string; estado: EstadoCercanos; cercanos: ElementoCercano[] }>({
    clave: "",
    estado: "cargando",
    cercanos: [],
  })
  const [intento, setIntento] = useState(0)
  const clave = puntoBusqueda ? `${puntoBusqueda.lat},${puntoBusqueda.lon},${radio},${intento}` : ""

  // Última lectura conocida: al salir de la app queda como referencia para decidir si, al volver,
  // la persona se movió lo suficiente como para centrar el mapa en ella.
  const ultimaRef = useRef<UbicacionPrecisa | null>(null)

  /** Guarda una lectura nueva y mueve el punto de búsqueda si la persona se alejó lo suficiente. */
  const alUbicar = useCallback((nueva: UbicacionPrecisa) => {
    ultimaRef.current = nueva
    setUbicacion(nueva)
    setAvisoFallo(null)
    setAvisoDenegado(false)
    setPuntoBusqueda((anterior) =>
      anterior && !debeActualizarCercanos(anterior, nueva) ? anterior : { lat: nueva.lat, lon: nueva.lon },
    )
  }, [])

  // Corrida vigente del flujo: reintentar o salir del mapa la cancela.
  const controlRef = useRef<AbortController | null>(null)

  /** Corre el flujo de ubicación; cancela la corrida anterior si la hay. */
  const iniciar = useCallback((reintento: boolean) => {
    controlRef.current?.abort()
    const control = new AbortController()
    controlRef.current = control
    const inicio = performance.now()

    /** Muestra un error de esta corrida; en un reintento, después de que se vea «Buscando…». */
    const avisar = (mostrar: () => void) => {
      const espera = reintento ? Math.max(0, MINIMO_BUSCANDO_MS - (performance.now() - inicio)) : 0
      setTimeout(() => {
        if (!control.signal.aborted) mostrar()
      }, espera)
    }
    // Si cerró el aviso mientras se buscaba, el reintento no lo vuelve a abrir.
    const avisarFallo = () =>
      avisar(() => setAvisoFallo((estado) => (reintento ? estado && "insiste" : "fallo")))
    let aviso = false

    /** Pasó el máximo sin respuesta: en la app también se avisa si el primer pedido quedó colgado. */
    const alVencer = async () => {
      if (reintento) return setAvisoFallo((estado) => (estado === "buscando" ? "insiste" : estado))
      const { estado } = await leerEstadoPermiso(navigator.permissions)
      if (estado !== "granted" && !control.signal.aborted && !aviso && !ultimaRef.current) setAvisoFallo("fallo")
    }
    const enAppAhora = leerEnApp()
    const limite = reintento || enAppAhora
      ? setTimeout(() => {
          if (!control.signal.aborted) void alVencer()
        }, enAppAhora ? MAXIMO_BUSCANDO_APP_MS : MAXIMO_BUSCANDO_MS)
      : undefined

    void iniciarUbicacionAlAbrir({
      navegador: navigator,
      almacenSesion: window.sessionStorage,
      almacenLocal: window.localStorage,
      alUbicar,
      alAvisarDenegado: () => {
        aviso = true
        // En la app no hay candado junto a la dirección: sirven los pasos de Android.
        if (enAppAhora) return avisarFallo()
        avisar(() => {
          setAvisoFallo(null)
          setAvisoDenegado(true)
        })
      },
      alFallar: () => {
        aviso = true
        avisarFallo()
      },
      reintento,
      senal: control.signal,
    }).then(() => {
      clearTimeout(limite)
      // Terminó sin ubicación ni error (por ejemplo, fuera de Posadas): no queda «Buscando…».
      if (!aviso && !control.signal.aborted) setAvisoFallo(null)
    })
  }, [alUbicar])

  // Una sola corrida por montaje: StrictMode repite los efectos en desarrollo y, sin esto, la
  // primera corrida marcaba el aviso como mostrado y la segunda ya no lo mostraba. Por lo mismo la
  // cancelación se difiere: si el efecto se repite enseguida, la corrida sigue.
  const apagadoRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    clearTimeout(apagadoRef.current)
    if (!controlRef.current) iniciar(false)
    return () => {
      apagadoRef.current = setTimeout(() => controlRef.current?.abort(), 0)
    }
  }, [iniciar])

  // La persona tocó «Reintentar» en esta visita: quiere activar la ubicación.
  const pidioReintentarRef = useRef(false)

  /** Vuelve a pedir la ubicación mostrando «Buscando…». */
  const buscarDeNuevo = useCallback(() => {
    setAvisoDenegado(false)
    setAvisoFallo("buscando")
    iniciar(true)
  }, [iniciar])

  /** La persona tocó «Reintentar». */
  const reintentarUbicacion = useCallback(() => {
    pidioReintentarRef.current = true
    buscarDeNuevo()
  }, [buscarDeNuevo])

  // Con un aviso a la vista, al volver (por ejemplo, de Ajustes) se reintenta solo. Cuenta solo si
  // salió con el aviso ya mostrado: cerrar el diálogo de permiso no vuelve a abrirlo.
  const puedeVolver = avisoDenegado || avisoFallo === "fallo" || avisoFallo === "insiste"
  useEffect(() => {
    if (!puedeVolver) return
    let vigente = true
    let salio = false
    let espera: ReturnType<typeof setTimeout> | undefined

    /** Reintenta si corresponde según el permiso de este momento. */
    const reintentarSiCorresponde = async () => {
      const { estado } = await leerEstadoPermiso(navigator.permissions)
      if (!vigente) return
      if (debeReintentarAlVolver({ permiso: estado, enApp: leerEnApp(), pidioReintentar: pidioReintentarRef.current })) buscarDeNuevo()
    }
    const alCambiar = () => {
      clearTimeout(espera)
      if (document.visibilityState === "hidden") salio = true
      else if (salio) espera = setTimeout(reintentarSiCorresponde, ESPERA_AL_VOLVER_MS)
    }
    document.addEventListener("visibilitychange", alCambiar)
    return () => {
      vigente = false
      clearTimeout(espera)
      document.removeEventListener("visibilitychange", alCambiar)
    }
  }, [puedeVolver, buscarDeNuevo])

  // Crece cada vez que el mapa tiene que volver a centrarse en la persona.
  const [pedidoCentrar, setPedidoCentrar] = useState(0)

  // Con la primera ubicación ya dada (el permiso está aceptado), se sigue a la persona. Se apaga al
  // pasar a otra app o pestaña, para no gastar batería, y se retoma al volver.
  const hayUbicacion = ubicacion !== null
  useEffect(() => {
    if (!hayUbicacion || !navigator.geolocation) return
    let detener: (() => void) | null = null
    // Ubicación con la que la persona salió de la app; `null` mientras no salió.
    let alSalir: UbicacionPrecisa | null = null

    /** Recibe cada lectura; la primera después de volver decide si el mapa se centra. */
    const alMover = (nueva: UbicacionPrecisa) => {
      if (alSalir) {
        if (debeCentrarAlVolver(alSalir, nueva)) setPedidoCentrar((valor) => valor + 1)
        alSalir = null
      }
      alUbicar(nueva)
    }

    let anterior: LecturaParaVerificar | null = null

    /** Usa las lecturas consecutivas del seguimiento, incluso si React agrupa sus actualizaciones. */
    const alLeer = (nueva: LecturaParaVerificar) => {
      if (document.visibilityState !== "visible") return
      setUbicacionParaVerificar({ ...nueva, velocidadMps: velocidadDeLectura(nueva, anterior) })
      anterior = nueva
    }

    /** Invalida la lectura para el aviso sin borrar el punto histórico que muestra el mapa. */
    const invalidarVerificacion = () => {
      anterior = null
      setUbicacionParaVerificar(null)
    }

    /** Mantiene el único seguimiento GPS del mapa mientras está visible. */
    const actualizar = () => {
      if (document.visibilityState === "visible") {
        detener ??= seguirUbicacion(navigator.geolocation, alMover, invalidarVerificacion, alLeer)
      } else {
        invalidarVerificacion()
        if (detener) alSalir = ultimaRef.current
        detener?.()
        detener = null
      }
    }
    actualizar()
    document.addEventListener("visibilitychange", actualizar)
    return () => {
      document.removeEventListener("visibilitychange", actualizar)
      detener?.()
    }
  }, [hayUbicacion, alUbicar])

  useEffect(() => {
    if (!puntoBusqueda) return
    const control = new AbortController()
    pedirCercanos({ lat: puntoBusqueda.lat, lon: puntoBusqueda.lon, radio }, control.signal)
      .then((cercanos) => setBusqueda({ clave, estado: "listo", cercanos }))
      .catch(() => {
        if (!control.signal.aborted) setBusqueda({ clave, estado: "error", cercanos: [] })
      })
    return () => control.abort()
  }, [puntoBusqueda, radio, clave])

  const reintentar = useCallback(() => setIntento((valor) => valor + 1), [])
  const cerrarAviso = useCallback(() => {
    setAvisoDenegado(false)
    setAvisoFallo(null)
  }, [])

  return {
    ubicacion,
    ubicacionParaVerificar,
    aproximada: ubicacion ? esUbicacionAproximada(ubicacion.precision) : false,
    avisoDenegado,
    avisoFallo,
    enApp,
    reintentarUbicacion,
    cerrarAviso,
    pedidoCentrar,
    radio,
    setRadio,
    estado: busqueda.clave === clave ? busqueda.estado : ("cargando" as const),
    cercanos: busqueda.cercanos,
    reintentar,
  }
}
