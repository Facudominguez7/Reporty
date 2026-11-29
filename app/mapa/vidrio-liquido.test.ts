import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { HowToUseDialog } from "@/components/how-to-use-dialog"

/** Lee un archivo fuente del proyecto. */
const leer = (ruta: string) => readFileSync(ruta, "utf8")

describe("Liquid Glass en los controles flotantes del mapa", () => {
  const css = leer("app/globals.css")
  const mapa = leer("app/mapa/mapa-client.tsx")

  it("centraliza el efecto en una sola clase con desenfoque y saturación", () => {
    expect(css).toMatch(/\.vidrio-liquido \{[^}]*backdrop-filter: blur\(var\(--vidrio-desenfoque\)\) saturate\(175%\)/)
    expect(css).toMatch(/@media \(prefers-reduced-transparency: reduce\), \(prefers-contrast: more\)/)
  })

  it("se aplica al selector de capa, la columna, la línea de términos, la leyenda y los paneles", () => {
    expect(mapa).toMatch(/className="vidrio-liquido[^"]*" role="group" aria-label="Capa del mapa"/)
    expect(leer("components/map/columna-controles.tsx")).toMatch(/className="vidrio-liquido[^"]*" role="group" aria-label="Controles del mapa"/)
    expect(mapa).toMatch(/<p className="vidrio-liquido[^"]*">\s*<Link href="\/terminos"/)
    for (const archivo of ["components/map-container.tsx", "components/map/panel-cercanos.tsx", "components/map/tarjeta-mapa.tsx"]) {
      expect(leer(archivo)).toContain("vidrio-liquido vidrio-lectura")
    }
  })

  it("no se aplica al botón Cómo usar del encabezado", () => {
    const encabezado = renderToStaticMarkup(createElement(HowToUseDialog))
    expect(encabezado).not.toContain("vidrio-liquido")
    expect(renderToStaticMarkup(createElement(HowToUseDialog, { className: "vidrio-liquido" }))).toContain("vidrio-liquido")
  })
})
