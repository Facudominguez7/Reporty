"use client"

import { useRef } from "react"
import Link from "next/link"
import { Camera, CircleCheck, Eye, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  agradecimiento, diaYMes, enlaceAccionRapida, enlaceIngresar, textoVecinos, textoYaOpino, type EstadoSigueIgual,
} from "@/lib/reportes/sigue-igual"

import type { ControlSigueIgual } from "./use-sigue-igual"

/**
 * Enlace para subir la foto de la reparación, para quien todavía tiene que ingresar; `null` si no corresponde.
 *
 * @param reporteId - Reporte.
 * @param estado - Estado de la persona.
 * @param aceptaReparacion - El reporte acepta una foto de reparación.
 */
export function enlaceReparadoSinCuenta(
  reporteId: number,
  estado: EstadoSigueIgual | null,
  aceptaReparacion: boolean,
): string | null {
  if (!aceptaReparacion || estado?.participacion !== "ingresar") return null
  return enlaceIngresar(enlaceAccionRapida(reporteId, "reparado"))
}

/** Título y detalle de la tarjeta según lo que ya hizo la persona. */
function textosTarjeta(estado: EstadoSigueIgual, recienVerificado: boolean): [string, string] {
  const hayOpiniones = estado.vecinos + estado.reparados > 0
  if (estado.participacion === "no") return [textoVecinos(estado), "Según quienes pasaron por ahí"]
  if (estado.disponibleDesde && recienVerificado) return [textoVecinos(estado), agradecimiento(estado.opinion)]
  if (estado.disponibleDesde && !estado.deshacible) return [textoYaOpino(estado.opinion), "Para cambiarlo, ingresá con la cuenta que usaste"]
  if (estado.disponibleDesde) {
    return [textoYaOpino(estado.opinion), `Podés volver a verificarlo el ${diaYMes(estado.disponibleDesde)}`]
  }
  if (estado.participacion === "confirmar") {
    return [
      hayOpiniones ? textoVecinos(estado) : "¿Cómo está hoy?",
      "Para informar la reparación con una foto, confirmá tu correo",
    ]
  }
  if (hayOpiniones) return [textoVecinos(estado), "¿Cómo está hoy?"]
  return ["¿Cómo está hoy?", "Todavía nadie lo verificó. ¿Pasaste por ahí?"]
}

/**
 * Tarjeta «Sigue igual / Está reparado» de la ficha. Con cuenta «Está reparado» abre la hoja de
 * la foto y sin cuenta es un aviso de un toque: nunca cierra el reporte.
 *
 * @param hrefReparado - Ingreso para subir la foto, para quien no tiene cuenta.
 * @param avisaReparado - «Está reparado» es un aviso de un toque.
 * @param control - Estado y acciones, compartidos con la hoja de verificación.
 * @param onReparado - Abre la hoja de reparación; `null` si la persona no puede informarla.
 */
export function TarjetaSigueIgual({
  hrefReparado,
  avisaReparado,
  control,
  onReparado,
}: {
  hrefReparado: string | null
  avisaReparado: boolean
  control: ControlSigueIgual
  onReparado: ((disparador: HTMLElement | null) => void) | null
}) {
  const botonReparado = useRef<HTMLButtonElement>(null)
  const { estado } = control
  if (!estado) return null

  const verificado = estado.participacion !== "no" && Boolean(estado.disponibleDesde)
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
      <AccionesSigueIgual avisaReparado={avisaReparado} hrefReparado={hrefReparado} control={control} onReparado={onReparado} botonReparado={botonReparado} />
    </section>
  )
}

