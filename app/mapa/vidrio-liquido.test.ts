import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { HowToUseDialog } from "@/components/how-to-use-dialog"
import { buttonVariants } from "@/components/ui/button"

/** Lee un archivo fuente del proyecto. */
const leer = (ruta: string) => readFileSync(ruta, "utf8")

describe("Liquid Glass en los controles flotantes del mapa", () => {
  const css = leer("app/globals.css")
  const mapa = leer("app/mapa/mapa-client.tsx")

  it("centraliza el efecto en una sola clase con desenfoque y saturación", () => {
    expect(css).toMatch(/\.vidrio-liquido \{[^}]*backdrop-filter: blur\(var\(--vidrio-desenfoque\)\) saturate\(175%\)/)
    expect(css).toMatch(/@media \(prefers-reduced-transparency: reduce\), \(prefers-contrast: more\)/)
  })

  it("se aplica al selector de capa, la columna, la barra inferior y los paneles", () => {
    expect(mapa).toMatch(/className="vidrio-liquido[^"]*" role="group" aria-label="Capa del mapa"/)
    expect(leer("components/map/columna-controles.tsx")).toMatch(/className="vidrio-liquido[^"]*" role="group" aria-label="Controles del mapa"/)
    expect(leer("components/header-client.tsx")).toContain("vidrio-liquido")
    for (const archivo of ["components/map/panel-cercanos.tsx", "components/map/tarjeta-mapa.tsx"]) {
      expect(leer(archivo)).toContain("vidrio-liquido vidrio-lectura")
    }
  })

  it("la leyenda pasa a material estándar: card 94%, borde, elevación suave y sin desenfoque", () => {
    const contenedor = leer("components/map-container.tsx")
    const leyenda = contenedor.match(/<aside aria-label="Leyenda del mapa"[^>]*>/)?.[0] ?? ""
    expect(leyenda).not.toContain("vidrio-liquido")
    expect(leyenda).toContain("var(--card)_94%")
    expect(leyenda).toContain("border-border")
    expect(leyenda).toContain("var(--elevation-soft)")
    expect(leyenda).not.toContain("backdrop-blur")
  })

  it("los términos del mapa usan fondo liso card 92%, 24 px de alto y nada de vidrio", () => {
    const terminos = mapa.match(/<p className="[^"]*"[\s\S]*?<\/p>/)?.[0] ?? ""
    expect(terminos).not.toContain("vidrio-liquido")
    expect(terminos).toContain("var(--card)_92%")
    expect(terminos).toContain("min-h-6")
  })
})

describe("variante liquid-glass única y controles de 44 px", () => {
  it("la variante liquid-glass usa .vidrio-liquido, borde, text-foreground y foco, sin blancos fijos", () => {
    const clases = buttonVariants({ variant: "liquid-glass" })
    expect(clases).toContain("vidrio-liquido")
    expect(clases).toContain("text-foreground")
    expect(clases).toContain("border")
    expect(clases).not.toMatch(/(border|bg|text)-white/)
    expect(clases).not.toContain("backdrop-blur")
  })

  it("el botón Cómo usar hereda el vidrio único de la variante", () => {
    const encabezado = renderToStaticMarkup(createElement(HowToUseDialog))
    expect(encabezado).toContain("vidrio-liquido")
    expect(encabezado).not.toContain("backdrop-blur")
    expect(renderToStaticMarkup(createElement(HowToUseDialog, { className: "vidrio-liquido" }))).toContain("vidrio-liquido")
  })

  it("Contactos y Cómo usar miden al menos 44 px en teléfono", () => {
    for (const archivo of ["components/contacts-dialog.tsx", "components/how-to-use-dialog.tsx"]) {
      const fuente = leer(archivo)
      expect(fuente, archivo).toContain("size-11")
      expect(fuente, archivo).not.toContain('"size-9 p-0 gap-1.5 sm:size-auto sm:px-3.5"')
    }
  })
})

describe("respuesta al toque y barra de vidrio", () => {
  const css = leer("app/globals.css")
  const encabezado = leer("components/header-client.tsx")

  it("--bottom-nav-space iguala el alto real de la barra flotante", () => {
    expect(css).toMatch(/--bottom-nav-space: calc\(4rem \+ max\(0\.75rem, env\(safe-area-inset-bottom\)\)\);/)
  })

  it("no deja la franja negra de la barra opaca y el fondo raíz no es negro", () => {
    expect(css).not.toContain('nav[aria-label="Navegación principal"]::after')
    expect(css).toMatch(/\n\s*html \{\s*background: var\(--background\);/)
  })

  it("el degradado debajo de la barra no bloquea clics y llega como máximo al 62% de --background", () => {
    expect(css).toMatch(/\.difuminado-barra \{[^}]*pointer-events: none/)
    // Por debajo de encabezado (40), diálogos y avisos (50): si no, el degradado los aclara.
    expect(css).toMatch(/\.difuminado-barra \{[^}]*z-index: 30;/)
    expect(css).toMatch(/\.difuminado-barra \{[^}]*var\(--background\) 62%/)
  })

  it("el vidrio responde al presionar y no se mueve con prefers-reduced-motion", () => {
    expect(css).toMatch(/\.vidrio-liquido[^{]*:active[\s\S]*?filter: brightness/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?:active[\s\S]*?transform: scale\(/)
    expect(encabezado).toContain("motion-safe:")
  })

  it("la barra exterior no bloquea clics entre la cápsula y Crear", () => {
    expect(encabezado).toMatch(/<nav[\s\S]{0,120}aria-label="Navegación principal"[\s\S]{0,200}pointer-events-none/)
    expect(encabezado).toMatch(/vidrio-liquido pointer-events-auto/)
  })

  it("deja la atribución de OpenStreetMap a la vista, por encima de la barra", () => {
    expect(css).toMatch(/\.mapa-vidrio \.leaflet-bottom\.leaflet-right \{[^}]*bottom: calc\(var\(--bottom-nav-space\) \+ 0\.25rem\)/)
  })

  it("en pantallas angostas parte la atribución en renglones para no pisar los términos", () => {
    const angosta = css.match(/@media \(max-width: 22\.4375rem\) \{[\s\S]*?\n\}/)?.[0] ?? ""
    expect(angosta).toMatch(/\.mapa-vidrio \.leaflet-control-attribution \{[^}]*max-width: calc\(100vw - 10\.75rem\)/)
  })

  it("muestra el foco del teclado con un contorno, porque las sombras del vidrio tapan el anillo", () => {
    expect(css).toMatch(/:is\(a, button\)\.vidrio-liquido:focus-visible,\s*\.boton-crear-nav:focus-visible \{[^}]*outline: 2px solid var\(--ring\) !important;/)
  })
})
