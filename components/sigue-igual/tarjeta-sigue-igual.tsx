"use client"

import { useRef } from "react"
import Link from "next/link"
import { Camera, CircleCheck, Eye, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { diaYMes, enlaceIngresar, textoVecinos, type EstadoSigueIgual } from "@/lib/reportes/sigue-igual"

import type { ControlSigueIgual } from "./use-sigue-igual"

/** Título y detalle de la tarjeta según lo que ya hizo la persona. */
function textosTarjeta(estado: EstadoSigueIgual, recienVerificado: boolean): [string, string] {
  if (estado.disponibleDesde && recienVerificado) return [textoVecinos(estado.vecinos), "Gracias por verificarlo"]
  if (estado.disponibleDesde) {
    return ["Ya dijiste que sigue igual", `Podés volver a verificarlo el ${diaYMes(estado.disponibleDesde)}`]
  }
  if (estado.participacion === "ingresar") {
    return [
      estado.vecinos > 0 ? textoVecinos(estado.vecinos) : "¿Cómo está hoy?",
      "Ingresá con tu cuenta para decir si sigue igual o ya lo arreglaron",
    ]
  }
  if (estado.participacion === "confirmar") return [textoVecinos(estado.vecinos), "Confirmá tu correo para verificar reportes"]
  if (estado.participacion === "no") return [textoVecinos(estado.vecinos), "Según quienes pasaron por ahí"]
  if (estado.vecinos > 0) return [textoVecinos(estado.vecinos), "¿Cómo está hoy?"]
  return ["¿Cómo está hoy?", "Todavía nadie lo verificó. ¿Pasaste por ahí?"]
}

/**
 * Tarjeta «Sigue igual / Está reparado» de la ficha. «Está reparado» solo abre la hoja de la
 * foto: nunca cierra el reporte.
 *
 * @param reporteId - Reporte, para volver a la ficha después de ingresar.
 * @param control - Estado y acciones, compartidos con la hoja de verificación.
 * @param onReparado - Abre la hoja de reparación; `null` si la persona no puede informarla.
 */
export function TarjetaSigueIgual({
  reporteId,
  control,
  onReparado,
}: {
  reporteId: number
  control: ControlSigueIgual
  onReparado: ((disparador: HTMLElement | null) => void) | null
}) {
  const botonReparado = useRef<HTMLButtonElement>(null)
  const { estado } = control
  if (!estado) return null

  const verificado = Boolean(estado.disponibleDesde)
  const [titulo, detalle] = textosTarjeta(estado, control.recienVerificado)

  return (
    <section
      aria-label="Verificación del problema"
      className="flex flex-col justify-center gap-3 rounded-[var(--radius)] border border-border bg-card p-3 shadow-[var(--card-shadow)]"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-[var(--radius)] bg-primary/10 text-primary"
        >
          {verificado ? <CircleCheck className="size-5" /> : <Eye className="size-5" />}
        </span>
        <div className="min-w-0 flex-1" role="status">
          <p className="text-sm font-semibold text-foreground">{titulo}</p>
          <p className="text-xs text-muted-foreground">{detalle}</p>
        </div>
      </div>
      <AccionesSigueIgual reporteId={reporteId} control={control} onReparado={onReparado} botonReparado={botonReparado} />
    </section>
  )
}

/** Botones de la tarjeta: verificar, deshacer o ingresar, según la persona. */
function AccionesSigueIgual({
  reporteId,
  control,
  onReparado,
  botonReparado,
}: {
  reporteId: number
  control: ControlSigueIgual
  onReparado: ((disparador: HTMLElement | null) => void) | null
  botonReparado: React.RefObject<HTMLButtonElement | null>
}) {
  const { estado } = control
  if (!estado || estado.participacion === "no" || estado.participacion === "confirmar") return null
  if (estado.participacion === "ingresar") {
    return (
      <Button asChild className="min-h-11">
        <Link href={enlaceIngresar(`/reportes/${reporteId}?accion=verificar`)}>Ingresar</Link>
      </Button>
    )
  }

  const verificado = Boolean(estado.disponibleDesde)
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        variant="outline"
        className="min-h-11 min-w-0 flex-1 px-2"
        aria-disabled={control.guardando}
        onClick={verificado ? control.deshacer : control.verificar}
      >
        {verificado ? "Deshacer" : <><RefreshCw className="size-4" aria-hidden="true" />Sigue igual</>}
      </Button>
      {onReparado && (
        <Button
          ref={botonReparado}
          type="button"
          variant={verificado ? "outline" : "default"}
          aria-haspopup="dialog"
          className="min-h-11 min-w-0 flex-1 px-2"
          onClick={() => onReparado(botonReparado.current)}
        >
          {!verificado && <Camera className="size-4" aria-hidden="true" />}
          Está reparado
        </Button>
      )}
    </div>
  )
}

/**
 * Contenido de la hoja que abre un enlace `?accion=verificar`, por ejemplo una notificación.
 *
 * @param titulo - Título del reporte.
 * @param onCerrar - Cierra la hoja y deja la ficha.
 */
export function HojaSigueIgual({
  reporteId,
  titulo,
  control,
  onReparado,
  onCerrar,
}: {
  reporteId: number
  titulo: string
  control: ControlSigueIgual
  onReparado: (() => void) | null
  onCerrar: () => void
}) {
  const resumen = useRef<HTMLDivElement>(null)
  const { estado } = control
  if (!estado) return null
  const verificado = Boolean(estado.disponibleDesde)

  return (
    <div className="flex flex-col gap-3">
      <div role="status" tabIndex={-1} ref={resumen} className="rounded-[var(--radius)] bg-muted p-3">
        <p className="text-sm font-semibold text-foreground">{titulo}</p>
        <p className="text-xs text-muted-foreground">
          {verificado && control.recienVerificado
            ? `Gracias por verificarlo. ${textoVecinos(estado.vecinos)}`
            : verificado
              ? `Ya dijiste que sigue igual. Podés volver a verificarlo el ${diaYMes(estado.disponibleDesde as string)}`
              : textoVecinos(estado.vecinos)}
        </p>
      </div>
      {estado.participacion === "confirmar" && (
        <p className="text-sm text-muted-foreground">Confirmá tu correo para verificar reportes.</p>
      )}
      {estado.participacion === "ingresar" && (
        <Button asChild size="lg" className="min-h-[3.25rem] text-base">
          <Link href={enlaceIngresar(`/reportes/${reporteId}?accion=verificar`)}>Ingresar</Link>
        </Button>
      )}
      {estado.participacion === "si" && !verificado && (
        <Button type="button" variant="outline" size="lg" className="min-h-[3.25rem] text-base" aria-disabled={control.guardando} onClick={() => void control.verificar().then(() => resumen.current?.focus())}>
          Sigue igual
        </Button>
      )}
      {estado.participacion === "si" && !verificado && onReparado && (
        <Button type="button" size="lg" className="min-h-[3.25rem] text-base" onClick={onReparado}>
          Está reparado
        </Button>
      )}
      <Button type="button" variant="ghost" className="min-h-11" onClick={onCerrar}>
        {verificado ? "Ver el reporte" : "No estoy cerca"}
      </Button>
    </div>
  )
}
