/** Pruebas de selección y descarte de avisos cercanos. */
import { describe, expect, it, vi } from "vitest"

import { DESCARTE_AVISO_MS, guardarDescarteVerificar, guardarNotificacionVerificar, leerDescartesVerificar, leerNotificacionesVerificar, prepararNotificacionVerificar, seleccionarReporteCercano } from "./verificar-cerca"

const ahora = Date.UTC(2026, 11, 8)
const ubicacion = { lat: -27.37, lon: -55.9, precision: 30 }
const reporte = { tipo: "reporte", id: 7, titulo: "Bache", metros: 60 } as const
const elegir = seleccionarReporteCercano

describe("seleccionarReporteCercano", () => {
  it("elige el más cercano dentro de 60 m, no mascotas ni reportes más lejanos", () => {
    const otro = { ...reporte, id: 8, metros: 25 }
    const mascota = { ...reporte, tipo: "mascota", id: 9, metros: 10 } as const
    expect(elegir(ubicacion, [reporte, mascota, otro], { 7: null, 8: null, 9: null }, {}, ahora)).toBe(otro)
    expect(elegir(ubicacion, [reporte], { 7: null }, {}, ahora)).toBe(reporte)
    expect(elegir(ubicacion, [{ ...reporte, metros: 60.01 }, mascota], { 7: null, 9: null }, {}, ahora)).toBeNull()
  })

  it("no avisa sin posición o con precisión insuficiente", () => {
    for (const lectura of [null, { ...ubicacion, precision: 30.01 }]) {
      expect(elegir(lectura, [reporte], { 7: null }, {}, ahora)).toBeNull()
    }
  })

  it("respeta las 24 h del descarte, incluso en el límite", () => {
    expect(elegir(ubicacion, [reporte], { 7: null }, { 7: ahora - DESCARTE_AVISO_MS + 1 }, ahora)).toBeNull()
    expect(elegir(ubicacion, [reporte], { 7: null }, { 7: ahora - DESCARTE_AVISO_MS }, ahora)).toBe(reporte)
    expect(elegir(ubicacion, [reporte], { 7: null }, { 7: ahora - DESCARTE_AVISO_MS - 1 }, ahora)).toBe(reporte)
  })

  it("respeta disponibleDesde y no supone disponibilidad si la lectura falta", () => {
    expect(elegir(ubicacion, [reporte], { 7: new Date(ahora + 1).toISOString() }, {}, ahora)).toBeNull()
    expect(elegir(ubicacion, [reporte], { 7: new Date(ahora).toISOString() }, {}, ahora)).toBe(reporte)
    expect(elegir(ubicacion, [reporte], {}, {}, ahora)).toBeNull()
  })
})

describe("notificación local de verificación", () => {
  it("solo se prepara para un aviso visible con permiso ya concedido", () => {
    for (const permiso of [undefined, "default", "denied"] as const) {
      expect(prepararNotificacionVerificar(reporte, permiso, undefined, ahora)).toBeNull()
    }
    expect(prepararNotificacionVerificar(null, "granted", undefined, ahora)).toBeNull()
  })

  it("incluye el reporte, la distancia, la recomendación y la confirmación rápida", () => {
    expect(prepararNotificacionVerificar(reporte, "granted", undefined, ahora)).toEqual({
      titulo: "Bache · a 60 m",
      opciones: {
        body: "Verificá cuando estés en un lugar seguro y no estés manejando.",
        icon: "/favicon_io/maskable-icon-192x192.png",
        lang: "es-AR",
        tag: "verificar-cerca-7",
        vibrate: [150, 100, 150],
        data: { url: "/reportes/7?returnTo=%2Fmapa&accion=verificar" },
      },
    })
  })

  it("no repite dentro de 24 h y sigue la disponibilidad de verificación", () => {
    expect(prepararNotificacionVerificar(reporte, "granted", ahora - DESCARTE_AVISO_MS + 1, ahora)).toBeNull()
    expect(prepararNotificacionVerificar(reporte, "granted", ahora - DESCARTE_AVISO_MS, ahora)).not.toBeNull()
    const candidato = elegir(ubicacion, [reporte], { 7: new Date(ahora + 1).toISOString() }, {}, ahora)
    expect(prepararNotificacionVerificar(candidato, "granted", ahora - DESCARTE_AVISO_MS, ahora)).toBeNull()
  })
})

