import { readFileSync } from "node:fs"
import { createElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import {
  BotonReparacionFlotante,
  mostrarBotonReparacion,
  type ContextoBotonReparacion,
} from "./acciones-flotantes"

const contextoBase: ContextoBotonReparacion = {
  reparacion: { hayEvidencia: false, puedeInformar: true },
}

/** Renderiza la cámara flotante con el estado indicado. */
function renderizar(extra: Partial<{ visible: boolean; aviso: ReactNode }> = {}) {
  return renderToStaticMarkup(
    createElement(BotonReparacionFlotante, {
      visible: true,
      onAbrir: vi.fn(),
      ...extra,
    }),
  )
}

describe("disponibilidad de la cámara de reparación", () => {
  it("la ofrece cuando hay evidencia visible o se puede informar una", () => {
    expect(mostrarBotonReparacion(contextoBase)).toBe(true)
    expect(mostrarBotonReparacion({ reparacion: null })).toBe(false)
    expect(mostrarBotonReparacion({ reparacion: { hayEvidencia: false, puedeInformar: false } })).toBe(false)
    expect(mostrarBotonReparacion({ reparacion: { hayEvidencia: true, puedeInformar: false } })).toBe(true)
    expect(mostrarBotonReparacion({ reparacion: { hayEvidencia: true, puedeInformar: true } })).toBe(true)
  })
})

describe("cámara flotante", () => {
  it("es un solo botón con nombre accesible de diálogo y sin menú", () => {
    const html = renderizar()

    expect(html).toContain('aria-label="¿Ya lo arreglaron?"')
    expect(html).toContain('aria-haspopup="dialog"')
    expect(html).not.toContain("aria-expanded")
    expect(html).not.toContain("aria-controls")
    expect(html).not.toContain('role="group"')
    expect(html).not.toContain("Acciones del reporte")
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toContain("data-acciones-flotantes")
    expect(html).toContain('aria-hidden="true"')
  })

  it("abre la hoja de reparación con el botón como disparador del foco", () => {
    const fuente = readFileSync(new URL("./acciones-flotantes.tsx", import.meta.url), "utf8")

    expect(fuente).toContain("onClick={() => onAbrir(botonRef.current)}")
    // Ya no hay menú desplegable ni atajos de teclado ni cierre por toque afuera.
    expect(fuente).not.toContain("ListaAcciones")
    expect(fuente).not.toContain('"pointerdown"')
    expect(fuente).not.toContain('"keydown"')
  })

  it("es de vidrio neutro, para que Crear sea el único botón verde de la esquina", () => {
    const html = renderizar()
    const boton = html.match(/<button[^>]*>/)?.[0] ?? ""
    expect(boton).toContain("vidrio-liquido")
    expect(boton).toContain("text-foreground")
    expect(boton).not.toContain("bg-primary")
  })

  it("queda sobre la navegación inferior y no anima por su cuenta", () => {
    const html = renderizar()

    expect(html).toContain("bottom-[calc(var(--bottom-nav-space)+0.5rem)]")
    expect(html).toContain("z-[65]")
    expect(html).not.toMatch(/animate-|transition-all/)
  })

  it("no muestra nada cuando no está disponible", () => {
    expect(renderizar({ visible: false })).toBe("")
  })

  it("pinta el aviso encima del botón cuando se le pasa", () => {
    const html = renderizar({ aviso: createElement("p", null, "Aviso de la primera visita") })

    expect(html).toContain("Aviso de la primera visita")
    expect(html.indexOf("Aviso de la primera visita")).toBeLessThan(html.indexOf("<button"))
  })
})
