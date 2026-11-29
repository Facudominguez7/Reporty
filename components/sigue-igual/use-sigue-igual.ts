"use client"

import { useState } from "react"
import { toast } from "sonner"

import { deshacerSigueIgualAction, registrarSigueIgualAction } from "@/app/reportes/[id]/sigue-igual-actions"
import { leerEstadoSigueIgual } from "@/lib/reportes/sigue-igual-cliente"
import type { EstadoSigueIgual } from "@/lib/reportes/sigue-igual"

/** Control de «Sigue igual» de un reporte, para la tarjeta, la fila y la hoja. */
export type ControlSigueIgual = {
  estado: EstadoSigueIgual | null
  /** La persona acaba de verificar en esta vista: se le agradece. */
  recienVerificado: boolean
  guardando: boolean
  verificar: () => Promise<void>
  /** Avisa que está reparado con un toque, sin cuenta ni foto. */
  avisarReparado: () => Promise<void>
  deshacer: () => Promise<void>
}

/**
 * Registra y deshace «Sigue igual» y el aviso «Está reparado». No usa el router de Next, así también funciona dentro del
 * popup del mapa, que se monta fuera del árbol de la página.
 *
 * @param reporteId - Reporte.
 * @param estado - Estado actual, o `null` si todavía no se leyó o no se pudo leer.
 * @param cambiarEstado - Guarda el estado nuevo después de una acción exitosa.
 */
export function useSigueIgual(
  reporteId: number,
  estado: EstadoSigueIgual | null,
  cambiarEstado: (estado: EstadoSigueIgual) => void,
): ControlSigueIgual {
  const [guardando, setGuardando] = useState(false)
  const [recienVerificado, setRecienVerificado] = useState(false)

  /** Ejecuta una acción una sola vez a la vez y muestra el error si falla. */
  const ejecutar = async (accion: typeof deshacerSigueIgualAction, verificado: boolean) => {
    if (guardando) return
    setGuardando(true)
    try {
      const resultado = await accion(reporteId)
      if (!resultado.success) {
        toast.error(resultado.error)
        return
      }
      const { puntos, ...conteo } = resultado.data
      // Verificar no cambia lo que puede hacer la persona; si no se había leído, se lee ahora.
      const previo = estado ?? (await leerEstadoSigueIgual(reporteId))
      cambiarEstado({
        ...conteo,
        participacion: previo?.participacion ?? "ingresar",
        fotoEnVerificacion: previo?.fotoEnVerificacion ?? false,
      })
      setRecienVerificado(verificado)
      if (puntos > 0) toast.success(`¡Gracias por verificarlo! +${puntos} ${puntos === 1 ? "punto" : "puntos"}`)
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
    verificar: () => ejecutar((id) => registrarSigueIgualAction(id, "igual"), true),
    avisarReparado: () => ejecutar((id) => registrarSigueIgualAction(id, "reparado"), true),
    deshacer: () => ejecutar(deshacerSigueIgualAction, false),
  }
}
