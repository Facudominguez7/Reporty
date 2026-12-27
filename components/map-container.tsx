/**
 * Contenedor del mapa con componentes adicionales
 * 
 * Este componente envuelve el mapa de Leaflet y agrega:
 * - Leyenda de colores por prioridad en franja sobre la barra del teléfono
 * - Instrucciones de uso del mapa
 *
 * Leaflet necesita `window`, así que este módulo solo debe cargarse con
 * `next/dynamic` y `ssr: false` (ver `mapa-client` y `panel-cuadrillas`).
 * Importa Leaflet de forma estática para que el mapa llegue en un solo chunk
 * en lugar de esperar una segunda carga dinámica encadenada.
 */

"use client"

import type { RefObject } from "react"
import LeafletMap, { type ControlMapa, type UbicacionPersonaMapa } from "@/components/leaflet-map"
import { MousePointer2, Shield } from "lucide-react"

import { getPriorityColor } from "@/components/report-card"
import { TarjetaMapa, type ElegidoMapa, type ReporteMapa } from "@/components/map/tarjeta-mapa"
import type { MascotaMapa } from "@/database/queries/mascotas/mapa"
import type { FocoReporte } from "@/lib/map/foco-reporte"
import type { ZonaMapa } from "@/lib/map/zona"
import type { GrupoMapa } from "@/database/queries/reportes/get-reportes"

/** Listas vacías estables para la capa que no se muestra. */
const SIN_REPORTES: ReporteMapa[] = []
const SIN_MASCOTAS: MascotaMapa[] = []
const SIN_GRUPOS: GrupoMapa[] = []

/**
 * Props del componente MapContainer
 */
interface MapContainerProps {
  reports: ReporteMapa[]
  showLegend?: boolean
  /** Modo selección: se propaga a `LeafletMap` para avisar qué reporte se eligió al hacer click. */
  onSeleccionarReporte?: (reporteId: number) => void
  mascotas?: MascotaMapa[]
  layer?: "reportes" | "mascotas"
  /** Reporte al que el mapa se acerca al abrir (llegada desde su detalle). */
  focoReporte?: FocoReporte | null
  /** Grupos de reportes del servidor para zonas densas (#281). */
  grupos?: GrupoMapa[]
  /** Carga por zona (#281): recibe la zona visible y el zoom al terminar cada movimiento. */
  onCambioZona?: (zona: ZonaMapa, zoom: number) => void
  /** Punto de la persona y radio de búsqueda (#297), en las dos capas. */
  ubicacionPersona?: UbicacionPersonaMapa | null
  /** Crece cada vez que el mapa debe volver a centrarse en la persona (al volver a la app). */
  pedidoCentrar?: number
  /** Reporte o mascota elegidos: se muestran en una tarjeta en lugar del popup de Leaflet. */
  elegido?: ElegidoMapa | null
  /** Con esta prop el mapa usa la tarjeta propia; `null` la cierra. */
  onElegir?: (elegido: ElegidoMapa | null) => void
  /** Deja acercar y alejar el mapa desde afuera. */
  controlRef?: RefObject<ControlMapa | null>
}

/**
 * Renderiza el contenedor del mapa con el componente de Leaflet y las superposiciones de interfaz.
 *
 * @param reports - Array de informes que se mostrarán como marcadores en el mapa
 * @param showLegend - Indica si se debe mostrar la leyenda de colores; por defecto `true`
 * @returns El elemento JSX que contiene el mapa y sus superposiciones (leyenda e instrucciones)
 */
export function MapContainer({ reports, mascotas = SIN_MASCOTAS, layer = "reportes", showLegend = true, onSeleccionarReporte, focoReporte = null, grupos = SIN_GRUPOS, onCambioZona, ubicacionPersona = null, pedidoCentrar = 0, elegido = null, onElegir, controlRef }: MapContainerProps) {
  return (
    <div className="relative w-full h-full">
      {/* Componente principal del mapa de Leaflet */}
      <LeafletMap
        reports={layer === "reportes" ? reports : SIN_REPORTES}
        mascotas={layer === "mascotas" ? mascotas : SIN_MASCOTAS}
        grupos={layer === "reportes" ? grupos : SIN_GRUPOS}
        onSeleccionarReporte={onSeleccionarReporte}
        focoReporte={focoReporte}
        onCambioZona={onCambioZona}
        ubicacionPersona={ubicacionPersona}
        pedidoCentrar={pedidoCentrar}
        elegido={elegido}
        onElegir={onElegir}
        controlRef={controlRef}
      />

      {showLegend && layer === "reportes" && (
        <aside aria-label="Leyenda del mapa" className="leyenda-mapa absolute bottom-[calc(var(--esquina-mapa)+1.75rem)] left-3 z-10 rounded-[1.125rem] border border-border bg-[color-mix(in_oklab,var(--card)_94%,transparent)] px-3 py-2 text-xs font-medium leading-4 shadow-[var(--elevation-soft)] md:left-5 max-md:right-3 max-md:bottom-[calc(var(--esquina-mapa)+0.25rem)] max-md:flex max-md:items-center max-md:justify-evenly max-md:gap-2 max-md:rounded-full max-md:py-1.5 max-[23rem]:flex-col max-[23rem]:gap-1">
          <div className="flex items-center gap-1.5">
            <p className="font-bold max-md:sr-only">Prioridad</p>
            <ul className="flex gap-1.5 max-md:grow max-md:justify-evenly max-[23rem]:w-full">
              {(["Alta", "Media", "Baja"] as const).map((prioridad) => (
                <li key={prioridad} className="flex items-center gap-1">
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: getPriorityColor(prioridad) }} />
                  {prioridad}
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-1.5 flex items-center gap-2 font-semibold max-md:mt-0 max-md:shrink-0 text-[color:color-mix(in_oklab,var(--semantic-admin)_50%,var(--foreground))]">
            <span aria-hidden="true" className="relative size-3.5 shrink-0 rounded-full border-2 border-[var(--semantic-admin)] bg-card">
              <span className="absolute -right-1.5 -bottom-1 flex size-2.5 items-center justify-center rounded-full bg-[var(--semantic-admin)] text-card">
                <Shield className="size-1.75" strokeWidth={3} />
              </span>
            </span>
            Tomado por Defensoría
          </p>
        </aside>
      )}

      {onElegir && elegido && <TarjetaMapa elegido={elegido} onCerrar={() => onElegir(null)} />}

      {/* Instrucciones de uso del mapa, en los mapas sin tarjeta. Ocultas en mobile para no saturar. */}
      {!onElegir && (
        <div className="map-legend-card absolute right-5 top-28 hidden max-w-xs z-10 md:block">
          <p className="text-xs text-muted-foreground flex items-center gap-2">
            <MousePointer2 className="size-4" aria-hidden="true" />
            <span>Haz clic en los marcadores para ver detalles</span>
          </p>
        </div>
      )}
    </div>
  )
}
