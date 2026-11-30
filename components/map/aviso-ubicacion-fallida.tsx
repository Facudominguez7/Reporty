/**
 * Aviso de que no se pudo obtener la ubicación en el mapa (#297): descartable, con qué revisar y un
 * botón para reintentar. El mapa funciona igual sin ella.
 *
 * En la app Android la web no puede saber qué ajuste falta (la ubicación apagada, el permiso y los
 * enlaces sin habilitar dan el mismo error), así que se muestran los tres.
 */
import { Loader2, LocateOff, X } from "lucide-react"

import { Button } from "@/components/ui/button"

/** `fallo`: primer error; `buscando`: reintento en curso; `insiste`: el reintento también falló. */
export type EstadoAvisoUbicacion = "fallo" | "buscando" | "insiste"

type AvisoUbicacionFallidaProps = {
  estado: EstadoAvisoUbicacion
  enApp: boolean
  onReintentar: () => void
  onCerrar: () => void
}

/** Título del aviso según el estado. */
const TITULOS: Record<EstadoAvisoUbicacion, string> = {
  fallo: "No pudimos obtener tu ubicación.",
  buscando: "Buscando tu ubicación…",
  insiste: "Todavía no pudimos obtener tu ubicación.",
}

/** Los tres ajustes de Android que hacen falta para que la app pueda leer la ubicación. */
function PasosApp() {
  return (
    <ol className="mt-1 list-decimal space-y-1 pl-4">
      <li>Encendé la ubicación del teléfono.</li>
      <li>
        Mantené apretado el ícono de Reporty y entrá a «Información de la app». En Permisos → Ubicación, elegí
        «Permitir mientras se usa la app».
      </li>
      <li>
        Ahí mismo, en «Abrir de forma predeterminada», activá «Abrir enlaces admitidos» y habilitá reporty.com.ar.
      </li>
    </ol>
  )
}

/**
 * Muestra qué revisar y deja reintentar.
 *
 * @param estado - Si falló, si se está buscando o si volvió a fallar.
 * @param enApp - La página corre dentro de la app Android.
 * @param onReintentar - Vuelve a pedir la ubicación.
 * @param onCerrar - Descarta el aviso.
 * @returns El aviso.
 */
export function AvisoUbicacionFallida({ estado, enApp, onReintentar, onCerrar }: AvisoUbicacionFallidaProps) {
  const buscando = estado === "buscando"
  return (
    <div className="mapa-vidrio-superficie pointer-events-auto flex max-h-[60dvh] w-[min(92vw,22rem)] items-start gap-2 overflow-y-auto rounded-2xl border p-3 text-sm shadow-md">
      {buscando
        ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />
        : <LocateOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <div className="flex-1">
        {/* Solo el título se anuncia: los pasos no se releen en cada reintento. */}
        <p role="status" className="font-semibold">{TITULOS[estado]}</p>
        {enApp
          ? <PasosApp />
          : <p>Revisá que esté activada y permitida para Reporty en los permisos del sitio.</p>}
        {estado === "insiste" && enApp && <p className="mt-1">Si ya los revisaste, cerrá Reporty y volvé a abrirla.</p>}
        {/* Sigue montado mientras busca para no perder el foco. */}
        <Button
          type="button"
          variant="outline"
          className="mt-2 min-h-11 aria-disabled:opacity-60"
          aria-disabled={buscando}
          onClick={() => {
            if (!buscando) onReintentar()
          }}
        >Reintentar</Button>
      </div>
      <Button type="button" variant="ghost" size="icon-sm" className="-m-1 shrink-0" aria-label="Cerrar aviso de ubicación" onClick={onCerrar}>
        <X className="size-4" aria-hidden="true" />
      </Button>
    </div>
  )
}
