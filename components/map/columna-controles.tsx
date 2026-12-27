"use client"

/**
 * Controles del mapa en una sola columna de vidrio, al alcance del pulgar: filtros, «cerca tuyo»,
 * menú y, en escritorio, el zoom. En teléfono el zoom es con los dedos.
 */
import { useState } from "react"
import Link from "next/link"
import { CircleCheck, CircleHelp, Ellipsis, FileText, HeartHandshake, Loader2, LocateFixed, Minus, Phone, Plus, SlidersHorizontal, TriangleAlert } from "lucide-react"

import { ContactsDialog } from "@/components/contacts-dialog"
import { HowToUseDialog } from "@/components/how-to-use-dialog"
import type { EstadoCercanos } from "@/components/map/panel-cercanos"
import { DrawerTrigger } from "@/components/ui/drawer"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

type ColumnaControlesProps = {
  layer: "reportes" | "mascotas"
  filtrosActivos: number
  /** «Cerca tuyo»; sin ubicación de la persona no se ofrece. */
  cerca?: {
    abierto: boolean
    /** Nombre completo del botón, por ejemplo «2 reportes cerca tuyo». */
    etiqueta: string
    /** Cantidad que se ve sobre el ícono, o `null`. */
    insignia: string | null
    estado: EstadoCercanos
    onAlternar: () => void
  }
  /** Búsqueda puntual de reportes por verificar, sin pedir otra ubicación. */
  onVerificarCerca?: () => void
  /** Zoom del mapa, que solo se muestra en escritorio. */
  zoom?: { acercar: () => void; alejar: () => void }
  /** Avisa que se abrió el menú, para cerrar los otros paneles. */
  onAbrirMenu?: () => void
}

const CLASE_BOTON =
  "relative flex size-12 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-foreground/8 aria-expanded:bg-foreground/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
const CLASE_OPCION = "min-h-11 gap-3 rounded-xl px-3 text-sm font-medium focus:bg-foreground/8 focus:text-foreground"

/** Número sobre un botón; el nombre del botón ya lo dice, así que no se anuncia dos veces. */
function Insignia({ children }: { children: string }) {
  return (
    <span aria-hidden="true" className="absolute right-0.5 top-1 min-w-4.5 rounded-full bg-[var(--semantic-info)] px-1 text-center text-[0.6875rem] font-bold leading-4.5 text-white">
      {children}
    </span>
  )
}

/** Controles del mapa con acceso a los términos desde el menú en teléfono. */
export function ColumnaControles({ layer, filtrosActivos, cerca, zoom, onAbrirMenu, onVerificarCerca }: ColumnaControlesProps) {
  // Los diálogos viven fuera del menú: si fueran parte de él, se desmontarían al cerrarlo.
  const [dialogo, setDialogo] = useState<"ayuda" | "contactos" | null>(null)
  const etiquetaFiltros = filtrosActivos > 0
    ? `Abrir filtros, ${filtrosActivos} ${filtrosActivos === 1 ? "filtro activo" : "filtros activos"}`
    : "Abrir filtros"
  const IconoCerca = cerca?.estado === "cargando" ? Loader2 : cerca?.estado === "error" ? TriangleAlert : LocateFixed

  return (
    <>
      <div className="vidrio-liquido absolute bottom-[calc(var(--esquina-mapa)+var(--fila-sobre-leyenda,1.75rem))] right-3 z-20 flex flex-col rounded-full border p-0.5 sm:right-5" role="group" aria-label="Controles del mapa">
        <DrawerTrigger asChild>
          <button type="button" className={CLASE_BOTON} aria-label={etiquetaFiltros}>
            <SlidersHorizontal className="size-5" aria-hidden="true" />
            {filtrosActivos > 0 && <Insignia>{String(filtrosActivos)}</Insignia>}
          </button>
        </DrawerTrigger>
        {cerca && (
          <button type="button" className={CLASE_BOTON} aria-label={cerca.etiqueta} aria-expanded={cerca.abierto} onClick={cerca.onAlternar}>
            <IconoCerca className={`size-5 ${cerca.estado === "cargando" ? "animate-spin" : cerca.estado === "error" ? "text-destructive" : ""}`} aria-hidden="true" />
            {cerca.insignia && <Insignia>{cerca.insignia}</Insignia>}
          </button>
        )}
        <DropdownMenu modal={false} onOpenChange={(abierto) => { if (abierto) onAbrirMenu?.() }}>
          <DropdownMenuTrigger asChild>
            <button type="button" className={CLASE_BOTON} aria-label="Más opciones">
              <Ellipsis className="size-5" strokeWidth={2.5} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          {/* El corrimiento hacia arriba deja la leyenda siempre a la vista. */}
          <DropdownMenuContent side="left" align="end" sideOffset={14} alignOffset={44} className="vidrio-liquido vidrio-lectura mb-5 w-64 rounded-3xl p-2">
            <DropdownMenuItem className={CLASE_OPCION} onSelect={() => setDialogo("ayuda")}>
              <CircleHelp className="size-4.5" aria-hidden="true" />
              {layer === "mascotas" ? "Cómo usar el mapa de mascotas" : "Cómo usar Reporty"}
            </DropdownMenuItem>
            <DropdownMenuItem className={CLASE_OPCION} onSelect={() => setDialogo("contactos")}>
              <Phone className="size-4.5" aria-hidden="true" />
              Contactos útiles
            </DropdownMenuItem>
            {onVerificarCerca && (
              <DropdownMenuItem className={CLASE_OPCION} onSelect={onVerificarCerca}>
                <CircleCheck className="size-4.5" aria-hidden="true" />
                Verificar reportes cerca mío
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild className={CLASE_OPCION}>
              <Link href="/donar">
                <HeartHandshake className="size-4.5" aria-hidden="true" />
                Donar a Reporty
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={`${CLASE_OPCION} md:hidden`}>
              <Link href="/terminos">
                <FileText className="size-4.5" aria-hidden="true" />
                Términos y condiciones
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {zoom && (
          <div className="hidden flex-col border-t border-foreground/10 md:flex" role="group" aria-label="Zoom">
            <button type="button" className={CLASE_BOTON} aria-label="Acercar" onClick={zoom.acercar}>
              <Plus className="size-5" aria-hidden="true" />
            </button>
            <button type="button" className={CLASE_BOTON} aria-label="Alejar" onClick={zoom.alejar}>
              <Minus className="size-5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <HowToUseDialog layer={layer} abierto={dialogo === "ayuda"} onCambiarAbierto={(abierto) => setDialogo(abierto ? "ayuda" : null)} />
      <ContactsDialog abierto={dialogo === "contactos"} onCambiarAbierto={(abierto) => setDialogo(abierto ? "contactos" : null)} />
    </>
  )
}
