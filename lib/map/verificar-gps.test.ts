/** Simula las lecturas GPS del aviso, la notificación y las consultas cercanas. */
import { expect, it } from "vitest"
import { crearEstimadorVelocidadVerificar, demoraConsultaVerificar, prepararNotificacionVerificar, reporteVisibleParaVerificar, velocidadDeLectura } from "./verificar-cerca"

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

it("no confunde el jitter con conducción tras obtener una base suficiente, pero suprime la conducción sostenida", () => {
  const inicial = { ...lectura, precision: 30 }
  // Aproximadamente 5 m en un segundo. Sin base, la velocidad sigue siendo desconocida.
  const temblor = { ...inicial, lat: inicial.lat + 0.000045, instante: ahora + 1000 }
  expect(velocidadDeLectura(temblor, inicial)).toBeNull()

  // Dos lecturas en extremos opuestos de la precisión, separadas por casi 60 m.
  const oeste = { ...inicial, lat: inicial.lat - 0.000269 }
  const este = { ...inicial, lat: inicial.lat + 0.000269, instante: ahora + 15_000 }
  const quietaConJitter = { ...este, velocidadMps: velocidadDeLectura(este, oeste) }
  expect(quietaConJitter.velocidadMps).toBeCloseTo(4, 1)
  const candidato = { ...reporte, metros: 15 }
  const visible = reporteVisibleParaVerificar(candidato, este, quietaConJitter)
  expect(visible).toBe(candidato)
  expect(prepararNotificacionVerificar(visible, "granted", undefined, ahora)).not.toBeNull()

  const estimarEnReposo = crearEstimadorVelocidadVerificar()
  const estimarEnMarcha = crearEstimadorVelocidadVerificar()
  for (let segundos = 0; segundos <= 35; segundos++) {
    const instante = ahora + segundos * 1000
    // Dos muestras sucesivas pueden diferir 5 m, y las más alejadas, casi 60 m.
    const reposo = { ...inicial, lat: segundos % 3 === 0 ? oeste.lat : este.lat - 0.000045 * (segundos % 2), instante }
    const rapidezEnReposo = estimarEnReposo(reposo)
    // ~30 km/h hacia el norte, con ~60 m de error en contra del movimiento entre 0 y 15 s.
    const conduciendo = { ...inicial, lat: (segundos === 0 ? este.lat : oeste.lat) + 0.000075 * segundos, instante }
    const rapidezEnMarcha = estimarEnMarcha(conduciendo)
    const avisoEnReposo = reporteVisibleParaVerificar(candidato, reposo, { ...reposo, velocidadMps: rapidezEnReposo })
    const avisoEnMarcha = reporteVisibleParaVerificar(candidato, conduciendo, { ...conduciendo, velocidadMps: rapidezEnMarcha })
    expect(avisoEnReposo).toBe(segundos < 15 ? null : candidato)
    expect(avisoEnMarcha).toBeNull()
    expect(prepararNotificacionVerificar(avisoEnMarcha, "granted", undefined, ahora)).toBeNull()
    if (segundos < 15) expect(rapidezEnMarcha).toBeNull()
    else expect(rapidezEnMarcha).toBeGreaterThan(15 / 3.6)
  }
  estimarEnReposo(null)
  expect(estimarEnReposo({ ...inicial, instante: ahora + 36_000 })).toBeNull()
})

it("S20: estima reposo y conducción cuando pasan más de 30 s entre lecturas", () => {
  const candidato = { ...reporte, metros: 15 }
  for (const rapidez of [0, 30 / 3.6]) {
    const estimar = crearEstimadorVelocidadVerificar()
    expect(estimar(lectura)).toBeNull()
    const segunda = { ...lectura, lat: lectura.lat + rapidez * 45 / 111_195, instante: ahora + 45_000 }
    const velocidadMps = estimar(segunda)
    expect(velocidadMps).not.toBeNull()
    expect(velocidadMps).toBeCloseTo(rapidez)
    const visible = reporteVisibleParaVerificar(candidato, segunda, { ...segunda, velocidadMps })
    expect(visible).toBe(rapidez === 0 ? candidato : null)
    expect(Boolean(prepararNotificacionVerificar(visible, "granted", undefined, segunda.instante))).toBe(rapidez === 0)
  }
})

it.each([false, true])("suprime la conducción reciente sin velocidad GPS (aceleración gradual: %s)", (gradual) => {
  const estimar = crearEstimadorVelocidadVerificar()
  const espera = gradual ? 15 : 10
  const duracion = gradual ? 4 : 5
  let actual = lectura
  let velocidadMps: number | null = null
  for (let segundo = 0; segundo <= espera + duracion; segundo++) {
    const marcha = Math.max(0, segundo - espera)
    const metros = (30 / 3.6) * (gradual ? marcha ** 2 / (2 * duracion) : marcha)
    actual = { ...lectura, precision: 5, lat: lectura.lat + metros / 111_195, instante: ahora + segundo * 1000 }
    velocidadMps = estimar(actual)
  }
  const visible = reporteVisibleParaVerificar({ ...reporte, metros: 15 }, actual, { ...actual, velocidadMps })
  expect(visible).toBeNull()
  expect(prepararNotificacionVerificar(visible, "granted", undefined, actual.instante)).toBeNull()
})

it("suprime aviso y notificación con velocidad GPS alta y los permite al frenar en el mismo lugar", () => {
  const candidato = { ...reporte, metros: 15 }
  for (const velocidadMps of [48 / 3.6, 15.01 / 3.6]) {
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
