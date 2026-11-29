import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { MAP_LAYER_OPTIONS, PetLayerError, shouldShowMascotasOnboarding } from "./mapa-client"

describe("map layer labels", () => {
  it("calls the report layer Incidentes", () => {
    expect(MAP_LAYER_OPTIONS[0]).toEqual(["reportes", "Incidentes"])
  })
})

describe("shouldShowMascotasOnboarding", () => {
  it("shows the guide only the first time the pet layer is selected", () => {
    expect(shouldShowMascotasOnboarding("mascotas", false)).toBe(true)
    expect(shouldShowMascotasOnboarding("mascotas", true)).toBe(false)
    expect(shouldShowMascotasOnboarding("reportes", false)).toBe(false)
  })
})

describe("PetLayerError", () => {
  it("shows pet query failures as a visible alert only when a failure exists", () => {
    const markup = renderToStaticMarkup(createElement(PetLayerError, { error: "pet read denied" }))
    expect(markup).toContain('role="alert"')
    expect(markup).toContain("No se pudieron cargar las mascotas: pet read denied")
    expect(renderToStaticMarkup(createElement(PetLayerError, { error: null }))).toBe("")
  })
})

describe("controles del mapa", () => {
  const fuente = readFileSync(new URL("./mapa-client.tsx", import.meta.url), "utf8")

  it("no repite las acciones de la navegación inferior en un botón flotante", () => {
    expect(fuente).not.toContain("floating")
    expect(fuente).not.toContain('"/reportes/nuevo"')
  })

  it("mantiene Incidentes y Mascotas siempre a la vista", () => {
    expect(fuente).toMatch(/role="group" aria-label="Capa del mapa"/)
  })
})
