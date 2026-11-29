import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/components/sigue-igual/fila-sigue-igual", () => ({
  FilaSigueIgual: ({ reporteId, aceptaReparacion }: { reporteId: number; aceptaReparacion: boolean }) =>
    createElement("div", { "data-fila": `${reporteId}-${aceptaReparacion}` }),
}))

import { TarjetaMapa, type ElegidoMapa, type ReporteMapa } from "./tarjeta-mapa"

const reporte = {
  id: 7, title: "Bache en Uruguay", description: "Pozo profundo", category: "Bache", priority: "Alta", status: "Pendiente",
  estadoId: 1, location: "-27.3, -55.9", barrio: "Villa Sarita", coordinates: [-27.36, -55.89] as [number, number],
  author: "vecina", createdAt: "2026-11-15T12:00:00Z", image: "https://reporty.test/foto.jpg",
}
const mascota = {
  id: 9, species: "Gato", description: "Blanca", status: "Perdida" as const, createdAt: "2026-01-02", phone: "123",
  image: "/api/mascotas/9/foto", coordinates: [-27.36, -55.89] as [number, number],
}
const dibujar = (elegido: ElegidoMapa) => renderToStaticMarkup(createElement(TarjetaMapa, { elegido, onCerrar: vi.fn() }))
const deReporte = (cambios: Partial<ReporteMapa> = {}) =>
  dibujar({ tipo: "reporte", datos: { ...reporte, ...cambios } })

describe("TarjetaMapa de un reporte", () => {
  it("muestra foto, título, barrio, descripción, etiquetas, autor y fecha, y enlaza al reporte", () => {
    const html = deReporte()
    expect(html).toContain('src="https://reporty.test/foto.jpg"')
    expect(html).toContain('href="/reportes/7"')
    for (const texto of ["Bache en Uruguay", "Barrio Villa Sarita", "Pozo profundo", "Pendiente", "Alta", "vecina", "15/11/2026", "Ver reporte"]) {
      expect(html).toContain(texto)
    }
    expect(html).not.toContain("-27.3, -55.9")
    expect(html).not.toContain("ODbL")
    expect(html).toContain('aria-label="Cerrar reporte"')
  })

  it("no repite en una etiqueta el tipo de problema que ya dice el título", () => {
    for (const category of ["Bache", "Alumbrado", "Otros"]) {
      const html = deReporte({ title: "Pozo profundo", category })
      expect(html).not.toContain(`>${category}<`)
      expect(html).toContain("Pendiente")
      expect(html).toContain("Alta")
    }
  })

  it("sin foto empieza en el título y sin barrio muestra la ubicación", () => {
    const html = deReporte({ image: undefined, barrio: null })
    expect(html).not.toContain("<img")
    expect(html).toContain("-27.3, -55.9")
  })

  it("descarta imágenes que no son http(s)", () => {
    expect(deReporte({ image: "javascript:alert(1)" })).not.toContain("<img")
  })

  it("los vecinos opinan solo en reportes abiertos, y la reparación solo en Pendiente", () => {
    expect(deReporte()).toContain('data-fila="7-true"')
    expect(deReporte({ estadoId: 4, status: "Tomado por Defensoría" })).toContain('data-fila="7-false"')
    for (const estadoId of [2, 3]) expect(deReporte({ estadoId })).not.toContain("data-fila")
  })

  it("distingue la toma de la Defensoría sin repetir el estado ni mostrar el número de reclamo", () => {
    const html = deReporte({ estadoId: 4, status: "Tomado por Defensoría" })
    expect(html).toContain("Tomado por la Defensoría del Pueblo")
    expect(html).not.toContain(">Tomado por Defensoría<")
    expect(html).not.toContain("Reclamo")
  })

  it("muestra la cuadrilla", () => {
    expect(deReporte({ estadoOperativo: "en_progreso", cuadrillaNombre: "Cuadrilla Norte" })).toContain("En progreso · Cuadrilla Norte")
  })
})

describe("TarjetaMapa de una mascota", () => {
  it("muestra foto, estado, teléfono y descripción, y enlaza a la mascota sin opiniones de vecinos", () => {
    const html = dibujar({ tipo: "mascota", datos: mascota })
    expect(html).toContain('href="/mascotas/9"')
    expect(html).toContain('src="/api/mascotas/9/foto"')
    for (const texto of ["Gato", "Perdido", "Teléfono: 123", "Blanca", "Ver mascota"]) expect(html).toContain(texto)
    expect(html).toContain('aria-label="Cerrar mascota"')
    expect(html).not.toContain("data-fila")
  })
})
