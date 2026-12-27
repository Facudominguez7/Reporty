import { readFileSync } from "node:fs"
import { createElement, forwardRef, Fragment, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const parametros = vi.hoisted(() => ({ query: "" }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/reportes/9",
  // La ficha lee `returnTo` para el botón «Volver» (main): sin parámetros vuelve a /reportes.
  useSearchParams: () => new URLSearchParams(parametros.query),
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}))
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))
vi.mock("@/components/turnstile-widget", () => ({
  TURNSTILE_CONFIGURADO: true,
  TURNSTILE_NO_DISPONIBLE: false,
  MENSAJE_CAPTCHA_NO_DISPONIBLE: "La verificación de seguridad no está disponible en este momento.",
  TurnstileWidget: ({ action }: { action?: string }) => createElement("div", { "data-turnstile": action }),
}))
// Vaul sólo pinta su contenido en el navegador; el doble respeta `open`.
vi.mock("vaul", () => {
  const contenedor = (etiqueta: string) =>
    forwardRef<HTMLDivElement, { children?: ReactNode }>(function Mock(props, ref) {
      return createElement(etiqueta, { ...props, ref }, props.children)
    })
  return {
    Drawer: {
      Root: ({ children, open }: { children?: ReactNode; open?: boolean }) =>
        createElement(Fragment, null, open ? children : null),
      Trigger: ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children),
      Close: ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children),
      Portal: ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children),
      Overlay: contenedor("div"),
      Handle: contenedor("div"),
      Content: contenedor("div"),
      Title: contenedor("h2"),
      Description: contenedor("p"),
    },
  }
})
vi.mock("./sigue-igual-actions", () => ({ registrarSigueIgualAction: vi.fn(), deshacerSigueIgualAction: vi.fn() }))
vi.mock("./actions", () => ({
  actualizarReporteAdminAction: vi.fn(),
  cambiarEstadoAdminAction: vi.fn(),
  confirmarReparacionAction: vi.fn(),
  crearComentarioAction: vi.fn(),
  impugnarReparacionAction: vi.fn(),
  informarReparacionAction: vi.fn(),
  quitarFotoReporteAdminAction: vi.fn(),
  reemplazarFotoReporteAdminAction: vi.fn(),
  eliminarComentarioAdminAction: vi.fn(),
  eliminarComentarioPropioAction: vi.fn(),
  eliminarReporteAdminAction: vi.fn(),
  eliminarReportePropioAction: vi.fn(),
  votarNoExisteAction: vi.fn(),
}))

import type { ReporteDetalle } from "@/database/queries/reportes/[id]/index"
import type { SeccionReparacionVista } from "@/lib/use-cases/reportes/evidencia-reparacion-detalle.server"
import { ReporteDetalleClient, type ReporteDetalleInicial } from "./reporte-detalle-client"

const reporte = {
  id: 9,
  titulo: "Bache en Av. Uruguay y Bolívar",
  descripcion: "El bache ocupa media calzada.",
  lat: -27.36708,
  lon: -55.8961,
  created_at: "2026-11-12T10:00:00",
  usuario_id: "otra-persona",
  estado_id: 1,
  categoria_id: 3,
  prioridad_id: 2,
  categorias: { nombre: "Baches" },
  prioridades: { nombre: "Media" },
  estados: { id: 1, nombre: "Pendiente" },
  fotos_reporte: [{ id: 1, url: "https://ejemplo.test/antes.webp", publicUrl: "https://ejemplo.test/antes.webp" }],
  votos: { noExiste: { count: 0, hasVoted: false }, reparado: { count: 0, hasVoted: false } },
} as unknown as ReporteDetalle

