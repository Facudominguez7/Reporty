"use client"

/**
 * Botón flotante de la cámara del detalle del reporte (S11).
 *
 * Un solo toque abre la hoja de reparación: ya no hay menú intermedio de una opción.
 * Contactar organismos y comentar permanecen en la ficha; la ubicación abre su hoja
 * desde la franja superior. Acá solo vive el disparador y su aviso; la apertura de la
 * hoja y el foco al cerrarla los controla la ficha.
 *
 * El botón queda por encima de la navegación inferior fija (`--bottom-nav-space`) y
 * por debajo de las hojas (`z-70`), así nunca tapa «+ Crear» ni queda tapado.
 */

import { useRef, type ReactNode } from "react"
import { Camera } from "lucide-react"

import { cn } from "@/lib/utils"

/** Lo que la ficha sabe de la persona y del reporte para decidir si ofrece la cámara. */
export type ContextoBotonReparacion = {
  /** `null` cuando la ficha no tiene sección de reparación que mostrar. */
  reparacion: { hayEvidencia: boolean; puedeInformar: boolean } | null
}

/**
 * Ofrece la cámara de reparación cuando hay evidencia visible o se puede informar una
 * nueva; nunca la ofrece para cargar otra foto mientras hay una evidencia activa.
 */
export function mostrarBotonReparacion(contexto: ContextoBotonReparacion): boolean {
  return Boolean(contexto.reparacion && (contexto.reparacion.hayEvidencia || contexto.reparacion.puedeInformar))
}

/**
 * Cámara flotante que abre la hoja de reparación. El disparador es el propio botón,
 * así la ficha puede devolverle el foco cuando la hoja se cierra. `aviso` es un globo
 * opcional (el aviso de la primera visita) que se pinta sobre el botón.
 */
export function BotonReparacionFlotante({
  visible,
  onAbrir,
  aviso,
}: {
  visible: boolean
  /** Abre la hoja de reparación con el botón como disparador del foco. */
  onAbrir: (disparador: HTMLElement | null) => void
  aviso?: ReactNode
}) {
  const botonRef = useRef<HTMLButtonElement>(null)

  if (!visible) return null

  return (
    <div
      data-acciones-flotantes=""
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bottom-nav-space)+0.5rem)] z-[65] flex flex-col items-end gap-2 px-3 md:px-4"
    >
      {aviso}
      <button
        ref={botonRef}
        type="button"
        aria-haspopup="dialog"
        aria-label="¿Ya lo arreglaron?"
        onClick={() => onAbrir(botonRef.current)}
        className={cn(
          "pointer-events-auto inline-flex size-[3.25rem] shrink-0 items-center justify-center rounded-[var(--radius-pill)]",
          // Neutro a propósito: queda justo encima de Crear, que es la única acción en verde.
          "vidrio-liquido border text-foreground motion-safe:transition-transform",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
      >
        <Camera className="size-[1.375rem]" aria-hidden="true" />
      </button>
    </div>
  )
}
