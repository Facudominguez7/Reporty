import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import { AvisoUbicacionFallida } from "./aviso-ubicacion-fallida"

describe("AvisoUbicacionFallida", () => {
  it("explica qué revisar, permite reintentar y se puede descartar", () => {
    const html = renderToStaticMarkup(createElement(AvisoUbicacionFallida, { onReintentar: vi.fn(), onCerrar: vi.fn() }))

    expect(html).toContain('role="status"')
    expect(html).toContain("No pudimos obtener tu ubicación")
    expect(html).toContain(">Reintentar<")
    expect(html).toContain('aria-label="Cerrar aviso de ubicación"')
  })
})
