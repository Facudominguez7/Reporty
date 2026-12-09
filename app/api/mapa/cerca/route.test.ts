import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

import { POST } from "./route"

const mocks = vi.hoisted(() => ({ buscarCercanos: vi.fn(), leerEstadosCercanos: vi.fn() }))
vi.mock("@/database/queries/mapa/cercanos", () => mocks)

/** Arma un pedido al endpoint con el cuerpo dado. */
function pedir(cuerpo: unknown) {
  return POST(
    new NextRequest("http://localhost/api/mapa/cerca", {
      method: "POST",
      body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
      headers: { "content-type": "application/json" },
    }),
  )
}

const cercanos = [
  { tipo: "reporte", id: 7, titulo: "Bache", metros: 90 },
  { tipo: "mascota", id: 3, titulo: "perro", metros: 200 },
]

beforeEach(() => {
  mocks.buscarCercanos.mockReset().mockResolvedValue({ data: cercanos, error: null })
  mocks.leerEstadosCercanos.mockReset()
})

describe("POST /api/mapa/cerca", () => {
  it("busca con la coordenada redondeada a 4 decimales y responde sin caché", async () => {
    const respuesta = await pedir({ lat: -27.367891, lon: -55.896449, radio: 500 })

    expect(mocks.buscarCercanos).toHaveBeenCalledWith({ lat: -27.3679, lon: -55.8964, radio: 500 })
    expect(respuesta.status).toBe(200)
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store")
    expect(await respuesta.text()).toBe(JSON.stringify({ cercanos }))
    expect(mocks.leerEstadosCercanos).not.toHaveBeenCalled()
  })

  it("para verificar devuelve el estado y el punto público de los reportes que todavía aceptan Sigue igual", async () => {
    const tomado = { tipo: "reporte", id: 8, titulo: "Luz rota", metros: 91 }
    const cerrado = { ...tomado, id: 9, metros: 92 }
    mocks.buscarCercanos.mockResolvedValueOnce({ data: [...cercanos, tomado, cerrado], error: null })
    const punto = { lat: -27.3694, lon: -55.9004 }
    mocks.leerEstadosCercanos.mockResolvedValueOnce(new Map([
      [7, { estadoId: 1, ...punto }], [8, { estadoId: 4, ...punto }], [9, { estadoId: 2, ...punto }],
    ]))
    const respuesta = await pedir({ lat: -27.37, lon: -55.9, radio: 100, solo: "para-verificar" })

    expect(mocks.buscarCercanos).toHaveBeenCalledExactlyOnceWith({ lat: -27.37, lon: -55.9, radio: 100, estados: [1, 4] })
    expect(respuesta.status).toBe(200)
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store")
    expect(mocks.leerEstadosCercanos).toHaveBeenCalledExactlyOnceWith([7, 8, 9])
    expect(await respuesta.json()).toEqual({
      cercanos: [{ ...cercanos[0], estadoId: 1, ...punto }, { ...tomado, estadoId: 4, ...punto }],
    })
  })

  it("rechaza un modo desconocido sin consultar", async () => {
    const respuesta = await pedir({ lat: -27.37, lon: -55.9, radio: 100, solo: "reparados" })

    expect(respuesta.status).toBe(400)
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store")
    expect(await respuesta.json()).toEqual({ error: "Parámetros inválidos" })
    expect(mocks.buscarCercanos).not.toHaveBeenCalled()
  })

  it.each([
    ["fuera de Posadas", { lat: -34.6037, lon: -58.3816, radio: 500 }],
    ["con un radio menor que 100 m", { lat: -27.37, lon: -55.9, radio: 99 }],
    ["con un radio mayor que 2000 m", { lat: -27.37, lon: -55.9, radio: 2001 }],
    ["con un radio no entero", { lat: -27.37, lon: -55.9, radio: 500.5 }],
    ["sin radio", { lat: -27.37, lon: -55.9 }],
    ["con la latitud como texto", { lat: "-27.37", lon: -55.9, radio: 500 }],
    ["con un cuerpo que no es JSON", "lat=-27.37"],
  ])("responde 400 %s, sin consultar ni guardar caché", async (_caso, cuerpo) => {
    const respuesta = await pedir(cuerpo)

    expect(respuesta.status).toBe(400)
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store")
    expect(mocks.buscarCercanos).not.toHaveBeenCalled()
  })

  it("responde 500 sin escribir la coordenada en los logs si falla la consulta", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.buscarCercanos.mockResolvedValue({ data: [], error: { code: "57014", message: "canceling statement due to statement timeout" } })

    const respuesta = await pedir({ lat: -27.367891, lon: -55.896449, radio: 500 })

    expect(respuesta.status).toBe(500)
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store")
    const escrito = JSON.stringify(consola.mock.calls)
    expect(escrito).toContain("57014")
    expect(escrito).not.toMatch(/27\.36|55\.89/)
    consola.mockRestore()
  })

  it("tampoco escribe la coordenada si la consulta lanza una excepción", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.buscarCercanos.mockRejectedValue(new Error("fetch failed"))

    const respuesta = await pedir({ lat: -27.367891, lon: -55.896449, radio: 500 })

    expect(respuesta.status).toBe(500)
    expect(JSON.stringify(consola.mock.calls)).not.toMatch(/27\.36|55\.89/)
    consola.mockRestore()
  })
})
