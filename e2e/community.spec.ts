import { expect, test } from "./fixtures"
import type { BrowserContext, Locator, Page } from "@playwright/test"
import { signIn } from "./support/auth"
import { adminClient, uniqueTag } from "./support/test-data"

/** Espera el compositor inline de aportes dentro de la actividad. */
async function abrirCompositor(page: Page) {
  await page.getByRole("combobox", { name: "¿Qué novedad tenés?" }).waitFor()
}

/**
 * Desplaza un control al centro de la ventana antes de hacer clic, para que la navegación fija
 * inferior y el aviso flotante de reparación no intercepten el puntero.
 *
 * @param page - Página con la ficha o el panel.
 * @param locator - Control a accionar.
 */
async function clickEnCentro(page: Page, locator: Locator) {
  // El aviso de primera visita vive sobre el botón flotante; se descarta si está a la vista.
  const entendido = page.getByRole("button", { name: "Entendido", exact: true })
  if (await entendido.isVisible().catch(() => false)) await entendido.click({ timeout: 500 }).catch(() => {})
  await expect(locator).toBeEnabled()
  await locator.evaluate((elemento) => elemento.scrollIntoView({ block: "center", behavior: "instant" }))
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  }))
  await locator.click()
}

/** Dibuja en el navegador una foto liviana para las pruebas de evidencia. */
async function fotoEvidencia(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = 800
    canvas.height = 600
    const context = canvas.getContext("2d")!
    context.fillStyle = "#5b6b4a"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = "#8a8f86"
    context.fillRect(120, 120, 560, 360)
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1]
  })
  return { name: "reparacion.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") }
}

type CapturedEmail = { to: string[]; subject: string; text: string; html: string }

/** Poll the local capture: a successful mutation alone does not prove email delivery. */
async function notification(to: string, subject: string): Promise<CapturedEmail> {
  let matches: CapturedEmail[] = []
  await expect.poll(async () => {
    const response = await fetch(`${process.env.E2E_FAKE_RESEND_URL}/emails?to=${encodeURIComponent(to)}`)
    expect(response.ok).toBeTruthy()
    const emails = await response.json() as CapturedEmail[]
    matches = emails.filter((email) => email.subject === subject)
    return matches.length
  }).toBe(1)
  return matches[0]
}