/** Botones de la tarjeta: verificar, deshacer y «Está reparado», según la persona. */
function AccionesSigueIgual({
  hrefReparado,
  avisaReparado,
  control,
  onReparado,
  botonReparado,
}: {
  hrefReparado: string | null
  avisaReparado: boolean
  control: ControlSigueIgual
  onReparado: ((disparador: HTMLElement | null) => void) | null
  botonReparado: React.RefObject<HTMLButtonElement | null>
}) {
  const { estado } = control
  if (!estado || estado.participacion === "no") return null

  const verificado = Boolean(estado.disponibleDesde)
  const puedeCambiar = !verificado || estado.deshacible
  return (
    <>
      <div className="flex gap-2 empty:hidden">
        {puedeCambiar && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-0 flex-1 px-2"
            aria-disabled={control.guardando}
            onClick={verificado ? control.deshacer : control.verificar}
          >
            {verificado ? "Deshacer" : <><RefreshCw className="size-4" aria-hidden="true" />Sigue igual</>}
          </Button>
        )}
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
        {!onReparado && puedeCambiar && estado.opinion === "reparado" && (
          <Button type="button" variant="outline" className="min-h-11 min-w-0 flex-1 px-2" aria-disabled={control.guardando} onClick={control.verificar}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Sigue igual
          </Button>
        )}
        {avisaReparado && puedeCambiar && estado.opinion !== "reparado" && (
          <Button type="button" variant={verificado ? "outline" : "default"} className="min-h-11 min-w-0 flex-1 px-2" aria-disabled={control.guardando} onClick={control.avisarReparado}>
            <CircleCheck className="size-4" aria-hidden="true" />
            Está reparado
          </Button>
        )}
      </div>
      <InvitacionFoto href={hrefReparado} estado={estado} />
    </>
  )
}

/** Ofrece subir la foto a quien avisó sin cuenta, o votó con su cuenta y ahora no tiene sesión. */
function InvitacionFoto({ href, estado }: { href: string | null; estado: EstadoSigueIgual }) {
  if (!href || (estado.opinion !== "reparado" && estado.deshacible)) return null
  return (
    <Link href={href} className="flex min-h-11 items-center justify-center gap-1.5 rounded-md text-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:underline">
      <Camera className="size-4 shrink-0" aria-hidden="true" />
      ¿Tenés una foto? Ingresá y ayudá a cerrarlo
    </Link>
  )
}

/**
 * Contenido de la hoja que abre un enlace `?accion=verificar`, por ejemplo una notificación.
 *
 * @param titulo - Título del reporte.
 * @param hrefReparado - Ingreso para subir la foto, para quien no tiene cuenta.
 * @param avisaReparado - «Está reparado» es un aviso de un toque.
 * @param onCerrar - Cierra la hoja y deja la ficha.
 */
export function HojaSigueIgual({
  hrefReparado,
  avisaReparado,
  titulo,
  control,
  onReparado,
  onCerrar,
}: {
  hrefReparado: string | null
  avisaReparado: boolean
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
            ? `${agradecimiento(estado.opinion)}. ${textoVecinos(estado)}`
            : verificado
              ? `${textoYaOpino(estado.opinion)}. Podés volver a verificarlo el ${diaYMes(estado.disponibleDesde as string)}`
              : textoVecinos(estado)}
        </p>
      </div>
      {estado.participacion === "confirmar" && (
        <p className="text-sm text-muted-foreground">Para informar la reparación con una foto, confirmá tu correo.</p>
      )}
      {estado.participacion !== "no" && !verificado && (
        <Button type="button" variant="outline" size="lg" className="min-h-[3.25rem] text-base" aria-disabled={control.guardando} onClick={() => void control.verificar().then(() => resumen.current?.focus())}>
          Sigue igual
        </Button>
      )}
      {!verificado && onReparado && (
        <Button type="button" size="lg" className="min-h-[3.25rem] text-base" onClick={onReparado}>
          Está reparado
        </Button>
      )}
      {!verificado && avisaReparado && (
        <Button type="button" size="lg" className="min-h-[3.25rem] text-base" aria-disabled={control.guardando} onClick={() => void control.avisarReparado().then(() => resumen.current?.focus())}>
          Está reparado
        </Button>
      )}
      <InvitacionFoto href={hrefReparado} estado={estado} />
      <Button type="button" variant="ghost" className="min-h-11" onClick={onCerrar}>
        {verificado ? "Ver el reporte" : "No estoy cerca"}
      </Button>
    </div>
  )
}