describe("descartes del dispositivo", () => {
  it("depura descartes vencidos y persiste solo IDs y fechas", () => {
    const almacen = { getItem: vi.fn().mockReturnValue(JSON.stringify({ 3: ahora - DESCARTE_AVISO_MS, lat: -27 })), setItem: vi.fn() }
    expect(guardarDescarteVerificar(almacen, 7, ahora)).toEqual({ 7: ahora })
    expect(almacen.setItem).toHaveBeenCalledExactlyOnceWith("reporty:verificar-cerca-descartes", JSON.stringify({ 7: ahora }))
  })

  it("purga del almacenamiento los descartes y las notificaciones vencidas al leer o escribir", () => {
    for (const [clave, leer, guardar] of [
      ["reporty:verificar-cerca-descartes", leerDescartesVerificar, guardarDescarteVerificar],
      ["reporty:verificar-cerca-notificaciones", leerNotificacionesVerificar, guardarNotificacionVerificar],
    ] as const) {
      const vigente = ahora - DESCARTE_AVISO_MS + 1
      const datos = new Map<string, string>([[clave, JSON.stringify({ 3: ahora - DESCARTE_AVISO_MS, 4: ahora - DESCARTE_AVISO_MS - 1, 5: vigente })]])
      const almacen = {
        getItem: (clave: string) => datos.get(clave) ?? null,
        setItem: vi.fn((clave: string, valor: string) => { datos.set(clave, valor) }),
      }
      expect(leer(almacen, ahora)).toEqual({ 5: vigente })
      expect(almacen.getItem(clave)).toBe(JSON.stringify({ 5: vigente }))
      leer(almacen, ahora)
      expect(almacen.setItem).toHaveBeenCalledOnce()
      expect(guardar(almacen, 7, ahora + 1)).toEqual({ 7: ahora + 1 })
      expect(almacen.getItem(clave)).toBe(JSON.stringify({ 7: ahora + 1 }))
    }
  })

  it("S18: purga la lectura vieja sin pisar un descarte nuevo de otra pestaña", () => {
    const clave = "reporty:verificar-cerca-descartes"
    let dato = JSON.stringify({ 3: ahora - DESCARTE_AVISO_MS })
    const pestanaB = {
      getItem: () => dato,
      setItem: (_clave: string, valor: string) => { dato = valor },
    }
    const pestanaA = {
      ...pestanaB,
      getItem: vi.fn(pestanaB.getItem).mockImplementationOnce(() => {
        const instantanea = dato
        // El reloj de B todavía no considera vencida la marca anterior.
        guardarDescarteVerificar(pestanaB, 7, ahora - 1)
        return instantanea
      }),
      setItem: vi.fn(pestanaB.setItem),
    }

    expect(leerDescartesVerificar(pestanaA, ahora)).toEqual({ 7: ahora - 1 })
    expect(pestanaB.getItem()).toBe(JSON.stringify({ 7: ahora - 1 }))
    expect(pestanaA.setItem).toHaveBeenCalledExactlyOnceWith(clave, JSON.stringify({ 7: ahora - 1 }))
    expect(pestanaA.getItem).toHaveBeenCalledTimes(2)
  })

  it("tolera almacenamiento ausente, roto o bloqueado", () => {
    expect(leerDescartesVerificar(undefined, ahora)).toEqual({})
    expect(leerDescartesVerificar({ getItem: () => "{" }, ahora)).toEqual({})
    const bloqueado = { getItem: () => { throw new Error("Bloqueado") }, setItem: () => { throw new Error("Bloqueado") } }
    expect(guardarDescarteVerificar(bloqueado, 7, ahora)).toEqual({ 7: ahora })
  })
})
