import { createElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => createElement("a", { href, ...props }, children),
}))
vi.mock("@/app/reportes/[id]/sigue-igual-actions", () => ({ registrarSigueIgualAction: vi.fn(), deshacerSigueIgualAction: vi.fn() }))

import { ReportCompactCard } from "@/components/report-compact-card"
import type { EstadoSigueIgual } from "@/lib/reportes/sigue-igual"
import { BotonesFilaSigueIgual } from "./fila-sigue-igual"
import { huecoSigueIgual } from "./popup-sigue-igual"
import { enlaceReparadoSinCuenta, HojaSigueIgual, TarjetaSigueIgual } from "./tarjeta-sigue-igual"
import type { ControlSigueIgual } from "./use-sigue-igual"

/** Control de prueba con el estado indicado. */
const control = (estado: Partial<EstadoSigueIgual> | null, recienVerificado = false): ControlSigueIgual => ({
  estado: estado && { vecinos: 4, disponibleDesde: null, deshacible: true, participacion: "si", ...estado },
  recienVerificado, guardando: false, verificar: vi.fn(), deshacer: vi.fn(),
})
const tarjeta = (c: ControlSigueIgual, onReparado: (() => void) | null = () => {}, hrefReparado: string | null = null) =>
  renderToStaticMarkup(createElement(TarjetaSigueIgual, { hrefReparado, control: c, onReparado }))
const fila = (c: ControlSigueIgual, hrefReparado: string | null = "/reportes/7?accion=reparado") =>
  renderToStaticMarkup(createElement(BotonesFilaSigueIgual, { control: c, hrefReparado }))
const hoja = (c: ControlSigueIgual, onReparado: (() => void) | null = () => {}, hrefReparado: string | null = null) =>
  renderToStaticMarkup(createElement(HojaSigueIgual, { hrefReparado, titulo: "Bache", control: c, onReparado, onCerrar: vi.fn() }))

const hasta = "2026-12-06T12:00:00Z"

describe("tarjeta de la ficha", () => {
  it("muestra cuántos vecinos dicen que sigue igual y los dos botones", () => {
    const html = tarjeta(control({}))
    for (const texto of ["4 vecinos dicen que sigue igual", "¿Cómo está hoy?", "Sigue igual", "Está reparado"]) expect(html).toContain(texto)
  })

  it("invita a verificar cuando nadie lo hizo", () => {
    expect(tarjeta(control({ vecinos: 0 }))).toContain("Todavía nadie lo verificó. ¿Pasaste por ahí?")
  })

  it("agradece recién verificado y después explica cuándo se puede repetir", () => {
    expect(tarjeta(control({ vecinos: 5, disponibleDesde: hasta }, true))).toContain("Gracias por verificarlo")
    const html = tarjeta(control({ disponibleDesde: hasta }))
    expect(html).toContain("Ya dijiste que sigue igual")
    expect(html).toContain("Podés volver a verificarlo el 6 de diciembre")
    expect(html).toContain("Deshacer")
  })

  it("sin cuenta puede decir que sigue igual y solo «Está reparado» pide ingresar", () => {
    const visitante = control({ participacion: "ingresar" })
    const href = enlaceReparadoSinCuenta(7, visitante.estado, true)
    expect(href).toBe("/auth?next=%2Freportes%2F7%3Faccion%3Dreparado")
    const html = tarjeta(visitante, null, href)
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toContain("Sigue igual")
    expect(html).toContain(`href="${href}"`)
    expect(hoja(visitante, null, href)).toContain(`href="${href}"`)
  })

  it("verificado con una cuenta y sin sesión no ofrece deshacer", () => {
    const salio = control({ participacion: "ingresar", disponibleDesde: hasta, deshacible: false })
    for (const html of [fila(salio), tarjeta(salio, null)]) {
      expect(html).toContain("ijiste que sigue igual")
      expect(html).not.toContain("Deshacer")
      expect(html).not.toContain("<button")
    }
  })

  it("el operador no ve botones aunque su dispositivo haya verificado sin sesión", () => {
    const operador = control({ participacion: "no", disponibleDesde: hasta })
    for (const html of [fila(operador), tarjeta(operador, null)]) {
      expect(html).not.toContain("Deshacer")
      expect(html).not.toContain("ijiste que sigue igual")
    }
  })

  it("no ofrece ingresar para reparar si no acepta fotos o ya tiene cuenta", () => {
    expect(enlaceReparadoSinCuenta(7, control({ participacion: "ingresar" }).estado, false)).toBeNull()
    expect(enlaceReparadoSinCuenta(7, control({ participacion: "si" }).estado, true)).toBeNull()
    expect(enlaceReparadoSinCuenta(7, null, true)).toBeNull()
  })

  it("con el correo sin confirmar solo puede decir que sigue igual", () => {
    const html = tarjeta(control({ participacion: "confirmar" }), null)
    expect(html).toContain("Sigue igual")
    expect(html).not.toContain(">Está reparado")
    expect(html).toContain("confirmá tu correo")
    expect(hoja(control({ participacion: "confirmar" }), null)).toContain("confirmá tu correo")
    expect(fila(control({ participacion: "confirmar" }))).not.toContain("Está reparado")
  })

  it("el operador solo ve el conteo y un reporte sin foto posible no ofrece «Está reparado»", () => {
    expect(tarjeta(control({ participacion: "no" }))).not.toContain("<button")
    expect(tarjeta(control({}), null)).not.toContain("Está reparado")
  })
})

