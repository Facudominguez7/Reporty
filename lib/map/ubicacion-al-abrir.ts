/**
 * Ubicación de la persona al abrir el mapa (#297), sin botón.
 *
 * Según el estado del permiso: si ya lo dio, se lee sin preguntar; si nunca respondió, se pide en
 * ese momento (y si cierra el diálogo sin responder, no se vuelve a pedir en esa sesión); si lo
 * negó, se avisa una sola vez cómo activarlo. Sin Permissions API se llama directo a la
 * geolocalización. La primera lectura tarda 6 s como máximo; si vencen con el diálogo de permiso
 * abierto, se lee una vez más cuando la persona acepta. Con el permiso dado, vencer los 6 s no es
 * rendirse: se sigue escuchando hasta la primera lectura. Si el pedido da error se avisa, para poder
 * reintentar. Con la ubicación ya dada, `seguirUbicacion` la sigue mientras el mapa está a la vista,
 * y lo cercano se vuelve a buscar cada 100 m.
 *
 * La lectura exacta solo se usa en el teléfono para dibujar el punto; al servidor sale redondeada
 * (`pedirCercanos`).
 */
import type { LecturaParaVerificar } from "@/lib/map/verificar-cerca"
import type { ElementoCercano } from "@/lib/map/cercanos"
import {
  DISTANCIA_ACTUALIZAR_CERCANOS_M,
  TIEMPO_UBICACION_CERCANOS_MS,
  dentroDePosadas,
  redondearCoordenada,
} from "@/lib/map/cercanos"
import { distanciaEnMetros, type PuntoGeografico } from "@/lib/reportes/duplicados"
import { buscarUbicacionPrecisa, type UbicacionPrecisa } from "@/lib/geolocalizacion/ubicacion-precisa"

/** sessionStorage: la persona cerró el diálogo de permiso sin responder en esta sesión. */
export const CLAVE_UBICACION_SIN_RESPUESTA = "reporty_ubicacion_sin_respuesta"

/** localStorage: ya se mostró el aviso de ubicación negada (se muestra una sola vez). */
export const CLAVE_AVISO_UBICACION_DENEGADA = "reporty_aviso_ubicacion_denegada"

/** Código de `GeolocationPositionError` cuando no hay permiso (o se cerró el diálogo). */
const ERROR_SIN_PERMISO = 1

/** Código de `GeolocationPositionError` cuando venció el tiempo de la lectura. */
const ERROR_TIEMPO_VENCIDO = 3

/** Lo que el flujo usa de `window.localStorage` y `window.sessionStorage`. */
type Almacen = Pick<Storage, "getItem" | "setItem">

/** Lo que el flujo usa de `navigator`; las dos APIs pueden faltar. */
type NavegadorUbicacion = {
  geolocation?: Geolocation
  permissions?: Permissions
}

/** Estado del permiso de ubicación, o `sin-api` si el navegador no lo informa. */
export type EstadoPermiso = PermissionState | "sin-api"

/**
 * Consulta el estado del permiso de ubicación sin pedirlo.
 *
 * @param permisos - `navigator.permissions`, si existe.
 * @returns El estado y el objeto que avisa sus cambios, o `sin-api` si no hay Permissions API o
 *   la consulta falla.
 */
export async function leerEstadoPermiso(
  permisos: Permissions | undefined,
): Promise<{ estado: EstadoPermiso; seguimiento: PermissionStatus | null }> {
  if (!permisos?.query) return { estado: "sin-api", seguimiento: null }
  try {
    const seguimiento = await permisos.query({ name: "geolocation" })
    return { estado: seguimiento.state, seguimiento }
  } catch {
    return { estado: "sin-api", seguimiento: null }
  }
}

/**
 * Espera a que la persona responda el diálogo de permiso.
 *
 * @param seguimiento - Estado del permiso, que avisa con el evento `change`.
 * @returns `true` si lo aceptó y `false` si lo negó. Si nunca responde, no termina.
 */
function esperarRespuestaAlPermiso(seguimiento: PermissionStatus): Promise<boolean> {
  if (seguimiento.state !== "prompt") return Promise.resolve(seguimiento.state === "granted")
  return new Promise((resolver) => {
    const alCambiar = () => {
      if (seguimiento.state === "prompt") return
      seguimiento.removeEventListener("change", alCambiar)
      resolver(seguimiento.state === "granted")
    }
    seguimiento.addEventListener("change", alCambiar)
  })
}

