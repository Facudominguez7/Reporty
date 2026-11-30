import { describe, expect, it } from "vitest"

import { detectarAppAndroid } from "./app-android"

/** Almacenamiento en memoria con la forma de `Storage` que se usa. */
function almacen() {
  const datos = new Map<string, string>()
  return { getItem: (clave: string) => datos.get(clave) ?? null, setItem: (clave: string, valor: string) => void datos.set(clave, valor) }
}

describe("detectarAppAndroid", () => {
  it("reconoce la app por el referrer con que abre la página", () => {
    expect(detectarAppAndroid("android-app://com.reporty.app/", almacen())).toBe(true)
  })

  it("la recuerda en la sesión aunque después cambie el referrer", () => {
    const sesion = almacen()
    detectarAppAndroid("android-app://com.reporty.app/", sesion)
    expect(detectarAppAndroid("https://reporty.com.ar/auth", sesion)).toBe(true)
  })

  it("no confunde el navegador ni otras apps", () => {
    for (const referrer of ["", "https://reporty.com.ar/", "android-app://com.google.android.gm/", "android-app://com.reporty.app.falsa/"]) {
      expect(detectarAppAndroid(referrer, almacen())).toBe(false)
    }
  })

  it("sin almacenamiento también funciona", () => {
    const roto = { getItem: () => { throw new Error("bloqueado") }, setItem: () => { throw new Error("bloqueado") } }
    expect(detectarAppAndroid("android-app://com.reporty.app/", roto)).toBe(true)
    expect(detectarAppAndroid("", roto)).toBe(false)
  })
})
