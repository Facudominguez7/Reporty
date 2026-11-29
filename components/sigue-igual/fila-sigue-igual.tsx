"use client"

import { useEffect, useRef, useState } from "react"
import { CircleCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { agradecimiento, avisaReparadoSinFoto, enlaceAccionRapida, textoVecinos, type AccionRapida, type EstadoSigueIgual } from "@/lib/reportes/sigue-igual"
import { leerEstadoSigueIgual } from "@/lib/reportes/sigue-igual-cliente"

import { useSigueIgual, type ControlSigueIgual } from "./use-sigue-igual"

type BotonesSigueIgualProps = {
  control: ControlSigueIgual
  /** Enlace a la foto de reparación; `null` si el reporte no la acepta. */
  hrefReparado: string | null
}

/** Contenido de la fila, sin lecturas: la cantidad de vecinos y los botones. */
export function BotonesFilaSigueIgual({ control, hrefReparado }: BotonesSigueIgualProps) {
  const { estado } = control
  const verificado = Boolean(estado?.disponibleDesde)
  const contenedor = useRef<HTMLDivElement>(null)

  /** Ejecuta la acción y, si el botón usado desapareció, devuelve el foco al que lo reemplaza. */
  const conFoco = async (accion: () => Promise<void>) => {
    await accion()
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) contenedor.current?.querySelector("button")?.focus()
    })
  }

  return (
    <div ref={contenedor} className="flex min-h-[5.25rem] flex-col justify-between gap-2 border-t border-border/70 pt-2.5">
      <p className="!m-0 min-h-4 text-xs leading-4 text-muted-foreground">
        {estado ? textoVecinos(estado) : ""}
      </p>
      {/* Anuncia solo lo que hizo la persona, no la carga de cada tarjeta. */}
      <span role="status" className="sr-only">{control.recienVerificado && estado ? `${agradecimiento(estado.opinion)}. ${textoVecinos(estado)}` : ""}</span>
      {estado?.participacion === "no" ? null : verificado ? (
        <div className="flex min-h-11 items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            {estado?.opinion === "reparado" ? "Avisaste que está reparado" : "Dijiste que sigue igual"}
          </span>
          {estado?.deshacible && (
            <Button type="button" variant="ghost" size="sm" className="min-h-11 shrink-0 px-3" aria-disabled={control.guardando} onClick={() => void conFoco(control.deshacer)}>
              Deshacer
            </Button>
          )}
        </div>
      ) : (
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="min-h-11 min-w-0 flex-1 px-2" aria-disabled={control.guardando} onClick={() => void conFoco(control.verificar)}>
            Sigue igual
          </Button>
          {avisaReparadoSinFoto(estado, hrefReparado !== null) ? (
            <Button type="button" variant="outline" className="min-h-11 min-w-0 flex-1 border-primary px-2 !text-primary" aria-disabled={control.guardando} onClick={() => void conFoco(control.avisarReparado)}>
              Está reparado
            </Button>
          ) : hrefReparado && (
            <Button asChild variant="outline" className="min-h-11 min-w-0 flex-1 border-primary px-2 !text-primary">
              <a href={hrefReparado}>Está reparado</a>
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** Con una foto en verificación la ficha la muestra a todos; ver esa foto no pide cuenta. */
export function accionReparado(estado: EstadoSigueIgual | null): AccionRapida {
  return estado?.fotoEnVerificacion ? "verificar" : "reparado"
}

/**
 * Fila de «Sigue igual» para la tarjeta del listado y el popup del mapa. Lee su estado al
 * montarse y reserva su alto para que nada se mueva cuando llega.
 *
 * @param reporteId - Reporte abierto.
 * @param aceptaReparacion - El reporte acepta una foto de reparación (Pendiente).
 * @param returnTo - Listado al que vuelve la ficha, si corresponde.
 */
export function FilaSigueIgual({
  reporteId,
  aceptaReparacion,
  returnTo,
}: {
  reporteId: number
  aceptaReparacion: boolean
  returnTo?: string
}) {
  const [estado, setEstado] = useState<EstadoSigueIgual | null>(null)
  const control = useSigueIgual(reporteId, estado, setEstado)

  useEffect(() => {
    let vigente = true
    void leerEstadoSigueIgual(reporteId).then((leido) => {
      if (vigente && leido) setEstado(leido)
    })
    return () => {
      vigente = false
    }
  }, [reporteId])

  return (
    <BotonesFilaSigueIgual
      control={control}
      hrefReparado={aceptaReparacion ? enlaceAccionRapida(reporteId, accionReparado(estado), returnTo) : null}
    />
  )
}
