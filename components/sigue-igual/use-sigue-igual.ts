"use client"

import { useState } from "react"
import { toast } from "sonner"

import { deshacerSigueIgualAction, registrarSigueIgualAction } from "@/app/reportes/[id]/sigue-igual-actions"
import { leerEstadoSigueIgual } from "@/lib/reportes/sigue-igual-cliente"
import { enlaceAccionRapida, enlaceIngresar, type EstadoSigueIgual } from "@/lib/reportes/sigue-igual"

/** Control de «Sigue igual» de un reporte, para la tarjeta, la fila y la hoja. */
export type ControlSigueIgual = {
  estado: EstadoSigueIgual | null
  /** La persona acaba de verificar en esta vista: se le agradece. */
  recienVerificado: boolean
  guardando: boolean
  verificar: () => Promise<void>
  deshacer: () => Promise<void>
}

/**
 * Registra y deshace «Sigue igual». No usa el router de Next, así también funciona dentro del
 * popup del mapa, que se monta fuera del árbol de la página.
 *
 * @param reporteId - Reporte.
 * @param estado - Estado actual, o `null` si todavía no se leyó o no se pudo leer.
 * @param cambiarEstado - Guarda el estado nuevo después de una acción exitosa.
 * @param returnTo - Listado al que vuelve la ficha si primero hay que ingresar.
 */
export function useSigueIgual(
  reporteId: number,
  estado: EstadoSigueIgual | null,
  cambiarEstado: (estado: EstadoSigueIgual) => void,
  returnTo?: string,
): ControlSigueIgual {
  const [guardando, setGuardando] = useState(false)
  const [recienVerificado, setRecienVerificado] = useState(false)

  /** Ejecuta una acción una sola vez a la vez y muestra el error si falla. */
  const ejecutar = async (accion: typeof registrarSigueIgualAction, verificado: boolean) => {
    if (guardando) return
    setGuardando(true)
    try {
      const resultado = await accion(reporteId)
      if (!resultado.success) {
        toast.error(resultado.error)
        return
      }
      cambiarEstado({ ...resultado.data, participacion: "si" })
      setRecienVerificado(verificado)
    } catch (error) {
      console.error("Error en «Sigue igual»:", error)
      toast.error("No pudimos guardar tu verificación. Probá de nuevo.")
    } finally {
      setGuardando(false)
    }
  }

  return {
    estado,
    recienVerificado,
    guardando,
    verificar: async () => {
      // Si la lectura todavía no llegó o falló, se pide de nuevo para saber si hay que ingresar.
      const actual = estado ?? (await leerEstadoSigueIgual(reporteId))
      if (actual?.participacion === "ingresar") {
        window.location.assign(enlaceIngresar(enlaceAccionRapida(reporteId, "verificar", returnTo)))
        return
      }
      await ejecutar(registrarSigueIgualAction, true)
    },
    deshacer: () => ejecutar(deshacerSigueIgualAction, false),
  }
}
