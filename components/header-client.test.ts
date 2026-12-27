import { describe, expect, it, vi } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { User } from "@supabase/supabase-js"

import { HeaderClient } from "./header-client"

const path = vi.hoisted(() => ({ value: "/crear" }))
vi.mock("next/navigation", () => ({ usePathname: () => path.value }))

const invitado = { id: "g-1", is_anonymous: true, user_metadata: {} } as unknown as User
const cuenta = { id: "u-1", is_anonymous: false, user_metadata: {} } as unknown as User

/** Renderiza el encabezado en una ruta y con un usuario dados. */
function renderizar(ruta: string, user: User | null = null) {
  path.value = ruta
  try {
    return renderToStaticMarkup(createElement(HeaderClient, { user }))
  } finally {
    path.value = "/crear"
  }
}

/** Devuelve el HTML de la navegación inferior, o cadena vacía si no está. */
function navegacion(html: string): string {
  return html.match(/<nav aria-label="Navegación principal"[\s\S]*?<\/nav>/)?.[0] ?? ""
}

/** Extrae los enlaces de un fragmento de HTML con su href, su texto visible y sus atributos. */
function enlaces(html: string): { href: string; etiqueta: string; atributos: string }[] {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, atributos, contenido]) => ({
    href: atributos.match(/href="([^"]+)"/)?.[1] ?? "",
    etiqueta: contenido.match(/<span[^>]*>([^<]*)<\/span>/)?.[1] ?? "",
    atributos,
  }))
}

/** Devuelve el HTML de la cápsula de vidrio que contiene los cuatro destinos. */
function capsula(nav: string): string {
  return nav.match(/<div[^>]*class="[^"]*vidrio-liquido[^"]*"[^>]*>[\s\S]*?<\/div>/)?.[0] ?? ""
}

describe("barra inferior de vidrio", () => {
  it.each([
    ["visitante", null, ["Mapa", "Reportes", "Comunidad", "Ingresar", "Crear"]],
    ["invitado", invitado, ["Mapa", "Reportes", "Comunidad", "Mis reportes", "Crear"]],
    ["cuenta", cuenta, ["Mapa", "Reportes", "Comunidad", "Cuenta", "Crear"]],
  ] as const)("muestra los cinco destinos con etiqueta visible para %s", (_caso, user, etiquetas) => {
    const nav = navegacion(renderizar("/reportes", user as User | null))
    expect(enlaces(nav).map((enlace) => enlace.etiqueta)).toEqual(etiquetas)
    for (const etiqueta of etiquetas) expect(nav).toContain(`aria-label="${etiqueta}"`)
  })

  it("marca un solo aria-current por ruta, incluido /crear y /reportes/nuevo", () => {
    const casos: [string, User | null, string][] = [
      ["/mapa", null, "/mapa"],
      ["/reportes", null, "/reportes"],
      ["/reportes/5", null, "/reportes"],
      ["/comunidad", null, "/comunidad"],
      ["/auth", null, "/auth"],
      ["/mis-reportes", invitado, "/mis-reportes"],
      ["/dashboard", cuenta, "/dashboard"],
      ["/crear", null, "/crear"],
      ["/reportes/nuevo", null, "/crear"],
    ]
    for (const [ruta, user, esperado] of casos) {
      const nav = navegacion(renderizar(ruta, user))
      expect(nav.match(/aria-current="page"/g) ?? [], ruta).toHaveLength(1)
      const activo = enlaces(nav).filter((enlace) => enlace.atributos.includes('aria-current="page"'))
      expect(activo.map((enlace) => enlace.href), ruta).toEqual([esperado])
    }
  })

  it("en /crear no hay pastilla; en los otros destinos la pastilla se desliza por índice", () => {
    expect(navegacion(renderizar("/crear"))).not.toContain("data-pastilla-nav")
    const reportes = navegacion(renderizar("/reportes"))
    expect(reportes).toContain("data-pastilla-nav")
    expect(reportes).toContain("translateX(100%)")
    const mapa = navegacion(renderizar("/mapa"))
    expect(mapa).toContain("translateX(0%)")
  })

  it("pone la cápsula de vidrio con los cuatro destinos y deja Crear afuera, redondo de 64 px", () => {
    const nav = navegacion(renderizar("/reportes"))
    const capsulaHtml = capsula(nav)
    expect(capsulaHtml).toContain("vidrio-liquido")
    const destinosCapsula = enlaces(capsulaHtml).map((enlace) => enlace.href)
    expect(destinosCapsula).toEqual(["/mapa", "/reportes", "/comunidad", "/auth"])
    const todos = enlaces(nav).map((enlace) => enlace.href)
    expect(todos).toEqual(["/mapa", "/reportes", "/comunidad", "/auth", "/crear"])
    expect(nav.indexOf('href="/crear"')).toBeGreaterThan(nav.indexOf(capsulaHtml) + capsulaHtml.length - 1)
    const crear = nav.match(/<a\b[^>]*href="\/crear"[^>]*>/)?.[0] ?? ""
    expect(crear).toContain("size-16")
    expect(crear).toContain("rounded-full")
  })

  it("no muestra la barra en el inicio ni en las rutas de panel", () => {
    for (const ruta of ["/", "/admin", "/admin/reportes", "/defensoria", "/defensoria/reportes"]) {
      expect(renderizar(ruta), ruta).not.toContain('aria-label="Navegación principal"')
    }
  })

  it("fuera del mapa muestra el degradado suave debajo de la barra y en el mapa no", () => {
    expect(renderizar("/reportes")).toContain("difuminado-barra")
    expect(renderizar("/mapa")).not.toContain("difuminado-barra")
  })
})

describe("HeaderClient create navigation", () => {
  it("routes Crear to the selection page and marks it active there", () => {
    const markup = renderizar("/crear")
    expect(markup).toContain('href="/crear"')
    expect(markup).toContain('aria-current="page" aria-label="Crear"')
  })

  it("keeps Crear active on the existing report creation route", () => {
    expect(renderizar("/reportes/nuevo")).toContain('aria-current="page" aria-label="Crear"')
  })

  it("keeps the global header without a back button on report details and other routes", () => {
    for (const route of ["/reportes/5", "/reportes/nuevo", "/crear"]) {
      const markup = renderizar(route)
      expect(markup).not.toContain('aria-label="Volver"')
      expect(markup).toContain('aria-label="Reporty, ir al inicio"')
    }
  })

  it.each(["/admin", "/admin/reportes", "/defensoria", "/defensoria/reportes"])("deja solo la navegación del panel en %s", (ruta) => {
    expect(renderizar(ruta)).toBe("")
  })

  it("muestra el botón Donar en el encabezado y lo marca activo en /donar", () => {
    const enReportes = renderizar("/reportes")
    expect(enReportes).toMatch(/<a [^>]*href="\/donar"[^>]*>(?:(?!<\/a>).)*Donar<\/a>/)
    expect(enReportes).not.toMatch(/<a (?=[^>]*href="\/donar")(?=[^>]*aria-current)/)
    expect(renderizar("/donar")).toMatch(/<a (?=[^>]*href="\/donar")(?=[^>]*aria-current="page")/)
  })
})