const seccionReparacion: SeccionReparacionVista = {
  umbral: 3,
  puedeInformar: false,
  esAutorDelReporte: false,
  evidencia: {
    evidenciaId: "22222222-2222-4222-8222-222222222222",
    estado: "en_verificacion",
    autor: "Marisa Bogado",
    comentario: "Taparon el bache con asfalto nuevo",
    informadaAt: "2026-11-28T12:42:00Z",
    publicadaAt: "2026-11-28T12:45:00Z",
    foto: { src: "https://ejemplo.test/despues.webp", miniatura: null },
    confirmaciones: 2,
    impugnacionesPendientes: 0,
    porAutorDelReporte: false,
    participacion: { puede: true, motivo: null, yaVerifico: null },
  },
}

const propsBase: ReporteDetalleInicial = {
  reporte,
  puedeContactar: true,
  currentUser: { id: "user-1", is_anonymous: false },
  isAdmin: false,
  estados: [],
  categoriasDisponibles: [],
  prioridadesDisponibles: [],
  comentarios: [],
  historialEstados: [],
  fechaCambioEstado: null,
  gestionOperativa: null,
  puedeVotar: true,
  evidenciaReparacion: seccionReparacion,
}

/** Renderiza el detalle completo con los datos que la página ya cargó en el servidor. */
function renderizar(extra: Partial<ReporteDetalleInicial> = {}) {
  return renderToStaticMarkup(createElement(ReporteDetalleClient, { ...propsBase, ...extra }))
}

beforeEach(() => vi.clearAllMocks())

