"use client"

/** Aviso no modal de verificación cercana, sin pedido de ubicación propio. */
import { X } from "lucide-react"

import { accionReparado } from "@/components/sigue-igual/fila-sigue-igual"
import { useSigueIgual } from "@/components/sigue-igual/use-sigue-igual"
import { Button } from "@/components/ui/button"
import { describirDistancia, nombreElementoCercano, type ElementoCercano } from "@/lib/map/cercanos"
import { REPORT_STATE_IDS } from "@/lib/authz/catalog"
import { avisaReparadoSinFoto, enlaceAccionRapida, type EstadoSigueIgual } from "@/lib/reportes/sigue-igual"

/** Muestra un reporte y usa la acción y la ficha habituales de confirmación rápida. */
export function AvisoVerificarCerca({
  reporte, estado, onCerrar, onVerificado,
}: {
  reporte: ElementoCercano
  estado: EstadoSigueIgual
  onCerrar: () => void
  onVerificado: (estado: EstadoSigueIgual) => void
}) {
  const control = useSigueIgual(reporte.id, estado, onVerificado)
  if (estado.participacion === "no") return null
  const aceptaReparacion = reporte.estadoId === REPORT_STATE_IDS.PENDIENTE

  return (
    <section aria-label="Verificación cerca tuyo" className="mapa-vidrio-superficie pointer-events-auto w-[min(92vw,22rem)] rounded-2xl border p-3 text-sm shadow-md">
      <div className="flex items-start gap-2">
        <p className="flex-1"><strong>{nombreElementoCercano(reporte)}</strong> · {describirDistancia(reporte.metros)}</p>
        <Button type="button" variant="ghost" size="icon-sm" className="-m-1 shrink-0" aria-label="Cerrar aviso de verificación" onClick={onCerrar}>
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <p className="my-2 text-xs text-muted-foreground">Verificá cuando estés en un lugar seguro y no estés manejando.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="min-h-11 flex-1" disabled={control.guardando} onClick={() => void control.verificar()}>
          Sigue igual
        </Button>
        {avisaReparadoSinFoto(estado, aceptaReparacion) ? (
          <Button type="button" variant="outline" size="sm" className="min-h-11 flex-1" disabled={control.guardando} onClick={() => void control.avisarReparado()}>
            Está reparado
          </Button>
        ) : aceptaReparacion && (
          <Button asChild variant="outline" size="sm" className="min-h-11 flex-1">
            <a href={enlaceAccionRapida(reporte.id, accionReparado(estado), "/mapa")}>Está reparado</a>
          </Button>
        )}
      </div>
    </section>
  )
}
