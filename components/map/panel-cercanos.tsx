"use client"

/**
 * Panel «cerca tuyo» del mapa (#297): los radios de 300 m, 500 m y 1 km y la lista de reportes y
 * mascotas perdidas ordenada por distancia. Se abre desde la columna de controles.
 */
import Link from "next/link"
import { FileText, Loader2, PawPrint, RotateCw, TriangleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  LIMITE_CERCANOS,
  RADIOS_CERCANOS,
  describirDistancia,
  etiquetaRadio,
  nombreElementoCercano,
  type ElementoCercano,
} from "@/lib/map/cercanos"

/** Estado de la búsqueda de cercanos. */
export type EstadoCercanos = "cargando" | "listo" | "error"

type PanelCercanosProps = {
  estado: EstadoCercanos
  /** Elementos cercanos, ya ordenados por distancia. */
  cercanos: ElementoCercano[]
  /** Radio elegido, en metros. */
  radio: number
  /** La lectura tiene un margen de error mayor que 50 m. */
  aproximada: boolean
  onCambiarRadio: (radio: number) => void
  onReintentar: () => void
}

/**
 * Arma el resumen del panel cerrado.
 *
 * @param cercanos - Elementos cercanos.
 * @returns «2 reportes cerca tuyo» y, si hay, la cantidad de mascotas perdidas. Si se llegó al
 *   máximo que devuelve el servidor, las cantidades llevan «+» porque puede haber más.
 */
function resumen(cercanos: ElementoCercano[]): { reportes: string; mascotas: string | null } {
  const reportes = cercanos.filter((elemento) => elemento.tipo === "reporte").length
  const mascotas = cercanos.length - reportes
  const mas = cercanos.length >= LIMITE_CERCANOS ? "+" : ""
  return {
    reportes: `${reportes}${mas} ${reportes === 1 && !mas ? "reporte" : "reportes"} cerca tuyo`,
    mascotas: mascotas > 0 ? `${mascotas}${mas} ${mascotas === 1 && !mas ? "mascota perdida" : "mascotas perdidas"}` : null,
  }
}

/**
 * Nombre y número del botón que abre el panel.
 *
 * @param estado - Estado de la búsqueda.
 * @param cercanos - Elementos cercanos.
 * @returns El nombre completo y la cantidad total, o `null` si no hay qué contar.
 */
export function resumenCercanos(estado: EstadoCercanos, cercanos: ElementoCercano[]): { etiqueta: string; insignia: string | null } {
  if (estado === "cargando") return { etiqueta: "Buscando cerca tuyo…", insignia: null }
  if (estado === "error") return { etiqueta: "No se pudo buscar cerca tuyo", insignia: null }
  const { reportes, mascotas } = resumen(cercanos)
  return {
    etiqueta: mascotas ? `${reportes}, ${mascotas}` : reportes,
    insignia: cercanos.length > 0 ? `${cercanos.length}${cercanos.length >= LIMITE_CERCANOS ? "+" : ""}` : null,
  }
}

/** Panel con lo que hay cerca de la persona. */
export function PanelCercanos({ estado, cercanos, radio, aproximada, onCambiarRadio, onReintentar }: PanelCercanosProps) {
  const { reportes, mascotas } = resumen(cercanos)

  return (
    <section
      aria-label="Cerca tuyo"
      className="panel-cercanos vidrio-liquido vidrio-lectura absolute z-20 rounded-3xl border p-2 text-sm"
    >
      <div className="px-3 pb-2 pt-1.5">
        {estado === "cargando" ? (
          <span role="status" className="flex items-center gap-2 font-semibold">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Buscando cerca tuyo…
          </span>
        ) : estado === "error" ? (
          <span className="flex items-center gap-2 font-semibold text-destructive">
            <TriangleAlert className="size-4" aria-hidden="true" />
            No se pudo buscar cerca tuyo
          </span>
        ) : (
          <h2 className="text-[0.9375rem] font-semibold">
            {reportes}
            {mascotas && <span className="font-normal text-muted-foreground"> · {mascotas}</span>}
          </h2>
        )}
        {aproximada && <p className="text-xs text-muted-foreground">Ubicación aproximada</p>}
      </div>

      <div className="space-y-2">
        <div role="group" aria-label="Radio de búsqueda" className="flex gap-1 rounded-full bg-foreground/7 p-0.5">
          {RADIOS_CERCANOS.map((opcion) => (
            <Button
              key={opcion}
              type="button"
              size="sm"
              variant={opcion === radio ? "default" : "ghost"}
              className="min-h-11 flex-1"
              aria-pressed={opcion === radio}
              onClick={() => onCambiarRadio(opcion)}
            >{etiquetaRadio(opcion)}</Button>
          ))}
        </div>

        {estado === "error" && (
          <Button type="button" size="sm" variant="outline" className="w-full" onClick={onReintentar}>
            <RotateCw className="size-4" aria-hidden="true" />
            Reintentar</Button>
        )}

        {estado === "listo" && cercanos.length === 0 && (
          <p className="px-2 py-1 text-muted-foreground">
            No hay reportes ni mascotas perdidas a menos de {etiquetaRadio(radio)}.
          </p>
        )}

        {estado === "listo" && cercanos.length > 0 && (
          <ul className="max-h-[min(40dvh,18rem)] space-y-0.5 overflow-y-auto">
            {cercanos.map((elemento) => {
              const Icono = elemento.tipo === "reporte" ? FileText : PawPrint
              const href = elemento.tipo === "reporte" ? `/reportes/${elemento.id}` : `/mascotas/${elemento.id}`
              return (
                <li key={`${elemento.tipo}-${elemento.id}`}>
                  <Link
                    href={href}
                    className="flex min-h-11 items-center gap-2 rounded-xl px-3 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Icono className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{nombreElementoCercano(elemento)}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{describirDistancia(elemento.metros)}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
