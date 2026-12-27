import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import { BotonReparacionFlotante } from "./acciones-flotantes"
import { AvisoComentar, debeMostrarAvisoComentar } from "./aviso-comentar"

describe("aviso para informar una reparación", () => {
  it("sólo aparece la primera vez y cuando la cámara de reparación está disponible", () => {
    expect(debeMostrarAvisoComentar(true, false)).toBe(true)
    expect(debeMostrarAvisoComentar(true, true)).toBe(false)
    expect(debeMostrarAvisoComentar(false, false)).toBe(false)
  })

  it("explica el botón de reparación y se cierra con «Entendido»", () => {
    const html = renderToStaticMarkup(createElement(AvisoComentar, { onCerrar: () => {} }))

    expect(html).toContain('aria-label="Cómo informar una reparación"')
    expect(html).toContain("informar una reparación")
    expect(html).toContain("Entendido")
  })

  it("invita solo a consultar la evidencia cuando el reporte está reparado", () => {
    const html = renderToStaticMarkup(createElement(AvisoComentar, { onCerrar: () => {}, reparado: true }))

    expect(html).toContain("consultar la evidencia")
    expect(html).not.toContain("informar una reparación")
  })

  it("se muestra junto a la cámara flotante", () => {
    const aviso = createElement(AvisoComentar, { onCerrar: () => {} })
    const html = renderToStaticMarkup(createElement(BotonReparacionFlotante, { visible: true, onAbrir: vi.fn(), aviso }))

    expect(html).toContain("Cómo informar una reparación")
  })
})
