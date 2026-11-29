import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rol: vi.fn(), single: vi.fn(), rpc: vi.fn() }))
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
    mocks.getUser.mockResolvedValue({ data: { user: cuenta } })
    mocks.rol.mockResolvedValue({ data: { roleId: 2 }, error: null })
    mocks.rpc.mockReturnValue({ single: mocks.single })
    mocks.single.mockResolvedValue({ data: { vecinos: 5, disponible_desde: "2026-12-06T12:00:00Z" }, error: null })
  })

  it("registra y deshace con la persona de la sesión", async () => {
    expect(await registrarSigueIgualAction(7)).toEqual({ success: true, data: { vecinos: 5, disponibleDesde: "2026-12-06T12:00:00Z" } })
    expect(mocks.rpc).toHaveBeenCalledWith("registrar_sigue_igual", { p_reporte_id: 7, p_usuario_id: "u" })
    expect(await deshacerSigueIgualAction(7)).toEqual({ success: true, data: { vecinos: 5, disponibleDesde: null } })
    expect(mocks.rpc).toHaveBeenLastCalledWith("deshacer_sigue_igual", { p_reporte_id: 7, p_usuario_id: "u" })
  })

  it.each([
    ["sin sesión", null, 2],
    ["invitado", { ...cuenta, is_anonymous: true }, 5],
    ["correo sin confirmar", { ...cuenta, email_confirmed_at: undefined }, 2],
    ["operador", cuenta, 4],
  ])("rechaza %s sin escribir", async (_caso, user, roleId) => {
    mocks.getUser.mockResolvedValue({ data: { user } })
    mocks.rol.mockResolvedValue({ data: { roleId }, error: null })
    for (const accion of [registrarSigueIgualAction, deshacerSigueIgualAction]) {
      expect((await accion(7)).success).toBe(false)
    }
    expect(mocks.rpc).not.toHaveBeenCalled()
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