/**
 * Lee el almacenamiento sin fallar (Safari en modo privado o cookies bloqueadas lo impiden).
 *
 * @param almacen - Almacenamiento a leer.
 * @param clave - Clave a buscar.
 * @returns `true` si la clave está marcada.
 */
function estaMarcado(almacen: Almacen, clave: string): boolean {
  try {
    return almacen.getItem(clave) === "1"
  } catch {
    return false
  }
}

/**
 * Marca una clave en el almacenamiento sin fallar.
 *
 * @param almacen - Almacenamiento a escribir.
 * @param clave - Clave a marcar.
 */
function marcar(almacen: Almacen, clave: string) {
  try {
    almacen.setItem(clave, "1")
  } catch {
    // Sin almacenamiento, el aviso o el pedido pueden repetirse: no rompe el mapa.
  }
}

/**
 * Indica si la lectura falló solo porque venció el tiempo: el propio (sin código) o el del navegador.
 *
 * @param error - Motivo con el que falló la lectura.
 */
function vencioElTiempo(error: unknown): boolean {
  const codigo = (error as GeolocationPositionError | undefined)?.code
  return codigo === undefined || codigo === ERROR_TIEMPO_VENCIDO
}

/**
 * Escucha, sin tiempo máximo, hasta la primera lectura.
 *
 * @param geolocalizacion - `navigator.geolocation`.
 * @param senal - Al cancelarse (la persona salió del mapa) deja de escuchar.
 * @returns La lectura, o `null` si se canceló. Rechaza si la geolocalización da error.
 */
function escucharPrimeraLectura(geolocalizacion: Geolocation, senal?: AbortSignal): Promise<UbicacionPrecisa | null> {
  return new Promise((resolver, rechazar) => {
    if (senal?.aborted) return resolver(null)
    let terminado = false
    // Puede no existir todavía si el navegador responde de forma síncrona.
    let id: number | undefined

    /** Apaga el GPS y termina una sola vez. */
    const terminar = (entregar: () => void) => {
      if (terminado) return
      terminado = true
      senal?.removeEventListener("abort", alCancelar)
      if (id !== undefined) geolocalizacion.clearWatch(id)
      entregar()
    }
    /** La persona salió del mapa. */
    const alCancelar = () => terminar(() => resolver(null))

    senal?.addEventListener("abort", alCancelar)
    id = geolocalizacion.watchPosition(
      ({ coords }) =>
        terminar(() => resolver({ lat: coords.latitude, lon: coords.longitude, precision: coords.accuracy })),
      (error) => terminar(() => rechazar(error)),
      { enableHighAccuracy: true, maximumAge: 0 },
    )
    if (terminado) geolocalizacion.clearWatch(id)
  })
}

/**
 * Corre el flujo de ubicación al abrir el mapa.
 *
 * @param opciones.navegador - `navigator` (inyectable en pruebas).
 * @param opciones.almacenSesion - `sessionStorage`, para no volver a pedir el permiso en la sesión.
 * @param opciones.almacenLocal - `localStorage`, para avisar del permiso negado una sola vez.
 * @param opciones.alUbicar - Recibe la lectura, solo si cae dentro de Posadas.
 * @param opciones.alAvisarDenegado - Se llama la única vez que hay que avisar del permiso negado.
 * @param opciones.alFallar - Se llama si el pedido da error, para ofrecer reintentar.
 * @param opciones.reintento - La persona pidió reintentar: se pide de nuevo y se avisa otra vez.
 * @param opciones.senal - Al cancelarse se deja de escuchar y no se entrega ni avisa nada más.
 */
