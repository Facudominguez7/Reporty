/** Prueba la orquestación que usa el hook con lecturas, permisos y respuestas simuladas. */
import { describe, expect, it, vi } from "vitest"
import type { EstadoSigueIgual } from "@/lib/reportes/sigue-igual"
import { distanciaEnMetros } from "@/lib/reportes/duplicados"
import * as reglasVerificar from "./verificar-cerca"
import { DESCARTE_AVISO_MS, type LecturaParaVerificar } from "./verificar-cerca"
import {
  comprobarReportes, conservarLote, demoraAutomatica, elegirAviso, mensajeInicioManual, mensajeResultadoManual,
  pedidoVigente, registrarResultadoAutomatico, reportesAComprobar, resolverLote, unirDescartes, type IntentoVerificar,
} from "./orquestacion-verificar"

const ahora = Date.UTC(2026, 11, 8)
const origen: LecturaParaVerificar = { lat: -27.37, lon: -55.9, precision: 10, instante: ahora, velocidadMps: 0 }
const disponible: EstadoSigueIgual = {
  participacion: "si", disponibleDesde: null, vecinos: 0, reparados: 0,
  opinion: null, deshacible: false, fotoEnVerificacion: false,
}

/** Simula una posición al norte del origen en metros. */
function alNorte(metros: number) {
  return { lat: origen.lat + metros / distanciaEnMetros(origen, { ...origen, lat: origen.lat + 1 }), lon: origen.lon }
}

/** Simula una fila de la búsqueda puntual. */
function reporte(id: number, metros: number) {
  return { tipo: "reporte" as const, id, titulo: `Reporte ${id}`, metros, ...alNorte(metros) }
}

const cerca = reporte(1, 10)
const siguiente = reporte(2, 20)
const ultimo = reporte(3, 30)
const lote = resolverLote([ultimo, cerca, siguiente], { 1: disponible, 2: disponible, 3: disponible }).lote

/** Consulta solo la decisión visible, igual que el hook. */
function visible(lectura = origen, memoria = {}, verificados = {}, desde = ahora) {
  return elegirAviso(lote, lectura, {}, memoria, verificados, desde)?.reporte.id
}