test.describe("community", () => {
  test("visitors can verify without an account and are directed to sign in for «No existe»", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const report = await testData.createReport(owner)
    await page.goto(`/reportes/${report.id}`)

    const verificacion = page.getByRole("region", { name: "Verificación del problema" })
    await expect(verificacion.getByRole("button", { name: "Sigue igual", exact: true })).toBeVisible()
    await expect(verificacion.getByRole("button", { name: "Está reparado", exact: true })).toBeVisible()
    await verificacion.getByRole("button", { name: "Sigue igual", exact: true }).click()
    await expect(verificacion.getByText("1 vecino dice que sigue igual", { exact: true })).toBeVisible()
    await expect(verificacion.getByRole("button", { name: "Deshacer", exact: true })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/reportes/${report.id}$`))

    // Sin cuenta «Está reparado» es un aviso de un toque; la foto pide iniciar sesión.
    await verificacion.getByRole("button", { name: "Está reparado", exact: true }).click()
    await expect(verificacion.getByText("1 vecino dice que está reparado", { exact: true })).toBeVisible()
    const invitacion = page.getByRole("link", { name: /¿Tenés una foto\?/ })
    await expect(invitacion).toHaveAttribute(
      "href",
      `/auth?next=${encodeURIComponent(`/reportes/${report.id}?accion=reparado`)}`,
    )

    await page.goto(`/reportes/${report.id}`)
    const acciones = page.getByRole("group", { name: "Acciones sobre el reporte" })
    await clickEnCentro(page, acciones.getByRole("button", { name: "No existe", exact: true }))
    await expect(page).toHaveURL(new RegExp(`/auth\\?next=(?:%2F|/)reportes(?:%2F|/)${report.id}`))
  })

  test("a citizen comments and the report owner receives the notification", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const citizen = await testData.createUser()
    const report = await testData.createReport(owner)
    const comment = "El problema sigue igual"
    await signIn(page, citizen)
    await page.goto(`/reportes/${report.id}`)
    await abrirCompositor(page)
    const contribution = page.getByRole("combobox", { name: "¿Qué novedad tenés?" })
    const publish = page.getByRole("button", { name: "Publicar", exact: true })
    // La selección se repite si ocurrió antes de que React hidratara el compositor.
    await expect(async () => {
      await contribution.selectOption("problema_sigue_igual")
      await expect(publish).toBeEnabled({ timeout: 1_000 })
    }).toPass({ timeout: 15_000 })
    await clickEnCentro(page, publish)
    await page.getByRole("alertdialog").getByRole("button", { name: "Publicar actualización" }).click()
    await expect(page.getByRole("alertdialog")).toBeHidden()
    // El compositor inline se limpia y permanece disponible tras publicar.
    await expect(contribution).toBeVisible()
    await expect(contribution).toHaveValue("")
    // El aporte aparece como texto propio; el texto del combo no cuenta como publicación.
    const published = page.getByRole("paragraph").filter({ hasText: comment })
    await expect(published).toHaveCount(1)
    await page.reload()
    await expect(published).toHaveCount(1)

    const email = await notification(owner.email, `Nuevo comentario en tu reporte: ${report.titulo}`)
    expect(email.to).toEqual([owner.email])
    expect(email.text).toContain(comment)
    expect(email.text).toContain(citizen.username)
    expect(email.text).toContain(report.titulo)
    expect(email.text).toContain(`/reportes/${report.id}`)
    expect(email.html).toContain(comment)
  })

  test("the update form is inline in the activity card", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const reader = await testData.createUser()
    const report = await testData.createReport(owner)
    await signIn(page, reader)
    await page.goto(`/reportes/${report.id}`)

    const activityCard = page.locator('[data-slot="card"]').filter({ has: page.getByText("Actualizaciones y Comentarios", { exact: true }) }).first()
    await expect(activityCard.getByText("Aún no hay actividad", { exact: true })).toBeVisible()
    await expect(activityCard.getByRole("combobox", { name: "¿Qué novedad tenés?" })).toBeVisible()

    // La cámara flotante de reparación vive fuera de la tarjeta de actividad.
    await expect(page.getByRole("button", { name: "¿Ya lo arreglaron?", exact: true })).toHaveCount(1)
    await expect(activityCard.getByRole("button", { name: "¿Ya lo arreglaron?", exact: true })).toHaveCount(0)
  })

  test("un ciudadano vota «No existe» y conserva una sola recompensa", async ({ page, testData }) => {
    const autor = await testData.createUser()
    const ciudadano = await testData.createUser()
    const reporte = await testData.createReport(autor)
    const supabase = adminClient()
    /** Consulta el saldo del ciudadano descartable, sin modificarlo. */
    const puntos = async () => {
      const { data, error } = await supabase.from("profiles").select("puntos").eq("id", ciudadano.id).single()
      if (error) throw error
      return data.puntos ?? 0
    }
    const saldoInicial = await puntos()
    await signIn(page, ciudadano)
    await page.goto(`/reportes/${reporte.id}`)
    const controles = page.getByRole("group", { name: "Acciones sobre el reporte" })
    const noExiste = controles.getByRole("button", { name: /^No existe/ })

    await expect(noExiste).toHaveText("No existe")
    await expect(noExiste).toHaveAttribute("aria-pressed", "false")
    await clickEnCentro(page, noExiste)
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirmar Voto" }).click()
    await expect(noExiste).toHaveText("No existe · Tu voto")
    await expect(noExiste).toHaveAttribute("aria-pressed", "true")
    await expect(noExiste).toBeDisabled()
    await expect.poll(puntos).toBe(saldoInicial + 1)

    await page.reload()
    await expect(noExiste).toHaveText("No existe · Tu voto")
    await expect(noExiste).toHaveAttribute("aria-pressed", "true")
    await expect(noExiste).toBeDisabled()
    expect(await puntos()).toBe(saldoInicial + 1)
  })

  test("la evidencia de una reparación se modera y se valida con tres confirmaciones", async ({ browser, page, testData }) => {
    const owner = await testData.createUser()
    const autorEvidencia = await testData.createUser()
    const confirmadores = await Promise.all(Array.from({ length: 3 }, () => testData.createUser()))
    const admin = await testData.createUser()
    // Only elevate this disposable local user, never a pre-existing profile.
    const { data, error } = await adminClient().from("profiles").update({ rol_id: 1 }).eq("id", admin.id).select("rol_id").single()
    expect(error).toBeNull()
    expect(data?.rol_id).toBe(1)
    const report = await testData.createReport(owner)
    const contexts: BrowserContext[] = []
    const baseURL = "http://127.0.0.1:3100"

    try {
      // Una cuenta ajena informa la reparación con foto y frase del catálogo cerrado.
      await signIn(page, autorEvidencia)
      await page.goto(`/reportes/${report.id}`)
      await page.getByRole("region", { name: "Verificación del problema" })
        .getByRole("button", { name: "Está reparado", exact: true }).click()
      await page.locator("#evidencia-foto-camara").setInputFiles(await fotoEvidencia(page))
      await page.getByLabel("¿Qué se arregló?").selectOption("taparon_el_bache_con_asfalto_nuevo")
      await clickEnCentro(page, page.getByRole("button", { name: "Enviar evidencia", exact: true }))
      await page.getByRole("button", { name: "Confirmar envío", exact: true }).click()
      await expect(page.getByText("Evidencia enviada", { exact: true })).toBeVisible({ timeout: 30_000 })
      const service = adminClient()
      let estadoEvidencia: string | null = null
      await expect.poll(async () => {
        const { data, error } = await service.from("evidencias_reparacion").select("estado")
          .eq("reporte_id", report.id).maybeSingle()
        if (error) throw error
        estadoEvidencia = data?.estado ?? null
        return estadoEvidencia
      }, { timeout: 30_000 }).not.toBeNull()
      const cerrarEvidencia = page.getByRole("button", { name: "Cerrar la hoja de reparación" })
      if (await cerrarEvidencia.isVisible()) await cerrarEvidencia.click()
      // S2: subir la foto no cambia el estado del reporte.
      await expect(page.getByText("Estado: Pendiente", { exact: true })).toBeVisible()

      // Si la moderación la dejó privada, se aprueba desde la cola existente; si ya se
      // publicó automáticamente, sigue el mismo camino de verificación comunitaria.
      if (estadoEvidencia === "informada") {
        const adminContext = await browser.newContext({ baseURL, locale: "es-AR" })
        contexts.push(adminContext)
        const adminPage = await adminContext.newPage()
        await signIn(adminPage, admin)
        await adminPage.goto("/admin/moderacion")
        const moderationCard = adminPage.locator('[data-slot="card"]')
          .filter({ has: adminPage.getByRole("link", { name: `Reporte #${report.id}`, exact: true }) })
          .first()
        await expect(moderationCard).toBeVisible()
        await moderationCard.getByRole("button", { name: "Aprobar y publicar", exact: true }).click()
        await expect(moderationCard.getByText("Publicada", { exact: true })).toBeVisible({ timeout: 15_000 })
      }
      await expect.poll(async () => {
        const { data, error } = await service.from("evidencias_reparacion").select("estado")
          .eq("reporte_id", report.id).maybeSingle()
        if (error) throw error
        return data?.estado ?? null
      }, { timeout: 15_000 }).toBe("en_verificacion")

      // Tres cuentas independientes confirman y la tercera cierra el reporte como Reparado.
      for (let indice = 0; indice < confirmadores.length; indice++) {
        const context = await browser.newContext({ baseURL, locale: "es-AR" })
        contexts.push(context)
        const voterPage = await context.newPage()
        await signIn(voterPage, confirmadores[indice])
        await voterPage.goto(`/reportes/${report.id}`)
        await expect(voterPage.getByText(`En verificación · ${indice} de 3 confirmaciones`, { exact: true })).toBeVisible()
        await voterPage.getByRole("button", { name: "Ver la evidencia", exact: true }).click()
        await expect(voterPage.getByText("En verificación", { exact: true }).last()).toBeVisible()
        await voterPage.getByRole("button", { name: "Confirmar reparación", exact: true }).click()
        if (indice < confirmadores.length - 1) {
          await expect(voterPage.getByRole("progressbar", { name: "Confirmaciones de la reparación" }))
            .toHaveAttribute("aria-valuenow", String(indice + 1))
        } else {
          await expect(voterPage.getByText("Estado: Reparado", { exact: true })).toBeVisible({ timeout: 15_000 })
          await expect(voterPage.getByRole("progressbar", { name: "Confirmaciones de la reparación" })).toHaveCount(0)
          const cerrar = voterPage.getByRole("button", { name: "Cerrar la hoja de reparación" })
          if (await cerrar.isVisible()) await cerrar.click()
          await voterPage.reload()
          await expect(voterPage.getByText("Estado: Reparado", { exact: true })).toBeVisible()
        }
      }
    } finally {
      await Promise.all(contexts.map((context) => context.close()))
    }

    const email = await notification(owner.email, `Tu reporte "${report.titulo}" cambió de estado`)
    expect(email.to).toEqual([owner.email])
    expect(email.text).toContain("Reparado")
    expect(email.text).toContain(`/reportes/${report.id}`)
  })

  test("the «No existe» vote confirmation explains points and remains accessible", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const voter = await testData.createUser()
    const report = await testData.createReport(owner)
    const accessibilityWarnings: string[] = []
    page.on("console", (message) => {
      if (message.text().includes("AlertDialogContent requires a description")) accessibilityWarnings.push(message.text())
    })

    await signIn(page, voter)
    await page.goto(`/reportes/${report.id}`)
    await expect(page.getByRole("button", { name: /^Reparado(?: · Tu voto)?$/ })).toHaveCount(0)
    const noExistsButton = page.getByRole("group", { name: "Acciones sobre el reporte" })
      .getByRole("button", { name: /^No existe(?: · Tu voto)?$/ })

    await clickEnCentro(page, noExistsButton)
    const noExistsDialog = page.getByRole("alertdialog")
    await expect(noExistsDialog).toBeVisible()
    const noExistsPointMessage = await noExistsDialog.getByText("Tu primer voto sumará 1 punto.", { exact: true }).count()
    const noExistsDescriptionId = await noExistsDialog.getAttribute("aria-describedby")
    const noExistsDescriptionTargetCount = noExistsDescriptionId
      ? await page.locator(`[id="${noExistsDescriptionId}"]`).count()
      : 0
    const noExistsHasDescription = noExistsDescriptionTargetCount > 0
    await noExistsDialog.getByRole("button", { name: "Cancelar" }).click()

    expect({ noExistsPointMessage, noExistsHasDescription, accessibilityWarnings }).toEqual({
      noExistsPointMessage: 1,
      noExistsHasDescription: true,
      accessibilityWarnings: [],
    })
  })

  test("an administrator changes state and the owner receives the notification", async ({ page, testData }) => {
    const owner = await testData.createUser()
    const admin = await testData.createUser()
    // Only elevate this disposable local user, never a pre-existing profile.
    const { data, error } = await adminClient().from("profiles").update({ rol_id: 1 }).eq("id", admin.id).select("rol_id").single()
    expect(error).toBeNull()
    expect(data?.rol_id).toBe(1)
    const report = await testData.createReport(owner)
    const description = `Reparación verificada ${uniqueTag()}`
    await signIn(page, admin)
    await page.goto(`/reportes/${report.id}`)
    await page.getByRole("button", { name: "Editar reporte", exact: true }).click()
    await page.getByRole("combobox", { name: "Estado del reporte", exact: true }).click()
    await page.getByRole("option", { name: "Reparado", exact: true }).click()
    await expect(page.getByPlaceholder("Comentario del cambio (opcional)")).toBeVisible()
    await page.getByPlaceholder("Comentario del cambio (opcional)").fill(description)
    await clickEnCentro(page, page.getByRole("button", { name: "Guardar cambios", exact: true }))
    await expect(page.getByText("Cambios guardados", { exact: true })).toBeVisible()
    await expect(page.getByText("Estado: Reparado", { exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByText("Estado: Reparado", { exact: true })).toBeVisible()
    const email = await notification(owner.email, `Tu reporte "${report.titulo}" cambió de estado`)
    expect(email.to).toEqual([owner.email])
    expect(email.text).toContain("Reparado")
    expect(email.text).toContain(description)
    expect(email.text).toContain(report.titulo)
    expect(email.text).toContain(`/reportes/${report.id}`)
  })
})
