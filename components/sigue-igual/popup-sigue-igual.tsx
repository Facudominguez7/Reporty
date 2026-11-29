"use client"

/**
 * Botones «Sigue igual» dentro del popup de Leaflet, cuyo contenido es HTML y no React: el popup
 * deja un hueco y al abrirse se monta ahí una raíz propia, que se desmonta al cerrarlo.
 */
import type { Popup } from "leaflet"
import { createRoot, type Root } from "react-dom/client"

import { FilaSigueIgual } from "./fila-sigue-igual"

/**
 * HTML del hueco que el popup reserva para los botones.
 *
 * @param reporteId - Reporte abierto.
 * @param aceptaReparacion - El reporte acepta una foto de reparación.
 */
export function huecoSigueIgual(reporteId: number, aceptaReparacion: boolean): string {
  return `<div data-sigue-igual="${Number(reporteId)}" data-acepta-reparacion="${aceptaReparacion}" style="min-height:84px;margin-top:10px;max-width:270px;"></div>`
}

/** Monta y desmonta los botones del único popup abierto. */
export function crearPopupsSigueIgual() {
  let raiz: Root | null = null

  /** Desmonta los botones después del render en curso, como pide React. */
  const cerrar = () => {
    const anterior = raiz
    raiz = null
    if (anterior) setTimeout(() => anterior.unmount(), 0)
  }

  /**
   * Monta los botones en el hueco del popup. Leaflet reescribe el contenido en cada `update()`
   * si es texto o función, y borraría los botones: por eso se fija como un nodo.
   */
  const abrir = (popup: Pick<Popup, "getElement" | "setContent">) => {
    cerrar()
    const contenido = popup.getElement()?.querySelector(".leaflet-popup-content")
    const hueco = contenido?.querySelector<HTMLElement>("[data-sigue-igual]")
    if (!contenido || !hueco) return

    let nodo = contenido.querySelector<HTMLElement>(":scope > [data-popup-sigue-igual]")
    if (!nodo) {
      nodo = document.createElement("div")
      nodo.dataset.popupSigueIgual = ""
      nodo.append(...Array.from(contenido.childNodes))
    }
    // Cada apertura usa un hueco nuevo: el anterior puede estar desmontándose todavía.
    const destino = hueco.cloneNode(false) as HTMLElement
    hueco.replaceWith(destino)
    // Si el botón tocado ya se reemplazó cuando el clic llega al mapa, Leaflet no reconoce que
    // vino del popup y lo cierra. El clic no tiene que salir de acá.
    destino.addEventListener("click", (evento) => evento.stopPropagation())
    popup.setContent(nodo)
    raiz = createRoot(destino)
    raiz.render(
      <FilaSigueIgual
        reporteId={Number(destino.dataset.sigueIgual)}
        aceptaReparacion={destino.dataset.aceptaReparacion === "true"}
      />,
    )
  }

  return { abrir, cerrar }
}
