/**
 * Aviso de que no se pudo obtener la ubicación en el mapa (#297): chico, descartable y con un botón
 * para reintentar. El mapa funciona igual sin ella.
 */
import { LocateOff, X } from "lucide-react"

import { Button } from "@/components/ui/button"

type AvisoUbicacionFallidaProps = {
  onReintentar: () => void
  onCerrar: () => void
}

/**
 * Muestra qué revisar y deja reintentar.
 *
 * @param onReintentar - Vuelve a pedir la ubicación.
 * @param onCerrar - Descarta el aviso.
 * @returns El aviso.
 */
export function AvisoUbicacionFallida({ onReintentar, onCerrar }: AvisoUbicacionFallidaProps) {
  return (
    <div
      role="status"
      className="mapa-vidrio-superficie pointer-events-auto flex w-[min(92vw,22rem)] items-start gap-2 rounded-2xl border p-3 text-sm shadow-md"
    >
      <LocateOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="flex-1">
        <p>
          <span className="font-semibold">No pudimos obtener tu ubicación.</span> Revisá que esté activada y
          permitida para Reporty en los permisos del sitio o en los ajustes de la app.
        </p>
        <Button type="button" variant="outline" className="mt-2 min-h-11" onClick={onReintentar}>Reintentar</Button>
      </div>
      <Button type="button" variant="ghost" size="icon-sm" className="-m-1 shrink-0" aria-label="Cerrar aviso de ubicación" onClick={onCerrar}>
        <X className="size-4" aria-hidden="true" />
      </Button>
    </div>
  )
}