export async function iniciarUbicacionAlAbrir({
  navegador,
  almacenSesion,
  almacenLocal,
  alUbicar,
  alAvisarDenegado,
  alFallar,
  reintento = false,
  senal,
}: {
  navegador: NavegadorUbicacion
  almacenSesion: Almacen
  almacenLocal: Almacen
  alUbicar: (ubicacion: UbicacionPrecisa) => void
  alAvisarDenegado: () => void
  alFallar: () => void
  reintento?: boolean
  senal?: AbortSignal
}): Promise<void> {
  const geolocalizacion = navegador.geolocation
  if (!geolocalizacion) return

  const { estado: permiso, seguimiento } = await leerEstadoPermiso(navegador.permissions)
  if (senal?.aborted) return

  if (permiso === "denied") {
    if (!reintento && estaMarcado(almacenLocal, CLAVE_AVISO_UBICACION_DENEGADA)) return
    marcar(almacenLocal, CLAVE_AVISO_UBICACION_DENEGADA)
    alAvisarDenegado()
    return
  }

  // Si ya cerró el diálogo sin responder en esta sesión, no se insiste (salvo que lo pida).
  if (!reintento && permiso !== "granted" && estaMarcado(almacenSesion, CLAVE_UBICACION_SIN_RESPUESTA)) return

  const leer = () => buscarUbicacionPrecisa(geolocalizacion, { tiempoMaximoMs: TIEMPO_UBICACION_CERCANOS_MS })
  /** Lee y, si vence el tiempo con el permiso dado, sigue escuchando. */
  const leerOEscuchar = async () => {
    try {
      return await leer()
    } catch (error) {
      if (!vencioElTiempo(error)) throw error
      return escucharPrimeraLectura(geolocalizacion, senal)
    }
  }
  /** Los 6 s corren desde que se abre el diálogo: si vencen, se lee de nuevo cuando acepta. */
  const leerTrasResponder = async () => {
    try {
      return await leer()
    } catch (error) {
      if (!vencioElTiempo(error)) throw error
      if (permiso !== "prompt" || !seguimiento || !(await esperarRespuestaAlPermiso(seguimiento))) return null
      return senal?.aborted ? null : leerOEscuchar()
    }
  }

  let ubicacion: UbicacionPrecisa | null
  try {
    ubicacion = await (permiso === "granted" ? leerOEscuchar() : leerTrasResponder())
  } catch (error) {
    if (senal?.aborted) return
    const codigo = (error as GeolocationPositionError | undefined)?.code
    if (codigo === ERROR_SIN_PERMISO && permiso !== "granted") marcar(almacenSesion, CLAVE_UBICACION_SIN_RESPUESTA)
    alFallar()
    return
  }

  // Fuera de Posadas el mapa no se mueve y no hay nada cerca que buscar.
  if (!ubicacion || senal?.aborted || !dentroDePosadas(ubicacion.lat, ubicacion.lon)) return
  alUbicar(ubicacion)
}

/**
 * Indica si, al volver a la página con el aviso de error a la vista, se reintenta solo. Nunca debe
 * abrir un diálogo que nadie pidió: con el permiso dado no lo hay, y en la app (donde el permiso
 * puede seguir como «sin responder» aunque ya esté dado) solo si la persona ya tocó «Reintentar».
 *
 * @param estado.permiso - Estado del permiso al volver.
 * @param estado.enApp - La página corre dentro de la app Android.
 * @param estado.pidioReintentar - La persona ya tocó «Reintentar» en esta visita.
 */
export function debeReintentarAlVolver({ permiso, enApp, pidioReintentar }: {
  permiso: EstadoPermiso
  enApp: boolean
  pidioReintentar: boolean
}): boolean {
  return permiso === "granted" || (permiso !== "denied" && enApp && pidioReintentar)
}

/**
 * Sigue la ubicación de la persona mientras camina. Solo se usa después de la primera lectura,
 * cuando el permiso ya está dado, así que no vuelve a abrir el diálogo.
 *
 * @param geolocalizacion - `navigator.geolocation` (inyectable en pruebas).
 * @param alMover - Recibe cada lectura dentro de Posadas.
 * @param alInvalidar - Avisa si la lectura salió de Posadas o se perdió el permiso, sin mover el punto del mapa.
 * @param alLeer - Recibe opcionalmente la misma lectura con tiempo y velocidad para verificar.
 * @returns Función que detiene el seguimiento y apaga el GPS.
 */