describe("fila del listado y el mapa", () => {
  it("muestra el conteo, los botones y el enlace a la foto", () => {
    const html = fila(control({ vecinos: 1 }))
    expect(html).toContain("1 vecino dice que sigue igual")
    expect(html).toContain('href="/reportes/7?accion=reparado"')
  })

  it("después de verificar ofrece deshacer", () => {
    const html = fila(control({ disponibleDesde: hasta }))
    expect(html).toContain("Dijiste que sigue igual")
    expect(html).toContain("Deshacer")
    expect(html).not.toContain("Está reparado")
  })

  it("sin cuenta «Está reparado» pasa por ingresar y sin lectura no inventa un conteo", () => {
    expect(fila(control({ participacion: "ingresar" }))).toContain('href="/auth?next=%2Freportes%2F7%3Faccion%3Dreparado"')
    expect(fila(control(null))).not.toContain("vecino")
  })

  it("el hueco del popup identifica el reporte", () => {
    expect(huecoSigueIgual(7, false)).toContain('data-sigue-igual="7" data-acepta-reparacion="false"')
  })
})

describe("hoja desde una notificación", () => {
  it("ofrece las dos acciones y salir sin escribir", () => {
    const html = hoja(control({}))
    for (const texto of ["Bache", "Sigue igual", "Está reparado", "No estoy cerca"]) expect(html).toContain(texto)
  })

  it("verificado solo deja ver el reporte; sin cuenta también se verifica", () => {
    expect(hoja(control({ vecinos: 5, disponibleDesde: hasta }, true))).toContain("Gracias por verificarlo. 5 vecinos dicen que sigue igual")
    expect(hoja(control({ disponibleDesde: hasta }))).toContain("Ver el reporte")
    expect(hoja(control({ participacion: "ingresar" }), null)).toContain(">Sigue igual<")
    expect(hoja(control({ participacion: "no" }), null)).not.toContain("Sigue igual")
  })
})

describe("tarjeta compacta", () => {
  /** Tarjeta del listado con el estado indicado. */
  const compacta = (status: string, conVerificacion?: boolean) => renderToStaticMarkup(createElement(ReportCompactCard, {
    id: 7, title: "Bache", priority: "Alta", status, createdAt: "2026-11-01T12:00:00Z", image: null, conVerificacion,
  }))

  it("agrega los botones fuera del enlace solo a reportes abiertos del listado", () => {
    const html = compacta("Pendiente", true)
    expect(html).toContain("Sigue igual")
    expect(html.slice(html.indexOf("<a "), html.indexOf("</a>"))).not.toContain("<button")
    for (const otra of [compacta("Reparado", true), compacta("Rechazado", true), compacta("Pendiente")]) expect(otra).not.toContain("Sigue igual")
    expect(compacta("Tomado por Defensoría", true)).not.toContain("Está reparado")
  })
})
