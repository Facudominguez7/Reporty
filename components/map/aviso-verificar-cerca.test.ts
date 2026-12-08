/** Pruebas del contenido visible del aviso de verificación. */
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import { AvisoVerificarCerca } from "./aviso-verificar-cerca"

vi.mock("@/app/reportes/[id]/sigue-igual-actions", () => ({
  registrarSigueIgualAction: vi.fn(),
  deshacerSigueIgualAction: vi.fn(),
}))

describe("AvisoVerificarCerca", () => {
  const reporte = { tipo: "reporte", id: 7, titulo: "Bache de la esquina", metros: 25, estadoId: 1 } as const
  const estado = { vecinos: 0, reparados: 0, opinion: null, disponibleDesde: null, deshacible: false, fotoEnVerificacion: false } as const

  it("muestra el reporte, ambos accesos rápidos, el cierre y la recomendación", () => {
    const html = renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte, estado: { ...estado, participacion: "si" }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))
    expect(html).toContain("Bache de la esquina")
    expect(html).toContain("a 25 m")
    expect(html).toContain("Sigue igual")
    expect(html).toContain("Está reparado")
    expect(html).toContain("/reportes/7?returnTo=%2Fmapa&amp;accion=reparado")
    expect(html).toContain('aria-label="Cerrar aviso de verificación"')
    expect(html).toContain("Verificá cuando estés en un lugar seguro y no estés manejando.")
  })

  it.each([4, undefined])("solo ofrece Sigue igual si el reporte no acepta reparación (%s)", (estadoId) => {
    const candidato = { ...reporte, estadoId }
    const html = renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte: candidato, estado: { ...estado, participacion: "ingresar" }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))
    expect(html).toContain("Sigue igual")
    expect(html).not.toContain("Está reparado")
  })

  it("enlaza a la verificación de la foto existente sin ofrecer cargar otra", () => {
    const html = renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte, estado: { ...estado, participacion: "ingresar", fotoEnVerificacion: true }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))
    expect(html).toContain("Está reparado")
    expect(html).toContain("/reportes/7?returnTo=%2Fmapa&amp;accion=verificar")
  })

  it("ofrece el aviso sin foto cuando la persona todavía no confirmó su cuenta", () => {
    const html = renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte, estado: { ...estado, participacion: "confirmar" }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))
    expect(html).toContain("Está reparado</button>")
    expect(html).not.toContain("accion=reparado")
  })

  it("no muestra el aviso a un operador", () => {
    expect(renderToStaticMarkup(createElement(AvisoVerificarCerca, {
      reporte, estado: { ...estado, participacion: "no" }, onCerrar: vi.fn(), onVerificado: vi.fn(),
    }))).toBe("")
  })
})
