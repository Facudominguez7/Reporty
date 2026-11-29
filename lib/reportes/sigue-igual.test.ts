import { describe, expect, it } from "vitest"

import {
  aceptaReparacionPorNombre,
  aceptaSigueIgual,
  aceptaSigueIgualPorNombre,
  diaYMes,
  enlaceAccionRapida,
  enlaceIngresar,
  leerAccionRapida,
  textoVecinos,
} from "./sigue-igual"

describe("sigue igual", () => {
  it("nombra a los vecinos en singular y plural", () => {
    expect(textoVecinos({ vecinos: 4, reparados: 2 })).toBe("4 vecinos dicen que sigue igual · 2 dicen que está reparado")
    expect(textoVecinos({ vecinos: 0, reparados: 1 })).toBe("1 vecino dice que está reparado")
    expect([0, 1, 4].map((vecinos) => textoVecinos({ vecinos, reparados: 0 }))).toEqual([
      "Todavía nadie lo verificó",
      "1 vecino dice que sigue igual",
      "4 vecinos dicen que sigue igual",
    ])
  })

  it("solo los reportes abiertos aceptan verificaciones", () => {
    expect([1, 2, 3, 4, null].map(aceptaSigueIgual)).toEqual([true, false, false, true, false])
    expect(["Pendiente", "Reparado", "Rechazado", "Tomado por Defensoría", ""].map(aceptaSigueIgualPorNombre))
      .toEqual([true, false, false, true, false])
    expect(["Pendiente", "Tomado por Defensoría", "Reparado"].map(aceptaReparacionPorNombre)).toEqual([true, false, false])
  })

  it("arma y lee los enlaces de acción rápida", () => {
    expect(enlaceAccionRapida(7, "verificar")).toBe("/reportes/7?accion=verificar")
    expect(enlaceAccionRapida(7, "reparado", "/reportes?estado=Pendiente"))
      .toBe("/reportes/7?returnTo=%2Freportes%3Festado%3DPendiente&accion=reparado")
    expect(enlaceIngresar("/reportes/7?accion=verificar")).toBe("/auth?next=%2Freportes%2F7%3Faccion%3Dverificar")
    expect(["verificar", "reparado", "borrar", null].map(leerAccionRapida)).toEqual(["verificar", "reparado", null, null])
  })

  it("muestra la fecha en hora argentina", () => {
    expect(diaYMes("2026-12-06T02:00:00Z")).toBe("5 de diciembre")
  })
})