describe("acciones y hojas del detalle", () => {
  it("resume la ubicación real del reporte arriba del contenido, con miniatura y entrada directa", () => {
    const html = renderizar()

    expect(html).toContain("Ubicación")
    expect(html).toContain("-27,36708 · -55,89610")
    expect(html).toContain("data-vista-previa-ubicacion")
    expect(html).toContain("Ver en mapa")
    expect(html).toContain("data-acciones-flotantes")
  })

  it("muestra la calle en la franja de ubicación cuando el reporte la tiene guardada", () => {
    const html = renderizar({
      reporte: { ...reporte, direccion: "Bolívar 1450, Posadas" } as unknown as ReporteDetalle,
    })

    expect(html).toContain("Bolívar 1450")
    expect(html).not.toContain("-27,36708 · -55,89610")
  })

  it("ofrece la cámara como una sola acción que abre la reparación y descarta el aviso", () => {
    const html = renderizar()

    expect(html).toContain('data-acciones-flotantes')
    expect(html).toContain('aria-label="¿Ya lo arreglaron?"')
    expect(html).toContain('aria-haspopup="dialog"')
    const fuente = readFileSync(new URL("./reporte-detalle-client.tsx", import.meta.url), "utf8")
    expect(fuente).toMatch(/onAbrir=\{\(disparador\) => \{[\s\S]*?avisoComentar\.descartar\(\);[\s\S]*?abrirHoja\("reparacion", disparador\);/)
    expect(fuente).not.toContain("menuFlotanteAbierto")
  })

  it("deja una sola entrada visible al mapa para quien no administra", () => {
    const html = renderizar()

    // El botón de la franja; la hoja flotante está cerrada en este render.
    expect(html.split("Ver en mapa").length - 1).toBe(1)
    expect(html).toContain('aria-haspopup="dialog"')
  })

  it("reserva la tarjeta de ubicación de la barra lateral para editar coordenadas", () => {
    const html = renderizar()
    const admin = renderizar({ isAdmin: true, currentUser: { id: "admin-1", is_anonymous: false } })

    // La franja superior y su hoja ya cubren la consulta: la tarjeta no se repite al abrir.
    expect(html).not.toContain('id="reporte-ubicacion-map"')
    expect(admin).not.toContain('id="reporte-ubicacion-map"')
    // Administración conserva el editor de coordenadas dentro del modo de edición.
    expect(admin).toContain('Editar reporte')
  })

  it("resume el estado de la evidencia y deja las acciones para la hoja", () => {
    const html = renderizar()

    expect(html).toContain(">Reparación<")
    expect(html).toContain("En verificación · 2 de 3 confirmaciones")
    expect(html).toContain("Ver la evidencia")
    // La comparación ahora vive sobre la foto de la tarjeta; confirmar e impugnar siguen en la hoja.
    expect(html).not.toContain("Confirmar reparación")
  })

  it("no ofrece acciones flotantes cuando no hay ninguna disponible", () => {
    const html = renderizar({
      currentUser: null,
      puedeContactar: false,
      puedeVotar: false,
      reporte: { ...reporte, lat: null, lon: null } as unknown as ReporteDetalle,
      evidenciaReparacion: null,
    })

    expect(html).not.toContain("data-acciones-flotantes")
    expect(html).toContain("Ubicación no disponible")
  })

  it("conserva compartir, el voto «No existe» y los comentarios", () => {
    const html = renderizar()

    expect(html).toContain("Compartir reporte")
    expect(html).toContain("No existe")
    expect(html).toContain("Actualizaciones y Comentarios")
  })

  it("centra compartir cuando la persona ve su propio reporte", () => {
    const html = renderizar({ reporte: { ...reporte, usuario_id: "user-1" } as unknown as ReporteDetalle })

    expect(html).toContain("Compartir reporte")
    expect(html).not.toContain("No existe")
    expect(html).toContain('justify-items-center gap-4 grid-cols-1')
  })

  it("ubica avisar a un organismo debajo de Reportado por", () => {
    const html = renderizar()

    expect(html.indexOf("Reportado por Usuario")).toBeLessThan(html.indexOf("Avisar a un organismo"))
  })

  it("muestra el compositor inline a una cuenta registrada", () => {
    const html = renderizar()

    expect(html).toContain('id="report-contribution"')
    expect(html).not.toContain("data-turnstile")
  })

  it("no muestra compositor inline a invitados ni en reportes cerrados", () => {
    const anonimo = renderizar({ currentUser: { id: "guest", is_anonymous: true } })
    const cerrado = renderizar({ reporte: { ...reporte, estado_id: 2 } as unknown as ReporteDetalle })

    expect(anonimo).not.toContain('id="report-contribution"')
    expect(cerrado).not.toContain('id="report-contribution"')
  })

  it("no repite el botón de ubicación en móvil", () => {
    const fuente = readFileSync(new URL("./reporte-detalle-client.tsx", import.meta.url), "utf8")

    expect(fuente).not.toContain("Ver ubicación</button>")
    expect(fuente).toContain("FranjaUbicacion")
    expect(fuente).toContain("ContenidoUbicacion")
  })
})

describe("comparación «Antes / Después» sobre la foto de la tarjeta (S10, S11, S18)", () => {
  it("compara el antes y el después sobre la foto del reporte cuando la evidencia publicó la suya", () => {
    const html = renderizar()

    expect(html).toContain('type="range"')
    expect(html).toContain("https://ejemplo.test/antes.webp")
    expect(html).toContain("https://ejemplo.test/despues.webp")
    expect(html).toContain("Antes · 12 nov")
    expect(html).toContain("Después · 28 nov")
    expect(html).toContain('aria-valuetext="Mostrando el 50 % de la foto original"')
    // Cada foto conserva un nombre accesible con su autor y su fecha.
    expect(html).toContain('alt="Foto original del reporte, publicada por Usuario el 12/11/2026"')
    expect(html).toContain('alt="Foto de la reparación informada por Marisa Bogado el 28/11/2026"')
  })

  it("deja la foto sola y la galería de siempre cuando todavía no hay foto del después", () => {
    const html = renderizar({
      evidenciaReparacion: {
        ...seccionReparacion,
        evidencia: {
          ...(seccionReparacion.evidencia as NonNullable<SeccionReparacionVista["evidencia"]>),
          estado: "informada",
          publicadaAt: null,
          foto: null,
        },
      },
    })

    expect(html).not.toContain('type="range"')
    expect(html).not.toContain("Después")
    expect(html).toContain("https://ejemplo.test/antes.webp")
    expect(html).toContain("Ver imagen 1 del reporte en grande")
  })

  it("no inventa un después cuando la ficha no recibe la sección de reparación", () => {
    const html = renderizar({ evidenciaReparacion: null })

    expect(html).not.toContain('type="range"')
    expect(html).toContain("https://ejemplo.test/antes.webp")
    expect(html).toContain("Ver imagen 1 del reporte en grande")
  })

  it("describe en horas un reporte creado hoy, nunca como «hace 0 días»", () => {
    const ahora = new Date().toISOString()
    const html = renderizar({ reporte: { ...reporte, created_at: ahora } })

    expect(html).not.toContain("hace 0 días")
    expect(html).toMatch(/hace (minutos|\d+ horas?)/)
  })

  it("deja el deslizador solo bajo la foto comparada", () => {
    const html = renderizar()

    // La comparación no encierra el control de rango dentro de un botón ni agrega
    // botones extra: se desliza sobre la foto, como pidió el diseño.
    expect(html).toContain('type="range"')
    expect(html).not.toContain("Ver la foto original en grande")
    expect(html).not.toContain("Ver la foto de la reparación en grande")
  })
})

describe("confirmación rápida «Sigue igual» (#285)", () => {
  const sigueIgual = { vecinos: 4, reparados: 0, opinion: null, disponibleDesde: null, deshacible: true, fotoEnVerificacion: false, participacion: "si" as const }
  const sinEvidencia: SeccionReparacionVista = { ...seccionReparacion, evidencia: null, puedeInformar: true }
  /** Ficha con los parámetros de URL y las propiedades indicadas. */
  const ficha = (query: string, extra: Partial<ReporteDetalleInicial>) => {
    parametros.query = query
    try {
      return renderToStaticMarkup(createElement(ReporteDetalleClient, { ...propsBase, ...extra }))
    } finally {
      parametros.query = ""
    }
  }

  it("reemplaza «¿Ya lo arreglaron?» por la tarjeta cuando no hay evidencia", () => {
    const html = ficha("", { sigueIgual, evidenciaReparacion: sinEvidencia })
    expect(html).toContain("4 vecinos dicen que sigue igual")
    expect(html).not.toContain("Informá la reparación con una foto.")
  })

  it("con evidencia o sin lectura conserva el resumen de reparación", () => {
    const conEvidencia = ficha("", { sigueIgual, evidenciaReparacion: seccionReparacion })
    expect(conEvidencia).toContain("Ver la evidencia")
    expect(conEvidencia).not.toContain("vecinos dicen")
    expect(ficha("", { sigueIgual: null, evidenciaReparacion: sinEvidencia })).toContain("Informá la reparación con una foto.")
  })

  it("los enlaces de acción abren su hoja y los valores desconocidos no abren nada", () => {
    expect(ficha("accion=verificar", { sigueIgual, evidenciaReparacion: sinEvidencia })).toContain("No estoy cerca")
    expect(ficha("accion=reparado", { sigueIgual, evidenciaReparacion: sinEvidencia })).toContain("Agregá una foto de la reparación")
    expect(ficha("accion=borrar", { sigueIgual, evidenciaReparacion: sinEvidencia })).not.toContain("No estoy cerca")
  })

  it("sin permiso para informar, «reparado» abre la verificación; cerrado no abre nada", () => {
    const visitante = { ...sigueIgual, participacion: "ingresar" as const }
    expect(ficha("accion=reparado", { sigueIgual: visitante, evidenciaReparacion: { ...sinEvidencia, puedeInformar: false } })).toContain("No estoy cerca")
    expect(ficha("accion=verificar", { sigueIgual: null, evidenciaReparacion: null })).not.toContain("No estoy cerca")
  })
})
