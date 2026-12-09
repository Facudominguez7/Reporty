"use client"

/** Aviso no modal de verificación cercana, sin pedido de ubicación propio. */
import { useState } from "react"
import { Bell, X } from "lucide-react"
import { toast } from "sonner"

import { recordarDescarteInvitacionPush } from "@/components/push/invitacion-push"
import { activarPushEnEsteDispositivo } from "@/lib/push/cliente"
import { almacenLocalVerificar, permisoPendienteParaVerificar, recordarNotificacionVerificar } from "./notificacion-verificar-cerca"
import { accionReparado } from "@/components/sigue-igual/fila-sigue-igual"
import { useSigueIgual } from "@/components/sigue-igual/use-sigue-igual"
import { Button } from "@/components/ui/button"
import { describirDistancia, nombreElementoCercano, type ElementoCercano } from "@/lib/map/cercanos"
import { REPORT_STATE_IDS } from "@/lib/authz/catalog"
import { avisaReparadoSinFoto, enlaceAccionRapida, type EstadoSigueIgual } from "@/lib/reportes/sigue-igual"

/** Registro listo y clave opcional para sumar la suscripción push a los avisos locales. */
export type OptInVerificar = { registro: ServiceWorkerRegistration; clavePublica: string | null }

/** Muestra un reporte y usa la acción y la ficha habituales de confirmación rápida. */
export function AvisoVerificarCerca({
  reporte, estado, onCerrar, onVerificado, optIn,
}: {
  reporte: ElementoCercano
  estado: EstadoSigueIgual
  onCerrar: () => void
  onVerificado: (estado: EstadoSigueIgual) => void
  optIn?: OptInVerificar | null
}) {
  const control = useSigueIgual(reporte.id, estado, onVerificado)
  const [pedido, setPedido] = useState<"disponible" | "pendiente" | "decidido">("disponible")
  if (estado.participacion === "no") return null
  const aceptaReparacion = reporte.estadoId === REPORT_STATE_IDS.PENDIENTE

  /** Pide permiso en el propio clic, sin notificar otra vez este reporte. */
  const activarAvisos = async () => {
    if (!optIn || pedido !== "disponible" || !permisoPendienteParaVerificar()) return
    setPedido("pendiente")
    try {
      let concedido = false
      const suscripcion = await activarPushEnEsteDispositivo(optIn.clavePublica, {
        registro: optIn.registro,
        /** Cuenta el aviso en pantalla como entregado, aun si después falla la suscripción. */
        alConceder: () => {
          concedido = true
          recordarNotificacionVerificar(reporte.id, Date.now(), almacenLocalVerificar())
        },
      })
      if (suscripcion === "activada" || suscripcion === "denegada") {
        recordarDescarteInvitacionPush()
      } else if (concedido) {
        toast.info("Solo quedaron activos los avisos cercanos con Reporty abierto.")
      }
    } finally {
      setPedido(permisoPendienteParaVerificar() ? "disponible" : "decidido")
    }
  }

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
      {optIn && pedido !== "decidido" && permisoPendienteParaVerificar() && (
        <Button type="button" variant="ghost" size="sm" className="mt-1" disabled={pedido === "pendiente"} onClick={activarAvisos}>
          <Bell className="size-4" aria-hidden="true" />
          Avisarme cuando pase cerca de otro
        </Button>
      )}
    </section>
  )
}
