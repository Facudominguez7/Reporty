import { beforeEach, describe, expect, it, vi, type Mock } from "vitest"

import type { UbicacionPrecisa } from "@/lib/geolocalizacion/ubicacion-precisa"

import {
  CLAVE_AVISO_UBICACION_DENEGADA,
  CLAVE_UBICACION_SIN_RESPUESTA,
  debeCentrarAlVolver,
  debeCentrarEnPersona,
  debeActualizarCercanos,
  debeEncuadrarRadio,
  debeReintentarAlVolver,
  iniciarUbicacionAlAbrir,
  pedirCercanos,
  seguirUbicacion,
} from "./ubicacion-al-abrir"

/** Almacenamiento en memoria con la forma de `Storage` que usa el flujo. */
function almacen() {
  const datos = new Map<string, string>()
  return {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => void datos.set(clave, valor),
  }
}

/** Geolocalización falsa que responde una lectura o un error en `watchPosition`. */
function geolocalizacion(respuesta: { lat: number; lon: number; precision: number } | { codigo: number }) {
  return {
    watchPosition: vi.fn((exito: PositionCallback, fallo?: PositionErrorCallback | null, _opciones?: PositionOptions) => {
      if ("codigo" in respuesta) fallo?.({ code: respuesta.codigo, message: "", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError)
      else exito({ coords: { latitude: respuesta.lat, longitude: respuesta.lon, accuracy: respuesta.precision } } as GeolocationPosition)
      return 1
    }),
    clearWatch: vi.fn(),
    getCurrentPosition: vi.fn(),
  }
}

/** Navegador falso con el estado de permiso dado (o sin Permissions API). */
function navegador(permiso: PermissionState | "sin-api", geo: ReturnType<typeof geolocalizacion>) {
  return {
    geolocation: geo as unknown as Geolocation,
    permissions: permiso === "sin-api" ? undefined : ({ query: vi.fn().mockResolvedValue({ state: permiso }) } as unknown as Permissions),
  }
}

const EN_POSADAS = { lat: -27.367891, lon: -55.896449, precision: 18 }

let sesion: ReturnType<typeof almacen>
let local: ReturnType<typeof almacen>
let alUbicar: Mock<(ubicacion: UbicacionPrecisa) => void>
let alAvisarDenegado: Mock<() => void>
let alFallar: Mock<() => void>

beforeEach(() => {
  sesion = almacen()
  local = almacen()
  alUbicar = vi.fn<(ubicacion: UbicacionPrecisa) => void>()
  alAvisarDenegado = vi.fn<() => void>()
  alFallar = vi.fn<() => void>()
})

/** Corre el flujo de apertura con el navegador dado. */
const abrir = (
  nav: Parameters<typeof iniciarUbicacionAlAbrir>[0]["navegador"],
  extra: { reintento?: boolean; senal?: AbortSignal } = {},
) => iniciarUbicacionAlAbrir({ navegador: nav, almacenSesion: sesion, almacenLocal: local, alUbicar, alAvisarDenegado, alFallar, ...extra })

/** Navegador con una geolocalización que no responde sola: la prueba emite lecturas y errores. */
function navegadorManual(permiso: PermissionState) {
  const llamadas: { exito: PositionCallback; fallo: PositionErrorCallback }[] = []
  const geo = {
    watchPosition: vi.fn((exito: PositionCallback, fallo: PositionErrorCallback, _opciones?: PositionOptions) => llamadas.push({ exito, fallo })),
    clearWatch: vi.fn(),
    getCurrentPosition: vi.fn(),
  }
  const estado = Object.assign(new EventTarget(), { state: permiso })
  const nav = { geolocation: geo as unknown as Geolocation, permissions: { query: vi.fn().mockResolvedValue(estado) } as unknown as Permissions }
  const leer = (indice: number, { lat, lon, precision } = EN_POSADAS) =>
    llamadas[indice].exito({ coords: { latitude: lat, longitude: lon, accuracy: precision } } as GeolocationPosition)
  const fallar = (indice: number, code: number) => llamadas[indice].fallo({ code } as GeolocationPositionError)
  return { nav, geo, estado, leer, fallar }
}

describe("ubicación al abrir el mapa", () => {
  it("con permiso dado, lee una sola vez sin preguntar y entrega la ubicación", async () => {
    const geo = geolocalizacion(EN_POSADAS)

    await abrir(navegador("granted", geo))

    expect(geo.watchPosition).toHaveBeenCalledTimes(1)
    // Tiempo máximo de 6 s, sin seguimiento continuo: la lectura termina y se limpia.
    expect(geo.watchPosition.mock.calls[0][2]).toMatchObject({ timeout: 6000 })
    expect(geo.clearWatch).toHaveBeenCalled()
    expect(alUbicar).toHaveBeenCalledWith(EN_POSADAS)
    expect(alAvisarDenegado).not.toHaveBeenCalled()
  })

  it("sin respuesta todavía, pide el permiso al abrir y, si se acepta, entrega la ubicación", async () => {
    const geo = geolocalizacion(EN_POSADAS)

    await abrir(navegador("prompt", geo))

    expect(geo.watchPosition).toHaveBeenCalledTimes(1)
    expect(alUbicar).toHaveBeenCalledWith(EN_POSADAS)
  })

  it("si la persona tarda más de 6 s en aceptar el permiso, lee apenas lo acepta", async () => {
    vi.useFakeTimers()
    try {
      // El diálogo sigue abierto: la primera lectura no recibe nada y vence a los 6 s.
      const lecturas: PositionCallback[] = []
      const geo = {
        watchPosition: vi.fn((exito: PositionCallback) => { lecturas.push(exito); return lecturas.length }),
        clearWatch: vi.fn(),
        getCurrentPosition: vi.fn(),
      }
      const estado = Object.assign(new EventTarget(), { state: "prompt" as PermissionState })
      const nav = { geolocation: geo as unknown as Geolocation, permissions: { query: vi.fn().mockResolvedValue(estado) } as unknown as Permissions }

      const flujo = abrir(nav)
      await vi.advanceTimersByTimeAsync(6000)
      expect(alUbicar).not.toHaveBeenCalled()

      // A los 9 s acepta: se lee una vez más y llega la ubicación.
      await vi.advanceTimersByTimeAsync(3000)
      estado.state = "granted"
      estado.dispatchEvent(new Event("change"))
      await vi.advanceTimersByTimeAsync(0)
      expect(geo.watchPosition).toHaveBeenCalledTimes(2)
      lecturas[1]({ coords: { latitude: EN_POSADAS.lat, longitude: EN_POSADAS.lon, accuracy: EN_POSADAS.precision } } as GeolocationPosition)
      await flujo

      expect(alUbicar).toHaveBeenCalledWith(EN_POSADAS)
      expect(sesion.getItem(CLAVE_UBICACION_SIN_RESPUESTA)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it("si después de vencer el tiempo la persona niega el permiso, no vuelve a leer", async () => {
    vi.useFakeTimers()
    try {
      const geo = { watchPosition: vi.fn(() => 1), clearWatch: vi.fn(), getCurrentPosition: vi.fn() }
      const estado = Object.assign(new EventTarget(), { state: "prompt" as PermissionState })
      const nav = { geolocation: geo as unknown as Geolocation, permissions: { query: vi.fn().mockResolvedValue(estado) } as unknown as Permissions }

      const flujo = abrir(nav)
      await vi.advanceTimersByTimeAsync(6000)
      estado.state = "denied"
      estado.dispatchEvent(new Event("change"))
      await flujo

      expect(geo.watchPosition).toHaveBeenCalledTimes(1)
      expect(alUbicar).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it("si se cierra el diálogo sin responder, no vuelve a pedirlo en esa sesión", async () => {
    await abrir(navegador("prompt", geolocalizacion({ codigo: 1 })))
    expect(sesion.getItem(CLAVE_UBICACION_SIN_RESPUESTA)).toBe("1")
    expect(alUbicar).not.toHaveBeenCalled()

    const otraVisita = geolocalizacion(EN_POSADAS)
    await abrir(navegador("prompt", otraVisita))
    expect(otraVisita.watchPosition).not.toHaveBeenCalled()
  })

  it("con permiso dado, lee aunque antes se haya cerrado el diálogo en la sesión", async () => {
    sesion.setItem(CLAVE_UBICACION_SIN_RESPUESTA, "1")
    const geo = geolocalizacion(EN_POSADAS)

    await abrir(navegador("granted", geo))

    expect(alUbicar).toHaveBeenCalledWith(EN_POSADAS)
  })

  it("con permiso negado, no lee y avisa una sola vez", async () => {
    const geo = geolocalizacion(EN_POSADAS)

    await abrir(navegador("denied", geo))
    await abrir(navegador("denied", geo))

    expect(geo.watchPosition).not.toHaveBeenCalled()
    expect(alAvisarDenegado).toHaveBeenCalledTimes(1)
    expect(local.getItem(CLAVE_AVISO_UBICACION_DENEGADA)).toBe("1")
  })

  it("sin Permissions API, llama directo a la geolocalización", async () => {
    const geo = geolocalizacion(EN_POSADAS)

    await abrir(navegador("sin-api", geo))

    expect(geo.watchPosition).toHaveBeenCalledTimes(1)
    expect(alUbicar).toHaveBeenCalledWith(EN_POSADAS)
  })

  it("si la Permissions API falla, también llama directo a la geolocalización", async () => {
    const geo = geolocalizacion(EN_POSADAS)
    const nav = { geolocation: geo as unknown as Geolocation, permissions: { query: vi.fn().mockRejectedValue(new TypeError("geolocation")) } as unknown as Permissions }

    await abrir(nav)

    expect(alUbicar).toHaveBeenCalledWith(EN_POSADAS)
  })

  it("fuera de Posadas no entrega la ubicación: el mapa no se mueve ni dibuja el punto", async () => {
    await abrir(navegador("granted", geolocalizacion({ lat: -34.6037, lon: -58.3816, precision: 10 })))

    expect(alUbicar).not.toHaveBeenCalled()
  })

  it("sin señal no entrega nada ni marca la sesión", async () => {
    await abrir(navegador("granted", geolocalizacion({ codigo: 2 })))

    expect(alUbicar).not.toHaveBeenCalled()
    expect(sesion.getItem(CLAVE_UBICACION_SIN_RESPUESTA)).toBeNull()
  })

  it("sin geolocalización en el navegador no hace nada", async () => {
    await abrir({ geolocation: undefined, permissions: undefined })

    expect(alUbicar).not.toHaveBeenCalled()
    expect(alAvisarDenegado).not.toHaveBeenCalled()
  })
})

describe("lectura que tarda más de 6 s", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    return () => void vi.useRealTimers()
  })

  it("con permiso dado, sigue escuchando y entrega la ubicación cuando llega", async () => {
    const { nav, geo, leer } = navegadorManual("granted")

    const flujo = abrir(nav)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(geo.watchPosition).toHaveBeenCalledTimes(2)
    expect(geo.watchPosition.mock.calls[1][2]).not.toHaveProperty("timeout")
    leer(1)
    await flujo

    expect(alUbicar).toHaveBeenCalledExactlyOnceWith(EN_POSADAS)
    expect(geo.clearWatch).toHaveBeenCalledWith(2)
    expect(alFallar).not.toHaveBeenCalled()
  })

  it("también sigue escuchando si el tiempo lo vence el navegador (código 3)", async () => {
    const { nav, leer, fallar } = navegadorManual("granted")

    const flujo = abrir(nav)
    await vi.advanceTimersByTimeAsync(0)
    fallar(0, 3)
    await vi.advanceTimersByTimeAsync(0)
    leer(1)
    await flujo

    expect(alUbicar).toHaveBeenCalledExactlyOnceWith(EN_POSADAS)
    expect(alFallar).not.toHaveBeenCalled()
  })

  it("si acepta tarde el permiso y la lectura también tarda, sigue escuchando", async () => {
    const { nav, estado, leer } = navegadorManual("prompt")

    const flujo = abrir(nav)
    await vi.advanceTimersByTimeAsync(9_000)
    estado.state = "granted"
    estado.dispatchEvent(new Event("change"))
    await vi.advanceTimersByTimeAsync(7_000)
    leer(2)
    await flujo

    expect(alUbicar).toHaveBeenCalledExactlyOnceWith(EN_POSADAS)
  })

  it("la lectura tardía fuera de Posadas no se entrega y apaga el GPS", async () => {
    const { nav, geo, leer } = navegadorManual("granted")

    const flujo = abrir(nav)
    await vi.advanceTimersByTimeAsync(6_000)
    leer(1, { lat: -34.6, lon: -58.38, precision: 10 })
    await flujo

    expect(alUbicar).not.toHaveBeenCalled()
    expect(geo.clearWatch).toHaveBeenCalledWith(2)
  })

  it("si la escucha da error, avisa para reintentar y apaga el GPS", async () => {
    const { nav, geo, fallar } = navegadorManual("granted")

    const flujo = abrir(nav)
    await vi.advanceTimersByTimeAsync(6_000)
    fallar(1, 2)
    await flujo

    expect(alFallar).toHaveBeenCalledTimes(1)
    expect(geo.clearWatch).toHaveBeenCalledWith(2)
  })

  it("al salir del mapa deja de escuchar y no entrega ni avisa nada", async () => {
    const { nav, geo, leer } = navegadorManual("granted")
    const control = new AbortController()

    const flujo = abrir(nav, { senal: control.signal })
    await vi.advanceTimersByTimeAsync(6_000)
    control.abort()
    await flujo
    leer(1)

    expect(geo.clearWatch).toHaveBeenCalledWith(2)
    expect(alUbicar).not.toHaveBeenCalled()
    expect(alFallar).not.toHaveBeenCalled()
  })

  it("si se sale del mapa antes de los 6 s, no empieza a escuchar", async () => {
    const { nav, geo } = navegadorManual("granted")
    const control = new AbortController()

    const flujo = abrir(nav, { senal: control.signal })
    await vi.advanceTimersByTimeAsync(1_000)
    control.abort()
    await vi.advanceTimersByTimeAsync(6_000)
    await flujo

    expect(geo.watchPosition).toHaveBeenCalledTimes(1)
    expect(alFallar).not.toHaveBeenCalled()
  })
})

describe("pedido con error", () => {
  it("avisa para reintentar con cualquier permiso: dado, sin responder o desconocido", async () => {
    await abrir(navegador("granted", geolocalizacion({ codigo: 1 })))
    await abrir(navegador("granted", geolocalizacion({ codigo: 2 })))
    await abrir(navegador("sin-api", geolocalizacion({ codigo: 2 })))
    await abrir(navegador("prompt", geolocalizacion({ codigo: 1 })))

    expect(alFallar).toHaveBeenCalledTimes(4)
  })

  it("al reintentar pide otra vez aunque la sesión esté marcada", async () => {
    sesion.setItem(CLAVE_UBICACION_SIN_RESPUESTA, "1")

    await abrir(navegador("prompt", geolocalizacion(EN_POSADAS)), { reintento: true })

    expect(alUbicar).toHaveBeenCalledWith(EN_POSADAS)
  })

  it("al reintentar con el permiso negado explica cómo activarlo aunque ya se haya avisado", async () => {
    local.setItem(CLAVE_AVISO_UBICACION_DENEGADA, "1")

    await abrir(navegador("denied", geolocalizacion(EN_POSADAS)), { reintento: true })

    expect(alAvisarDenegado).toHaveBeenCalledTimes(1)
  })
})

describe("debeReintentarAlVolver", () => {
  it("con el permiso dado reintenta siempre: no abre ningún diálogo", () => {
    for (const enApp of [true, false]) for (const pidioReintentar of [true, false]) {
      expect(debeReintentarAlVolver({ permiso: "granted", enApp, pidioReintentar })).toBe(true)
    }
  })

  it("en la app, donde el permiso sigue sin informarse, reintenta solo si la persona ya lo pidió", () => {
    expect(debeReintentarAlVolver({ permiso: "prompt", enApp: true, pidioReintentar: true })).toBe(true)
    expect(debeReintentarAlVolver({ permiso: "prompt", enApp: true, pidioReintentar: false })).toBe(false)
  })

  it("en el navegador nunca reabre solo el diálogo de permiso", () => {
    for (const permiso of ["prompt", "sin-api", "denied"] as const) {
      expect(debeReintentarAlVolver({ permiso, enApp: false, pidioReintentar: true })).toBe(false)
    }
  })

  it("con el permiso negado no reintenta", () => {
    expect(debeReintentarAlVolver({ permiso: "denied", enApp: true, pidioReintentar: true })).toBe(false)
  })
})

describe("debeCentrarEnPersona", () => {
  it("al cargar el mapa siempre centra en la persona, aunque el mapa se haya movido antes de la lectura", () => {
    expect(debeCentrarEnPersona({ hayFocoReporte: false })).toBe(true)
  })

  it("no centra si se llegó desde un reporte, para mostrar ese reporte", () => {
    expect(debeCentrarEnPersona({ hayFocoReporte: true })).toBe(false)
  })
})

describe("debeCentrarAlVolver", () => {
  const antes = { lat: -27.3671, lon: -55.8961 }

  it("centra en la persona si al volver a la app está a más de 100 m de donde la dejó", () => {
    // 0,0015° de latitud son unos 167 m.
    expect(debeCentrarAlVolver(antes, { lat: -27.3686, lon: -55.8961 })).toBe(true)
  })

  it("no mueve el mapa si al volver sigue cerca, para no pisar lo que estaba mirando", () => {
    // 0,0005° de latitud son unos 56 m.
    expect(debeCentrarAlVolver(antes, { lat: -27.3676, lon: -55.8961 })).toBe(false)
  })
})

describe("pedirCercanos", () => {
  it("manda la coordenada redondeada a 4 decimales en el cuerpo, nunca en la URL", async () => {
    const fetchFalso = vi.fn().mockResolvedValue(new Response(JSON.stringify({ cercanos: [{ tipo: "reporte", id: 7, titulo: "Bache", metros: 90 }] })))

    const cercanos = await pedirCercanos({ lat: -27.367891, lon: -55.896449, radio: 500 }, undefined, fetchFalso)

    const [url, opciones] = fetchFalso.mock.calls[0]
    expect(url).toBe("/api/mapa/cerca")
    expect(opciones.method).toBe("POST")
    expect(JSON.parse(opciones.body)).toEqual({ lat: -27.3679, lon: -55.8964, radio: 500 })
    expect(cercanos).toEqual([{ tipo: "reporte", id: 7, titulo: "Bache", metros: 90 }])
  })

  it("manda el modo de verificación solo cuando se pide", async () => {
    const fetchFalso = vi.fn().mockResolvedValue(new Response(JSON.stringify({ cercanos: [] })))
    const signal = new AbortController().signal

    await expect(pedirCercanos({ lat: -27.37, lon: -55.9, radio: 100, solo: "para-verificar" }, signal, fetchFalso)).resolves.toEqual([])
    const [url, opciones] = fetchFalso.mock.calls[0]
    expect(url).toBe("/api/mapa/cerca")
    expect(opciones.signal).toBe(signal)
    expect(JSON.parse(opciones.body)).toEqual({ lat: -27.37, lon: -55.9, radio: 100, solo: "para-verificar" })
  })

  it("lanza si el servidor responde con error", async () => {
    const fetchFalso = vi.fn().mockResolvedValue(new Response("{}", { status: 500 }))

    await expect(pedirCercanos({ lat: -27.37, lon: -55.9, radio: 500 }, undefined, fetchFalso)).rejects.toThrow()
  })
})

describe("debeEncuadrarRadio", () => {
  it("al elegir otro radio, encuadra el círculo: con uno más chico se acerca y con uno más grande se aleja", () => {
    expect(debeEncuadrarRadio({ radioAnterior: 500, radio: 300 })).toBe(true)
    expect(debeEncuadrarRadio({ radioAnterior: 500, radio: 1000 })).toBe(true)
  })

  it("con la primera ubicación decide debeCentrarEnPersona, y si el radio no cambió no se mueve", () => {
    expect(debeEncuadrarRadio({ radioAnterior: null, radio: 500 })).toBe(false)
    expect(debeEncuadrarRadio({ radioAnterior: 500, radio: 500 })).toBe(false)
  })
})

describe("seguirUbicacion", () => {
  /** Geolocalización falsa que guarda el callback del seguimiento para emitir lecturas. */
  function geoSeguimiento() {
    let emitir: PositionCallback = () => {}
    const geo = {
      watchPosition: vi.fn((exito: PositionCallback) => {
        emitir = exito
        return 7
      }),
      clearWatch: vi.fn(),
      getCurrentPosition: vi.fn(),
    }
    /** Emite una lectura del mismo reloj y con la misma velocidad que informa el GPS. */
    const leer = (lat: number, lon: number, precision = 10, speed: number | null = null, timestamp = 1_000) =>
      emitir({ coords: { latitude: lat, longitude: lon, accuracy: precision, speed }, timestamp } as GeolocationPosition)
    return { geo, leer }
  }

  it("avisa cada lectura dentro de Posadas con alta precisión, sin seguir lecturas viejas", () => {
    const { geo, leer } = geoSeguimiento()
    const alMover = vi.fn()

    seguirUbicacion(geo as unknown as Geolocation, alMover)
    leer(-27.3679, -55.8964, 12)
    leer(-27.369, -55.897, 8)

    expect(geo.watchPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), expect.objectContaining({ enableHighAccuracy: true }))
    expect(alMover).toHaveBeenNthCalledWith(1, { lat: -27.3679, lon: -55.8964, precision: 12 })
    expect(alMover).toHaveBeenNthCalledWith(2, { lat: -27.369, lon: -55.897, precision: 8 })
  })

  it("entrega tiempo y velocidad a verificación, sin cambiar la lectura del mapa ni pedir otra", () => {
    const { geo, leer } = geoSeguimiento()
    const alMover = vi.fn()
    const alLeer = vi.fn()
    const lectura = { lat: -27.37, lon: -55.9, precision: 12 }

    seguirUbicacion(geo as unknown as Geolocation, alMover, undefined, alLeer)
    leer(lectura.lat, lectura.lon, lectura.precision, 48 / 3.6, 2_500)
    leer(lectura.lat, lectura.lon, lectura.precision, null, 3_000)

    expect(alMover.mock.calls).toEqual([[lectura], [lectura]])
    expect(alLeer.mock.calls).toEqual([
      [{ ...lectura, instante: 2_500, velocidadMps: 48 / 3.6 }],
      [{ ...lectura, instante: 3_000, velocidadMps: null }],
    ])
    expect(geo.watchPosition).toHaveBeenCalledTimes(1)
    expect(geo.getCurrentPosition).not.toHaveBeenCalled()
  })

  it("ignora las lecturas fuera de Posadas", () => {
    const { geo, leer } = geoSeguimiento()
    const alMover = vi.fn()

    seguirUbicacion(geo as unknown as Geolocation, alMover)
    leer(-34.6, -58.38)

    expect(alMover).not.toHaveBeenCalled()
  })

  it("avisa si se revoca el permiso o sale de Posadas, sin pedir otra posición", () => {
    const { geo, leer } = geoSeguimiento()
    const alMover = vi.fn()
    const invalidar = vi.fn()

    seguirUbicacion(geo as unknown as Geolocation, alMover, invalidar)
    const [, fallo] = geo.watchPosition.mock.calls[0] as unknown as [PositionCallback, PositionErrorCallback]
    leer(-27.37, -55.9)
    fallo({ code: 2 } as GeolocationPositionError)
    expect(invalidar).not.toHaveBeenCalled()
    fallo({ code: 1 } as GeolocationPositionError)
    leer(-34.6, -58.38)

    expect(invalidar).toHaveBeenCalledTimes(2)
    expect(alMover).toHaveBeenCalledTimes(1)
    expect(geo.getCurrentPosition).not.toHaveBeenCalled()
  })

  it("al detenerlo deja de usar el GPS", () => {
    const { geo } = geoSeguimiento()

    const detener = seguirUbicacion(geo as unknown as Geolocation, vi.fn())
    detener()

    expect(geo.clearWatch).toHaveBeenCalledWith(7)
  })
})

describe("debeActualizarCercanos", () => {
  const BUSQUEDA = { lat: -27.3679, lon: -55.8964 }

  it("vuelve a buscar cuando la persona se alejó más de 100 m del punto de la última búsqueda", () => {
    // 0,001° de latitud son unos 111 m.
    expect(debeActualizarCercanos(BUSQUEDA, { lat: -27.3689, lon: -55.8964 })).toBe(true)
  })

  it("no vuelve a buscar con movimientos chicos", () => {
    // Unos 56 m.
    expect(debeActualizarCercanos(BUSQUEDA, { lat: -27.36840, lon: -55.8964 })).toBe(false)
  })
})