export function seguirUbicacion(
  geolocalizacion: Geolocation,
  alMover: (ubicacion: UbicacionPrecisa) => void,
  alInvalidar?: () => void,
  alLeer?: (lectura: LecturaParaVerificar) => void,
): () => void {
  const id = geolocalizacion.watchPosition(
    ({ coords, timestamp }) => {
      if (!dentroDePosadas(coords.latitude, coords.longitude)) return alInvalidar?.()
      const ubicacion = { lat: coords.latitude, lon: coords.longitude, precision: coords.accuracy }
      alMover(ubicacion)
      alLeer?.({ ...ubicacion, instante: timestamp, velocidadMps: coords.speed })
    },
    // Un error suelto (sin señal un rato) no corta nada.
    (error) => { if (error.code === 1) alInvalidar?.() },
    { enableHighAccuracy: true, maximumAge: 5_000 },
  )
  return () => geolocalizacion.clearWatch(id)
}

/**
 * Indica si la persona se movió lo suficiente para volver a buscar lo que tiene cerca.
 *
 * @param busqueda - Punto de la última búsqueda.
 * @param actual - Ubicación actual.
 * @returns `true` si se alejó más de 100 m.
 */
export function debeActualizarCercanos(busqueda: PuntoGeografico, actual: PuntoGeografico): boolean {
  return distanciaEnMetros(busqueda, actual) > DISTANCIA_ACTUALIZAR_CERCANOS_M
}

/**
 * Indica si el mapa se centra en la persona al llegar su ubicación. Al cargar el mapa siempre se
 * centra, aunque se haya movido mientras se leía la ubicación; la única excepción es llegar desde
 * un reporte, porque ese enlace existe para mostrar el reporte.
 *
 * @param estado.hayFocoReporte - Se llegó desde un reporte (`/mapa?reporte=…`).
 * @returns `true` si se centra el mapa en la persona.
 */
export function debeCentrarEnPersona({ hayFocoReporte }: { hayFocoReporte: boolean }): boolean {
  return !hayFocoReporte
}

/**
 * Indica si el mapa se vuelve a centrar en la persona cuando regresa a la app (o a la pestaña) y
 * llega la primera lectura nueva. Solo si se movió más de 100 m mientras no la usaba: si sigue
 * cerca, el mapa queda donde lo dejó, para no pisar lo que estaba mirando.
 *
 * @param antes - Última ubicación conocida antes de salir de la app.
 * @param actual - Primera ubicación leída al volver.
 * @returns `true` si hay que centrar el mapa en la persona.
 */
export function debeCentrarAlVolver(antes: PuntoGeografico, actual: PuntoGeografico): boolean {
  return distanciaEnMetros(antes, actual) > DISTANCIA_ACTUALIZAR_CERCANOS_M
}

/**
 * Indica si la persona eligió otro radio: entonces el mapa vuelve a encuadrar el círculo, así el
 * zoom acompaña (más chico se acerca, más grande se aleja). La primera ubicación la decide
 * `debeCentrarEnPersona`.
 *
 * @param estado.radioAnterior - Radio del círculo ya dibujado, o `null` si todavía no hay.
 * @param estado.radio - Radio elegido, en metros.
 * @returns `true` si hay que encuadrar el círculo.
 */
export function debeEncuadrarRadio({ radioAnterior, radio }: { radioAnterior: number | null; radio: number }): boolean {
  return radioAnterior !== null && radioAnterior !== radio
}

/**
 * Pide al servidor lo que hay cerca. La coordenada sale redondeada a 4 decimales y en el cuerpo.
 *
 * @param pedido.lat - Latitud de la persona.
 * @param pedido.lon - Longitud de la persona.
 * @param pedido.radio - Radio en metros.
 * @param pedido.solo - Modo opcional de reportes que aceptan verificación.
 * @param signal - Para cancelar el pedido si cambia el radio.
 * @param hacerFetch - `fetch` (inyectable en pruebas).
 * @returns Los elementos cercanos, ordenados por distancia. Lanza si el servidor responde con error.
 */
export async function pedirCercanos(
  { lat, lon, radio, solo }: { lat: number; lon: number; radio: number; solo?: "para-verificar" },
  signal?: AbortSignal,
  hacerFetch: typeof fetch = fetch,
): Promise<ElementoCercano[]> {
  const respuesta = await hacerFetch("/api/mapa/cerca", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ lat: redondearCoordenada(lat), lon: redondearCoordenada(lon), radio, solo }),
    signal,
  })
  if (!respuesta.ok) throw new Error(`No se pudo buscar lo que hay cerca (${respuesta.status})`)
  const { cercanos } = (await respuesta.json()) as { cercanos: ElementoCercano[] }
  return cercanos
}
