/**
 * Identidad de quien verifica un reporte sin cuenta (#285): un código al azar en una cookie que
 * solo lee el servidor. A la base llega únicamente su hash, y la red también va como hash.
 */
import "server-only"

import { createHash, randomUUID } from "node:crypto"

import { hashClientIp } from "@/lib/security/report-submission-guard.server"

export const COOKIE_DISPOSITIVO = "reporty_dispositivo"

/** Un año, y solo para las rutas del sitio. */
const OPCIONES_COOKIE = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
} as const

type AlmacenLectura = { get: (nombre: string) => { value: string } | undefined }
type AlmacenEscritura = AlmacenLectura & {
  set: (nombre: string, valor: string, opciones: typeof OPCIONES_COOKIE) => unknown
}

const FORMATO_CODIGO = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/**
 * Hash del dispositivo que hace el pedido, o `null` si todavía no tiene código. No escribe.
 *
 * @param cookies - Cookies del pedido.
 */
export function leerDispositivo(cookies: AlmacenLectura): string | null {
  const codigo = cookies.get(COOKIE_DISPOSITIVO)?.value
  return codigo && FORMATO_CODIGO.test(codigo) ? createHash("sha256").update(codigo).digest("hex") : null
}

/**
 * Hash del dispositivo; si no tenía código le crea uno. Solo desde una acción que escribe.
 *
 * @param cookies - Cookies de la respuesta.
 */
export function obtenerOCrearDispositivo(cookies: AlmacenEscritura): string {
  const actual = leerDispositivo(cookies)
  if (actual) return actual
  const codigo = randomUUID()
  cookies.set(COOKIE_DISPOSITIVO, codigo, OPCIONES_COOKIE)
  return createHash("sha256").update(codigo).digest("hex")
}

/**
 * Hash de la red del pedido. En Cloudflare usa `CF-Connecting-IP`, que el cliente no puede
 * falsificar: el primer valor de `X-Forwarded-For` sí lo puede elegir.
 *
 * @param cabeceras - Cabeceras del pedido.
 */
export function hashDeRed(cabeceras: Headers): string {
  const ip = cabeceras.get("cf-connecting-ip")?.trim()
  return hashClientIp(ip ? new Headers({ "x-forwarded-for": ip }) : cabeceras)
}
