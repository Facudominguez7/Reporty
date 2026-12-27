import { expect, test } from "./fixtures"
import { adminClient } from "./support/test-data"

test.describe("public browsing, without an account", () => {
  test("mobile header background stays fixed across pages and scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/reportes")

    const background = () => page.evaluate(() => {
      const style = getComputedStyle(document.body, "::after")
      return { position: style.position, image: style.backgroundImage, size: style.backgroundSize }
    })
    const initial = await background()
    expect(initial.position).toBe("fixed")
    expect(initial.image).toContain("mapaMobile.webp")
    const headerBackground = () => page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 8 }, animations: "disabled" })
    await page.evaluate(() => document.fonts.ready)
    const header = await headerBackground()

    await page.goto("/comunidad")
    await page.evaluate(() => document.fonts.ready)
    expect(await background()).toEqual(initial)
    expect(await headerBackground()).toEqual(header)
    await page.evaluate(() => {
      document.body.style.minHeight = "200vh"
      document.documentElement.style.scrollBehavior = "auto"
      window.scrollTo(0, document.body.scrollHeight)
    })
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    expect(await background()).toEqual(initial)
  })

  test("the map loads with report markers", async ({ page, testData }) => {
    const owner = await testData.createUser()
    await testData.createReport(owner)

    await page.goto("/mapa")

    await expect(page.locator(".leaflet-container")).toBeVisible()
    await expect(page.locator(".leaflet-marker-icon").first()).toBeVisible()
  })

  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    test(`map filters are clickable at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await page.addInitScript(() => localStorage.setItem("reporty_onboarding_completed", "true"))
      await page.goto("/mapa")
      await page.getByRole("button", { name: "Abrir filtros", exact: true }).click()
      await expect(page.getByPlaceholder("Título, descripción o referencia")).toBeVisible()
    })
  }

  test("en escritorio la leyenda, los términos y los créditos bajan a la altura de la barra; en teléfono quedan arriba", async ({ page }) => {
    /** Caja de un elemento visible del mapa. */
    const caja = async (selector: string) => {
      await expect(page.locator(selector)).toBeVisible()
      return (await page.locator(selector).boundingBox())!
    }
    /** Mide la barra y las piezas que la acompañan. */
    const medir = async () => ({
      barra: await caja('nav[aria-label="Navegación principal"] > div'),
      terminos: await caja('p:has(> a[href="/terminos"])'),
      creditos: await caja(".mapa-vidrio .leaflet-control-attribution"),
      leyenda: await caja('aside[aria-label="Leyenda del mapa"]'),
      controles: await caja('[role="group"][aria-label="Controles del mapa"]'),
    })

    for (const width of [1024, 1920]) {
      await page.setViewportSize({ width, height: 720 })
      await page.goto("/mapa")
      const { barra, terminos, creditos, leyenda, controles } = await medir()
      const piso = barra.y + barra.height
      expect(Math.abs(terminos.y + terminos.height - piso)).toBeLessThanOrEqual(2)
      expect(Math.abs(creditos.y + creditos.height - piso)).toBeLessThanOrEqual(2)
      // Se apilan a los costados, sin tocar la barra ni pisarse.
      expect(leyenda.y + leyenda.height).toBeLessThanOrEqual(terminos.y)
      expect(controles.y + controles.height).toBeLessThanOrEqual(creditos.y)
      expect(Math.max(leyenda.x + leyenda.width, terminos.x + terminos.width)).toBeLessThan(barra.x)
      expect(Math.min(creditos.x, controles.x)).toBeGreaterThan(barra.x + barra.width)
    }

    for (const width of [768, 1023]) {
      await page.setViewportSize({ width, height: 844 })
      await page.goto("/mapa")
      const { barra, terminos, creditos } = await medir()
      expect(terminos.y + terminos.height).toBeLessThanOrEqual(barra.y)
      expect(creditos.y + creditos.height).toBeLessThanOrEqual(barra.y)
    }
  })

  test("en celular el crédito queda a la izquierda sobre la franja y los términos en Más opciones", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("reporty_onboarding_completed", "true"))
    await page.goto("/mapa")
    const leyenda = page.getByRole("complementary", { name: "Leyenda del mapa" })
    const credito = page.locator(".leaflet-control-attribution")
    await expect(credito).toContainText("OpenStreetMap")
    await expect(leyenda.getByRole("listitem")).toHaveText(["Alta", "Media", "Baja"])
    await expect(leyenda.getByText("Tomado por Defensoría")).toBeVisible()
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 })
      const franja = (await leyenda.boundingBox())!
      const atribucion = (await credito.boundingBox())!
      const barra = (await page.locator('nav[aria-label="Navegación principal"] > div').boundingBox())!
      const controles = (await page.getByRole("group", { name: "Controles del mapa" }).boundingBox())!
      expect(franja.width).toBe(width - 24)
      expect(atribucion.x).toBe(franja.x)
      expect(atribucion.y + atribucion.height).toBeLessThan(franja.y)
      expect(controles.y + controles.height).toBeLessThan(franja.y)
      expect(franja.y + franja.height).toBeLessThan(barra.y)
      if (width === 390) expect(franja.height).toBeLessThan(36)
    }
    await expect(page.locator('p > a[href="/terminos"]')).toBeHidden()
    await page.getByRole("button", { name: "Más opciones" }).click()
    const enlace = page.getByRole("menuitem", { name: "Términos y condiciones" })
    await expect(enlace).toBeVisible()
    await expect(enlace).toHaveAttribute("href", "/terminos")
  })

  test("a report can be found in the list and opened", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const reporte = await testData.createReport(owner, { descripcion: "Pozo profundo frente a la plaza." })

    await page.goto(`/reportes?search=${encodeURIComponent(reporte.titulo)}`)
    await page.getByRole("link", { name: new RegExp(reporte.titulo) }).first().click()

    await expect(page).toHaveURL(new RegExp(`/reportes/${reporte.id}(\\?|$)`))
    await expect(page.getByRole("heading", { name: "Detalle del reporte" })).toBeVisible()
    await expect(page.getByText(reporte.titulo, { exact: true })).toBeVisible()
    await expect(page.getByText("Pozo profundo frente a la plaza.")).toBeVisible()
  })

  test("the map card keeps its report author", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const report = await testData.createReport(owner)
    await page.addInitScript(() => localStorage.setItem("reporty_onboarding_completed", "true"))

    await page.goto(`/mapa?search=${encodeURIComponent(report.titulo)}`)
    await page.locator(".leaflet-marker-icon:not(.custom-cluster-icon)").first().click()
    const card = page.locator("[data-tarjeta-mapa]")
    await expect(card.getByText(owner.username, { exact: true })).toBeVisible()
    await expect(card.locator(`a[href="/reportes/${report.id}"]`)).toBeVisible()
  })

  test("loading more reports preserves authors in the public API", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const reports = []
    for (let i = 0; i < 13; i++) {
      reports.push(await testData.createReport(owner, { titulo: `${owner.username} report ${i}` }))
    }

    await page.goto(`/reportes?search=${encodeURIComponent(owner.username)}`)
    const response = page.waitForResponse((result) => result.url().includes("/api/reportes?") && result.status() === 200)
    await page.getByRole("button", { name: "Cargar Más Reportes" }).click()
    const body = await (await response).json()

    expect(body.offset).toBe(12)
    expect(body.hasMore).toBe(false)
    expect(body.data).toHaveLength(1)
    expect(body.data[0].author).toBe(owner.username)
    for (const report of reports) await expect(page.getByText(report.titulo, { exact: true })).toBeVisible()
  })

  test("report detail loads additional photos lazily", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const report = await testData.createReport(owner)
    const { error } = await adminClient().from("fotos_reporte").insert([
      { reporte_id: report.id, url: "/logos/logoSinBg.png" },
      { reporte_id: report.id, url: "/logos/logoSinBg.png" },
    ])
    if (error) throw error

    await page.goto(`/reportes/${report.id}`)
    const first = page.getByAltText(/^Foto 1 del reporte/)
    const second = page.getByAltText(/^Foto 2 del reporte/)
    await expect(first).toBeVisible()
    await expect(first).not.toHaveAttribute("loading", "lazy")
    await expect(second).toHaveAttribute("loading", "lazy")
    await expect(second).toHaveAttribute("src", /logoSinBg\.png/)
  })

  test("community shows its ranking and report summary", async ({ page }) => {
    await page.goto("/comunidad")
    await expect(page.getByText("Personas que más reportan")).toBeVisible()
    await page.getByRole("tab", { name: "Reportes", exact: true }).click()
    await expect(page.getByText("Reportes totales", { exact: true })).toBeVisible()
  })

  test("the state filter leaves out reports in other states", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const reporte = await testData.createReport(owner)
    const search = encodeURIComponent(reporte.titulo)

    await page.goto(`/reportes?search=${search}&estado=Pendiente`)
    await expect(page.getByText(reporte.titulo).first()).toBeVisible()

    await page.goto(`/reportes?search=${search}&estado=Reparado`)
    await expect(page.getByText(reporte.titulo)).toHaveCount(0)
  })

  test("publishing a lost pet asks for an account and never offers the guest access (#211)", async ({ page }) => {
    await page.goto("/mascotas/nueva")

    await expect(page).toHaveURL(/\/auth\?next=/)
    await expect(page.getByRole("tab", { name: "Registrarme", exact: true })).toBeVisible()
    await expect(page.getByRole("tab", { name: "Invitado", exact: true })).toHaveCount(0)
  })

  test("a report that does not exist says so", async ({ page }) => {
    await page.goto("/reportes/999999999")

    await expect(page.getByText("Reporte no encontrado", { exact: true })).toBeVisible()
  })
})
