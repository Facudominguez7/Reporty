import { expect, it, vi } from "vitest"

import { COOKIE_DISPOSITIVO, hashDeRed, leerDispositivo, obtenerOCrearDispositivo } from "./dispositivo.server"

/** Cookies en memoria. */
const almacen = (valor?: string) => {
  const datos = new Map(valor ? [[COOKIE_DISPOSITIVO, valor]] : [])
  return {
    get: (nombre: string) => (datos.has(nombre) ? { value: datos.get(nombre) as string } : undefined),
    set: vi.fn((nombre: string, nuevo: string) => datos.set(nombre, nuevo)),
  }
}

it("crea un código la primera vez y después reconoce al mismo dispositivo", () => {
  const cookies = almacen()
  expect(leerDispositivo(cookies)).toBeNull()
  const hash = obtenerOCrearDispositivo(cookies)
  expect(hash).toMatch(/^[0-9a-f]{64}$/)
  expect(cookies.set).toHaveBeenCalledWith(COOKIE_DISPOSITIVO, expect.not.stringContaining(hash), expect.objectContaining({ httpOnly: true, sameSite: "lax" }))
  expect(obtenerOCrearDispositivo(cookies)).toBe(hash)
  expect(leerDispositivo(cookies)).toBe(hash)
  expect(cookies.set).toHaveBeenCalledOnce()
})

it("ignora un código con otro formato", () => {
  expect(leerDispositivo(almacen("x'; drop table"))).toBeNull()
})

it("la red de Cloudflare manda sobre una cabecera falsificable", () => {
  const real = { "cf-connecting-ip": "1.1.1.1" }
  expect(hashDeRed(new Headers({ ...real, "x-forwarded-for": "9.9.9.9" }))).toBe(hashDeRed(new Headers(real)))
  expect(hashDeRed(new Headers({ "x-forwarded-for": "2.2.2.2" }))).not.toBe(hashDeRed(new Headers(real)))
})
