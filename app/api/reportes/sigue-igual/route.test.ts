import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), usuario: vi.fn(), rol: vi.fn() }))
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({}) }))
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }))
vi.mock("@/lib/auth/usuario-de-lectura", () => ({ obtenerUsuarioDeLectura: mocks.usuario }))
vi.mock("@/lib/authz/roles", async (original) => ({
  ...(await original<typeof import("@/lib/authz/roles")>()),
  getUserRoleContext: mocks.rol,
}))
import { GET } from "./route"

/** Pide el estado de los ids indicados. */
const pedir = (ids: string) => GET(new NextRequest(`https://reporty.test/api/reportes/sigue-igual?ids=${ids}`))

describe("GET /api/reportes/sigue-igual", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.usuario.mockResolvedValue(null)
    mocks.rpc.mockResolvedValue({ data: [{ reporte_id: 7, vecinos: 4, reparados: 0, opinion: null, disponible_desde: null, deshacible: true, foto_en_verificacion: false }], error: null })
  })

  it("devuelve el conteo a un visitante, sin caché", async () => {
    const respuesta = await pedir("7,7,8")
    expect(await respuesta.json()).toEqual({ participacion: "ingresar", reportes: { 7: { vecinos: 4, reparados: 0, opinion: null, disponibleDesde: null, deshacible: true, fotoEnVerificacion: false } } })
    expect(respuesta.headers.get("Cache-Control")).toBe("private, no-store")
    expect(mocks.rpc).toHaveBeenCalledWith("estado_sigue_igual", { p_reportes: [7, 8], p_usuario_id: null, p_dispositivo: null })
  })

  it.each([
    [{ id: "u", is_anonymous: false, correo_confirmado: true }, 2, "si"],
    [{ id: "u", is_anonymous: false, correo_confirmado: true }, 4, "no"],
    [{ id: "u", is_anonymous: true, correo_confirmado: false }, 5, "ingresar"],
    [{ id: "u", is_anonymous: false, correo_confirmado: false }, 2, "confirmar"],
  ])("decide la participación de %o con rol %i", async (usuario, roleId, participacion) => {
    mocks.usuario.mockResolvedValue(usuario)
    mocks.rol.mockResolvedValue({ data: { roleId }, error: null })
    expect((await (await pedir("7")).json()).participacion).toBe(participacion)
    expect(mocks.rpc).toHaveBeenCalledWith("estado_sigue_igual", { p_reportes: [7], p_usuario_id: participacion === "si" ? "u" : null, p_dispositivo: null })
  })

  it("reconoce al dispositivo sin crear uno", async () => {
    const respuesta = await GET(new NextRequest("https://reporty.test/api/reportes/sigue-igual?ids=7", {
      headers: { cookie: "reporty_dispositivo=3f2b8c1e-5d4a-4e6f-8a9b-0c1d2e3f4a5b" },
    }))
    expect(mocks.rpc).toHaveBeenCalledWith("estado_sigue_igual", {
      p_reportes: [7], p_usuario_id: null, p_dispositivo: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(respuesta.headers.get("set-cookie")).toBeNull()
    expect((await pedir("7")).headers.get("set-cookie")).toBeNull()
  })

  it.each(["", "0", "a", "1,,2", "-3", "1.5", Array.from({ length: 101 }, (_, i) => i + 1).join(",")])("rechaza ids inválidos: %s", async (ids) => {
    expect((await pedir(ids)).status).toBe(400)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it("responde 500 si la base falla", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "caída" } })
    expect((await pedir("7")).status).toBe(500)
  })
})
