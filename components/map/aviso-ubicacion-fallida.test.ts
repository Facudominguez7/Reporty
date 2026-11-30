import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import { AvisoUbicacionFallida, type EstadoAvisoUbicacion } from "./aviso-ubicacion-fallida"

/** Dibuja el aviso con el estado y el lugar dados. */
const dibujar = (estado: EstadoAvisoUbicacion, enApp: boolean) =>
  renderToStaticMarkup(createElement(AvisoUbicacionFallida, { estado, enApp, onReintentar: vi.fn(), onCerrar: vi.fn() }))

describe("AvisoUbicacionFallida", () => {
  it("explica qué revisar, permite reintentar y se puede descartar", () => {
    const html = dibujar("fallo", false)

    expect(html).toContain('role="status"')
    expect(html).toContain("No pudimos obtener tu ubicación")
    expect(html).toContain("Reintentar")
    expect(html).toContain('aria-label="Cerrar aviso de ubicación"')
  })

  it("en el navegador habla de los permisos del sitio, sin los pasos de la app", () => {
    const html = dibujar("fallo", false)
    expect(html).toContain("permisos del sitio")
    expect(html).not.toContain("<ol")
  })

  it("en la app muestra los tres ajustes que hay que revisar", () => {
    const html = dibujar("fallo", true)
    expect(html.match(/<li>/g)).toHaveLength(3)
    for (const texto of ["ubicación del teléfono", "Permitir mientras se usa la app", "Abrir enlaces admitidos", "reporty.com.ar"]) expect(html).toContain(texto)
    expect(html).not.toContain("permisos del sitio")
  })

  it("mientras busca lo dice y no deja reintentar otra vez, pero sí cerrar", () => {
    const html = dibujar("buscando", true)
    expect(html).toContain("Buscando tu ubicación…")
    expect(html).not.toContain("No pudimos")
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('aria-label="Cerrar aviso de ubicación"')
  })

  it("si vuelve a fallar no repite el mismo mensaje y, en la app, sugiere cerrarla y abrirla", () => {
    expect(dibujar("insiste", true)).toContain("Todavía no pudimos obtener tu ubicación")
    expect(dibujar("insiste", true)).toContain("cerrá Reporty")
    expect(dibujar("insiste", false)).toContain("Todavía no pudimos obtener tu ubicación")
    expect(dibujar("insiste", false)).not.toContain("cerrá Reporty")
  })
})
