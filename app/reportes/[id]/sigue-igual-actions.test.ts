import { AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rol: vi.fn(), single: vi.fn(), rpc: vi.fn(), cookies: new Map<string, string>() }))
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "cf-connecting-ip": "1.1.1.1" }),
  cookies: async () => ({
    get: (nombre: string) => (mocks.cookies.has(nombre) ? { value: mocks.cookies.get(nombre) } : undefined),
    set: (nombre: string, valor: string) => mocks.cookies.set(nombre, valor),
  }),
}))
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }))
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }))
vi.mock("@/lib/authz/roles", async (original) => ({
  ...(await original<typeof import("@/lib/authz/roles")>()),
  getUserRoleContext: mocks.rol,
}))
import { deshacerSigueIgualAction, registrarSigueIgualAction } from "./sigue-igual-actions"

const cuenta = { id: "u", is_anonymous: false, email_confirmed_at: "2026-11-01T00:00:00Z" }

describe("acciones «Sigue igual»", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.cookies.clear()
    mocks.getUser.mockResolvedValue({ data: { user: cuenta } })
    mocks.rol.mockResolvedValue({ data: { roleId: 2 }, error: null })
    mocks.rpc.mockReturnValue({ single: mocks.single })
    mocks.single.mockResolvedValue({ data: { deshecha: true, vecinos: 5, reparados: 1, opinion: "igual", disponible_desde: "2026-12-06T12:00:00Z", puntos: 1, deshacible: true }, error: null })
  })

  it("con cuenta registra y deshace con la sesión, e informa el punto", async () => {
    expect(await registrarSigueIgualAction(7)).toEqual({ success: true, data: { vecinos: 5, reparados: 1, opinion: "igual", disponibleDesde: "2026-12-06T12:00:00Z", puntos: 1, deshacible: true } })
    expect(mocks.rpc).toHaveBeenCalledWith("registrar_sigue_igual", {
      p_reporte_id: 7, p_usuario_id: "u", p_dispositivo: expect.stringMatching(/^[0-9a-f]{64}$/), p_red: expect.stringMatching(/^[0-9a-f]{64}$/), p_opinion: "igual",
    })
    expect(await deshacerSigueIgualAction(7)).toEqual({ success: true, data: { vecinos: 5, reparados: 1, opinion: null, disponibleDesde: null, puntos: 0, deshacible: true } })
    expect(mocks.rpc).toHaveBeenLastCalledWith("deshacer_sigue_igual", {
      p_reporte_id: 7, p_usuario_id: "u", p_dispositivo: mocks.rpc.mock.calls[0][1].p_dispositivo,
    })
  })

  it.each([
    ["sin sesión", null, 2],
    ["invitado", { ...cuenta, is_anonymous: true }, 5],
    ["correo sin confirmar", { ...cuenta, email_confirmed_at: undefined }, 2],
  ])("%s verifica y deshace con su dispositivo, nunca como cuenta", async (_caso, user, roleId) => {
    mocks.getUser.mockResolvedValue({ data: { user } })
    mocks.rol.mockResolvedValue({ data: { roleId }, error: null })
    expect((await registrarSigueIgualAction(7)).success).toBe(true)
    const { p_usuario_id, p_dispositivo } = mocks.rpc.mock.calls[0][1]
    expect(p_usuario_id).toBeNull()
    expect(p_dispositivo).toMatch(/^[0-9a-f]{64}$/)
    expect([...mocks.cookies.values()]).not.toContain(p_dispositivo)
    await deshacerSigueIgualAction(7)
    expect(mocks.rpc).toHaveBeenLastCalledWith("deshacer_sigue_igual", { p_reporte_id: 7, p_usuario_id: null, p_dispositivo })
  })

  it("una falla de Auth no se toma como visitante", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError("caída", 503) })
    for (const accion of [registrarSigueIgualAction, deshacerSigueIgualAction]) expect((await accion(7)).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.cookies.size).toBe(0)
  })

  it("sin sesión verifica aunque Auth informe que falta", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() })
    expect((await registrarSigueIgualAction(7)).success).toBe(true)
  })

  it("deshacer sin haber verificado no crea la cookie", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    await deshacerSigueIgualAction(7)
    expect(mocks.cookies.size).toBe(0)
  })

  it("no da por deshecha una verificación que sigue en pie", async () => {
    mocks.single.mockResolvedValue({ data: { deshecha: false, vecinos: 1, reparados: 0 }, error: null })
    expect(await deshacerSigueIgualAction(7)).toEqual({ success: false, error: expect.stringContaining("Actualizá la página") })
  })

  it("el operador no verifica", async () => {
    mocks.rol.mockResolvedValue({ data: { roleId: 4 }, error: null })
    for (const accion of [registrarSigueIgualAction, deshacerSigueIgualAction]) expect((await accion(7)).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it("sin cuenta avisa que está reparado con su dispositivo", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    mocks.single.mockResolvedValue({ data: { vecinos: 0, reparados: 1, opinion: "reparado", disponible_desde: "2026-12-06T12:00:00Z", puntos: 0, deshacible: true }, error: null })
    expect(await registrarSigueIgualAction(7, "reparado")).toMatchObject({ success: true, data: { reparados: 1, opinion: "reparado", puntos: 0 } })
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_usuario_id: null, p_opinion: "reparado" })
  })

  it.each([["PSI04", "foto"], ["PSI01", "no acepta avisos"]])("explica el rechazo %s del aviso", async (code, texto) => {
    mocks.single.mockResolvedValue({ data: null, error: { code, message: "x" } })
    expect(await registrarSigueIgualAction(7, "reparado")).toEqual({ success: false, error: expect.stringContaining(texto) })
  })

  it("rechaza una opinión desconocida sin escribir", async () => {
    expect(await registrarSigueIgualAction(7, "otra" as "igual")).toEqual({ success: false, error: "Opción inválida." })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it("explica el tope por red", async () => {
    mocks.single.mockResolvedValue({ data: null, error: { code: "PSI03", message: "x" } })
    expect(await registrarSigueIgualAction(7)).toEqual({ success: false, error: "Hubo demasiadas verificaciones desde tu red. Probá de nuevo más tarde." })
  })

  it("rechaza si no se pudo leer el rol", async () => {
    mocks.rol.mockResolvedValue({ data: null, error: { message: "caída" } })
    expect((await registrarSigueIgualAction(7)).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it.each([0, -1, 1.5, Number.NaN, "7" as unknown as number])("rechaza el id %s", async (id) => {
    expect(await registrarSigueIgualAction(id)).toEqual({ success: false, error: "Reporte inválido." })
    expect(mocks.getUser).not.toHaveBeenCalled()
  })

  it("explica que el reporte está cerrado", async () => {
    mocks.single.mockResolvedValue({ data: null, error: { code: "PSI01", message: "x" } })
    expect(await registrarSigueIgualAction(7)).toEqual({ success: false, error: "Este reporte ya está cerrado o no está disponible." })
  })
})
