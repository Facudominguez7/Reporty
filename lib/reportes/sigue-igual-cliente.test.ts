import { afterEach, expect, it, vi } from "vitest"

import { leerEstadoSigueIgual } from "./sigue-igual-cliente"

afterEach(() => vi.unstubAllGlobals())

it("junta las tarjetas en un solo pedido", async () => {
  const pedir = vi.fn(async () => Response.json({ participacion: "si", reportes: { 1: { vecinos: 4, reparados: 0, opinion: null, disponibleDesde: null, deshacible: true, fotoEnVerificacion: false } } }))
  vi.stubGlobal("fetch", pedir)
  expect(await Promise.all([1, 2, 1].map(leerEstadoSigueIgual))).toEqual([
    { vecinos: 4, reparados: 0, opinion: null, disponibleDesde: null, deshacible: true, fotoEnVerificacion: false, participacion: "si" },
    null,
    { vecinos: 4, reparados: 0, opinion: null, disponibleDesde: null, deshacible: true, fotoEnVerificacion: false, participacion: "si" },
  ])
  expect(pedir).toHaveBeenCalledOnce()
  expect(pedir).toHaveBeenCalledWith("/api/reportes/sigue-igual?ids=1,2", { cache: "no-store" })
})

it("queda sin estado si el pedido falla", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })))
  expect(await leerEstadoSigueIgual(1)).toBeNull()
})
