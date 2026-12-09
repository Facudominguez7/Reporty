/** Simula las lecturas GPS del aviso, la notificación y las consultas cercanas. */
import { expect, it } from "vitest"
import { demoraConsultaVerificar, prepararNotificacionVerificar, reporteVisibleParaVerificar, velocidadDeLectura } from "./verificar-cerca"

const ahora = 10_000
const lectura = { lat: -27.37, lon: -55.9, precision: 20, instante: ahora, velocidadMps: null }
// A esta latitud, 0,000079 grados de longitud son aproximadamente 7,8 m.
const desplazada = { ...lectura, lon: lectura.lon + 0.000079, instante: ahora + 580 }
const reporte = { tipo: "reporte", id: 7, titulo: "Bache", metros: 60 } as const
const quieta = { ...lectura, velocidadMps: 0 }

it("sin velocidad conocida no muestra aviso ni notificación hasta tener una estimación", () => {
  const candidato = { ...reporte, metros: 15 }
  const visible = reporteVisibleParaVerificar(candidato, lectura, lectura)
  expect(visible).toBeNull()
  expect(prepararNotificacionVerificar(visible, "granted", undefined, ahora)).toBeNull()
  expect(reporteVisibleParaVerificar(candidato, lectura, quieta)).toBe(candidato)
})

it("suprime aviso y notificación al andar rápido y los permite al frenar en el mismo lugar", () => {
  const candidato = { ...reporte, metros: 15 }
  const estimada = velocidadDeLectura(desplazada, lectura)
  expect(estimada).toBeCloseTo(48 / 3.6, 0)
  for (const velocidadMps of [estimada, 48 / 3.6, 15.01 / 3.6]) {
    const visible = reporteVisibleParaVerificar(candidato, lectura, { ...desplazada, velocidadMps })
    expect(visible).toBeNull()
    expect(prepararNotificacionVerificar(visible, "granted", undefined, ahora)).toBeNull()
  }
  for (const velocidadMps of [0, 15 / 3.6]) {
    const frenando = { ...desplazada, velocidadMps }
    expect(velocidadDeLectura(frenando, lectura)).toBe(velocidadMps)
    const visible = reporteVisibleParaVerificar(candidato, lectura, frenando)
    expect(visible).toBe(candidato)
    expect(prepararNotificacionVerificar(visible, "granted", undefined, ahora)).not.toBeNull()
  }
  expect(velocidadDeLectura({ ...desplazada, instante: ahora + 1580 }, desplazada)).toBe(0)
})

it("usa la cota desde el punto consultado: 58,9 m más 7,8 m no habilitan el aviso", () => {
  const candidato = { ...reporte, metros: 58.9 }
  expect(reporteVisibleParaVerificar(candidato, lectura, quieta)).toBe(candidato)
  const visible = reporteVisibleParaVerificar(candidato, lectura, { ...desplazada, velocidadMps: 0 })
  expect(visible).toBeNull()
  expect(prepararNotificacionVerificar(visible, "granted", undefined, ahora)).toBeNull()
  expect(reporteVisibleParaVerificar(reporte, lectura, quieta)).toBe(reporte)
})

it("espera tanto 40 m como 15 s y no repite una búsqueda con la persona quieta", () => {
  const anterior = { origen: lectura, instante: ahora }
  const movida = { ...lectura, lat: lectura.lat + 0.00036 }
  const cerca = { ...lectura, lat: lectura.lat + 0.000359 }
  expect(demoraConsultaVerificar(null, lectura, ahora)).toBe(0)
  expect(demoraConsultaVerificar(anterior, cerca, ahora + 15_000)).toBeNull()
  expect(demoraConsultaVerificar(anterior, lectura, ahora + 60_000)).toBeNull()
  expect(demoraConsultaVerificar(anterior, movida, ahora + 14_999)).toBe(1)
  expect(demoraConsultaVerificar(anterior, movida, ahora + 15_000)).toBe(0)
})
