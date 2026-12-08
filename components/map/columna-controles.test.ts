import { createElement, type ComponentProps, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/components/ui/drawer", () => ({ DrawerTrigger: ({ children }: { children?: ReactNode }) => children }))
vi.mock("@/components/ui/dropdown-menu", async () => {
  const React = await import("react")
  const Envoltura = ({ children }: { children?: ReactNode }) => React.createElement(React.Fragment, null, children)
  return { DropdownMenu: Envoltura, DropdownMenuTrigger: Envoltura, DropdownMenuContent: Envoltura, DropdownMenuItem: Envoltura }
})
vi.mock("@/components/contacts-dialog", () => ({ ContactsDialog: () => null }))
vi.mock("@/components/how-to-use-dialog", () => ({ HowToUseDialog: () => null }))

import { ColumnaControles } from "./columna-controles"

const dibujar = (props: Partial<ComponentProps<typeof ColumnaControles>> = {}) =>
  renderToStaticMarkup(createElement(ColumnaControles, { layer: "reportes", filtrosActivos: 0, ...props }))
const cerca = { abierto: false, etiqueta: "2 reportes cerca tuyo", insignia: "2", estado: "listo" as const, onAlternar: vi.fn() }

describe("ColumnaControles", () => {
  it("reúne filtros, cerca tuyo y el menú en una sola pieza de vidrio", () => {
    const html = dibujar({ cerca })
    expect(html.match(/vidrio-liquido/g)?.length).toBeGreaterThanOrEqual(1)
    expect(html).toMatch(/role="group" aria-label="Controles del mapa"/)
    for (const nombre of ["Abrir filtros", "2 reportes cerca tuyo", "Más opciones"]) expect(html).toContain(`aria-label="${nombre}"`)
  })

  it("cuenta los filtros activos en el botón y en su nombre", () => {
    expect(dibujar({ filtrosActivos: 2 })).toContain('aria-label="Abrir filtros, 2 filtros activos"')
    expect(dibujar({ filtrosActivos: 1 })).toContain('aria-label="Abrir filtros, 1 filtro activo"')
  })

  it("sin ubicación no ofrece cerca tuyo", () => {
    expect(dibujar()).not.toContain("cerca tuyo")
  })

  it("el menú lleva a la ayuda, los contactos y la donación", () => {
    const html = dibujar()
    for (const texto of ["Cómo usar Reporty", "Contactos útiles", "Donar a Reporty"]) expect(html).toContain(texto)
    expect(html).toContain('href="/donar"')
  })

  it("ofrece una búsqueda manual si el mapa la habilita", () => {
    expect(dibujar({ onVerificarCerca: vi.fn() })).toContain("Verificar reportes cerca mío")
    expect(dibujar()).not.toContain("Verificar reportes cerca mío")
  })

  it("el zoom se ofrece solo en escritorio", () => {
    expect(dibujar()).not.toContain("Acercar")
    const html = dibujar({ zoom: { acercar: vi.fn(), alejar: vi.fn() } })
    expect(html).toMatch(/class="hidden[^"]*md:flex[^"]*"[\s\S]*aria-label="Acercar"[\s\S]*aria-label="Alejar"/)
  })
})