describe("orquestación de la verificación cercana", () => {
  it("reconsidera un reporte de 70 m al acercarse 20 m sin volver a consultar ni avisar si se aleja", () => {
    const retenido = resolverLote([reporte(7, 70)], { 7: disponible }).lote
    expect(elegirAviso(retenido, origen, {}, {}, {}, ahora)).toBeNull()
    expect(elegirAviso(retenido, { ...origen, ...alNorte(-20) }, {}, {}, {}, ahora)).toBeNull()
    const aviso = elegirAviso(retenido, { ...origen, ...alNorte(20) }, {}, {}, {}, ahora)
    expect(aviso?.reporte.id).toBe(7)
    expect(aviso?.reporte.metros).toBeCloseTo(50)
    expect(demoraAutomatica({ origen, instante: ahora, reintentar: false }, { ...origen, ...alNorte(20) }, ahora + 15_000)).toBeNull()
  })

  it("muestra el siguiente por distancia al cerrar y luego al responder sin moverse", () => {
    expect(visible()).toBe(1)
    expect(visible(origen, { 1: ahora })).toBe(2)
    expect(visible(origen, { 1: ahora }, { 2: new Date(ahora + 1).toISOString() })).toBe(3)
  })

  it("S19: comparte el intervalo de 15 s y solo el reintento omite el movimiento", () => {
    const intento = { origen, instante: ahora, reintentar: true }
    const demoraCompartida = vi.spyOn(reglasVerificar, "demoraConsultaVerificar")
    try {
      expect(demoraAutomatica(intento, origen, ahora + 14_999)).toBe(1)
      expect(demoraAutomatica(intento, origen, ahora + 15_000)).toBe(0)
      expect(demoraAutomatica({ ...intento, reintentar: false }, origen, ahora + 15_000)).toBeNull()
      expect(demoraAutomatica({ ...intento, reintentar: false }, { ...origen, ...alNorte(41) }, ahora + 1)).toBe(14_999)
      expect(demoraCompartida).toHaveBeenCalledTimes(4)
    } finally {
      demoraCompartida.mockRestore()
    }
  })

  it("S21: aumenta la espera de fallos consecutivos, la limita a cuatro minutos y la reinicia al recuperar", () => {
    for (const [indice, segundos] of [15, 30, 60, 120, 240, 240, 240].entries()) {
      const intentoFallido = { origen, instante: ahora, reintentar: true, fallosConsecutivos: indice + 1 }
      expect(demoraAutomatica(intentoFallido, origen, ahora)).toBe(segundos * 1000)
    }
    let intento: IntentoVerificar = { origen, instante: ahora, reintentar: false, fallosConsecutivos: 0 }
    /** Registra el resultado de la tanda y devuelve la demora desde el inicio. */
    const registrar = (fallo: boolean, faltan = false) => {
      intento = registrarResultadoAutomatico(intento, { fallo, faltan, manual: false })
      return demoraAutomatica(intento, origen, ahora)
    }
    expect([15, 30, 60, 120, 240, 240, 240].map(() => registrar(true))).toEqual(
      [15_000, 30_000, 60_000, 120_000, 240_000, 240_000, 240_000],
    )
    expect(demoraAutomatica(intento, origen, ahora + 240_000)).toBe(0)
    expect(registrar(false, true)).toBe(15_000)
    expect(registrar(false)).toBeNull()
    expect(registrar(true)).toBe(15_000)
  })

  it("acota a los tres más cercanos de todo el radio y saltea solo al que no pudo comprobar", async () => {
    expect(reportesAComprobar([reporte(6, 95), reporte(5, 80), reporte(4, 70), cerca]).map(({ id }) => id)).toEqual([1, 4, 5])
    const leer = vi.fn().mockRejectedValueOnce(new Error("falló el primero")).mockResolvedValue(disponible)
    const candidatos = [ultimo, reporte(4, 45), siguiente, cerca]
    const estados = await comprobarReportes(candidatos, leer)
    expect(leer.mock.calls).toEqual([[1], [2], [3]])
    expect(estados).toEqual({ 1: null, 2: disponible, 3: disponible })
    const parcial = resolverLote(candidatos, estados).lote
    expect(parcial?.candidatos).toEqual(candidatos)
    expect(elegirAviso(parcial, origen, {}, {}, {}, ahora)?.reporte.id).toBe(2)
  })

  it.each([true, false])("ofrece el cuarto sin un mensaje vacío (marcas conocidas: %s)", async (conocidas) => {
    const futuro = new Date(ahora + 1000).toISOString()
    const candidatos = [cerca, siguiente, ultimo, reporte(4, 45)]
    const descartes: Record<number, number> = conocidas ? { 1: ahora, 2: ahora } : {}
    const verificados = conocidas ? { 3: futuro } : {}
    const leer = vi.fn(async (id: number) => id < 4 ? { ...disponible, disponibleDesde: futuro } : disponible)
    const contexto = { descartes, verificados, ahora, anteriores: {} }
    const estados = await comprobarReportes(candidatos, leer, contexto)
    if (!conocidas) {
      expect(leer.mock.calls).toEqual([[1], [2], [3]])
      const faltan = reportesAComprobar(candidatos, { ...contexto, anteriores: estados }).length > 0
      expect(mensajeResultadoManual(null, estados, faltan)).toBeNull()
      leer.mockClear()
    }
    const comprobados = conocidas ? estados : await comprobarReportes(candidatos, leer, { ...contexto, anteriores: estados })
    const aviso = elegirAviso(resolverLote(candidatos, comprobados).lote, origen, descartes, {}, verificados, ahora)
    expect(leer.mock.calls).toEqual([[4]])
    expect(aviso?.reporte.id).toBe(4)
    expect(mensajeResultadoManual(aviso, comprobados)).toBeNull()
  })

  it("descarta resultados abortados, ocultos o sin permiso", () => {
    expect(pedidoVigente(true, true, true)).toBe(false)
    expect(pedidoVigente(false, true, false)).toBe(false)
    expect(pedidoVigente(false, false, true)).toBe(false)
    expect(pedidoVigente(false, true, true)).toBe(true)
  })

  it("bloquea el lote completo si cualquier estado corresponde a un operador", () => {
    expect(resolverLote([cerca, siguiente], { 1: disponible, 2: { ...disponible, participacion: "no" } }))
      .toEqual({ operador: true, lote: null })
  })

  it("borra el aviso al revocar el permiso y no reaparece al concederlo sin buscar", () => {
    const revocado = conservarLote(lote, "denied")
    expect(elegirAviso(revocado, origen, {}, {}, {}, ahora)).toBeNull()
    expect(conservarLote(revocado, "granted")).toBeNull()
  })

  it("combina los descartes de disco y memoria durante 24 h sin pisar la fecha más nueva", () => {
    expect(unirDescartes({ 1: ahora - 1, 2: ahora }, { 1: ahora, 2: ahora - 1 })).toEqual({ 1: ahora, 2: ahora })
    expect(elegirAviso(lote, origen, { 1: ahora }, { 2: ahora }, {}, ahora)?.reporte.id).toBe(3)
    expect(visible(origen, { 1: ahora }, {}, ahora + DESCARTE_AVISO_MS)).toBe(1)
  })

  it("respeta disponibleDesde de la respuesta de alVerificar, inclusive el límite", () => {
    const fecha = new Date(ahora + 1000).toISOString()
    expect(visible(origen, {}, { 1: fecha })).toBe(2)
    expect(visible(origen, {}, { 1: fecha }, ahora + 1000)).toBe(1)
  })

  it("conserva los mensajes manuales y avisa error de lectura solo si fallaron todas", () => {
    expect(mensajeInicioManual(false, origen)).toEqual({ tipo: "info", texto: "Todavía no tenemos tu ubicación en el mapa." })
    expect(mensajeInicioManual(true, null)).toEqual({ tipo: "info", texto: "Todavía no tenemos tu ubicación en el mapa." })
    expect(mensajeInicioManual(true, { ...origen, precision: 31 })).toEqual({ tipo: "info", texto: "Necesitamos una ubicación más precisa para buscar reportes cerca tuyo." })
    expect(mensajeInicioManual(true, origen)).toBeNull()
    expect(mensajeResultadoManual(null, null)).toEqual({ tipo: "error", texto: "No pudimos buscar reportes cerca tuyo. Probá de nuevo." })
    expect(mensajeResultadoManual(null, { 1: null, 2: null })).toEqual({ tipo: "error", texto: "No pudimos comprobar todos los reportes cercanos. Probá de nuevo." })
    const sinReportes = { tipo: "info", texto: "No hay reportes pendientes para verificar cerca tuyo." }
    expect(mensajeResultadoManual(null, {})).toEqual(sinReportes)
    expect(mensajeResultadoManual(null, { 1: null, 2: disponible })).toEqual(sinReportes)
    expect(mensajeResultadoManual(elegirAviso(lote, origen, {}, {}, {}, ahora), { 1: disponible })).toBeNull()
  })

  it("conserva el bloqueo con velocidad desconocida, al manejar o con precisión insuficiente", () => {
    expect(visible({ ...origen, velocidadMps: null })).toBeUndefined()
    expect(visible({ ...origen, velocidadMps: 30 / 3.6 })).toBeUndefined()
    expect(visible({ ...origen, precision: 31 })).toBeUndefined()
  })
})
