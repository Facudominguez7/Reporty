"use client"

/**
 * Tarjeta del reporte o la mascota que se eligió en el mapa. En teléfono queda fija sobre la
 * leyenda; en escritorio acompaña al marcador (`LeafletMap` publica su posición en las variables
 * `--elegido-x` y `--elegido-y`, que usa `.tarjeta-mapa`).
 */
import { useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { ChevronRight, MapPin, Phone, X } from "lucide-react"

import { getCategoryColor, getPriorityColor, getStatusColor } from "@/components/report-card"
import { FilaSigueIgual } from "@/components/sigue-igual/fila-sigue-igual"
import type { MascotaMapa } from "@/database/queries/mascotas/mapa"
import { ETIQUETAS_ESTADO_OPERATIVO, REPORT_STATE_IDS, type EstadoOperativo } from "@/lib/authz/catalog"
import { formatearFechaArgentina } from "@/lib/fechas/fecha-base"
import { getPetStatusAdjective } from "@/lib/mascotas/status-label"
import { aceptaSigueIgual } from "@/lib/reportes/sigue-igual"

/** Datos de un reporte que el mapa dibuja y la tarjeta muestra. */
export type ReporteMapa = {
  id: number
  title: string
  description: string
  category: string
  priority: string
  status: string
  estadoId?: number | null
  location: string
  coordinates: [number, number]
  author: string
  createdAt: string
  image?: string
  estadoOperativo?: EstadoOperativo | null
  cuadrillaNombre?: string | null
  /** Barrio del reporte (#299): reemplaza a las coordenadas. */
  barrio?: string | null
}

/** Lo que la persona eligió en el mapa. */
export type ElegidoMapa = { tipo: "reporte"; datos: ReporteMapa } | { tipo: "mascota"; datos: MascotaMapa }

/**
 * Deja pasar solo imágenes http(s) o rutas del propio sitio.
 *
 * @param valor - Dirección guardada.
 * @returns La misma dirección, o `null` si no es segura.
 */
function imagenSegura(valor: string | null | undefined): string | null {
  if (!valor) return null
  try {
    return ["https:", "http:"].includes(new URL(valor, "https://base.invalid").protocol) ? valor : null
  } catch {
    return null
  }
}

/** Foto de la tarjeta; si no carga, se quita en lugar de dejar un hueco roto. */
function Foto({ src, alt }: { src: string; alt: string }) {
  const [fallo, setFallo] = useState(false)
  if (fallo) return null
  return <img src={src} alt={alt} onError={() => setFallo(true)} className="block h-30 w-full [@media(max-height:43.75rem)]:h-18 rounded-[1.0625rem] object-cover" />
}

/** Etiqueta de color de la tarjeta. */
function Etiqueta({ fondo, texto, children }: { fondo: string; texto: string; children: ReactNode }) {
  return (
    <span className="inline-flex min-h-6.5 items-center rounded-full px-2.5 text-xs font-semibold" style={{ backgroundColor: fondo, color: texto }}>
      {children}
    </span>
  )
}

/** Cuerpo de la tarjeta de un reporte. */
function CuerpoReporte({ datos }: { datos: ReporteMapa }) {
  const imagen = imagenSegura(datos.image)
  const tomado = datos.estadoId === REPORT_STATE_IDS.TOMADO_DEFENSORIA
  return (
    <>
      <Link href={`/reportes/${datos.id}`} className="block rounded-[1.0625rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {imagen && <Foto key={imagen} src={imagen} alt={datos.title} />}
        <span className={`block px-2 pb-2 pt-2.5 ${imagen ? "" : "pr-12"}`}>
          <strong className="block text-[0.9375rem] font-semibold leading-tight">{datos.title}</strong>
          <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            {datos.barrio ? `Barrio ${datos.barrio}` : datos.location}
          </span>
          {datos.description && <span className="mt-1.5 line-clamp-2 text-[0.8125rem] leading-snug">{datos.description}</span>}
          <span className="mt-2 flex flex-wrap gap-1.5">
            {/* La toma de la Defensoría ya es el estado: no se repite en dos etiquetas. */}
            {!tomado && (
              <Etiqueta fondo={getStatusColor(datos.status)} texto={datos.status === "Pendiente" ? "var(--foreground)" : "var(--card)"}>{datos.status}</Etiqueta>
            )}
            <Etiqueta fondo={getCategoryColor()} texto="var(--card)">{datos.category}</Etiqueta>
            <Etiqueta fondo={getPriorityColor(datos.priority)} texto={datos.priority === "Media" ? "var(--foreground)" : "var(--card)"}>{datos.priority}</Etiqueta>
            {datos.estadoOperativo && (
              <Etiqueta fondo="var(--semantic-admin-soft)" texto="var(--semantic-admin)">
                {`${ETIQUETAS_ESTADO_OPERATIVO[datos.estadoOperativo]}${datos.cuadrillaNombre ? ` · ${datos.cuadrillaNombre}` : ""}`}
              </Etiqueta>
            )}
            {tomado && <Etiqueta fondo="var(--semantic-admin)" texto="var(--card)">Tomado por la Defensoría del Pueblo</Etiqueta>}
          </span>
          <PieEnlace accion="Ver reporte">
            <span className="truncate">{datos.author}</span>
            <span className="shrink-0">· {formatearFechaArgentina(datos.createdAt)}</span>
          </PieEnlace>
        </span>
      </Link>
      {aceptaSigueIgual(datos.estadoId) && (
        <div className="mx-2 mb-1">
          <FilaSigueIgual key={datos.id} reporteId={datos.id} aceptaReparacion={datos.estadoId === REPORT_STATE_IDS.PENDIENTE} />
        </div>
      )}
    </>
  )
}

/** Cuerpo de la tarjeta de una mascota. */
function CuerpoMascota({ datos }: { datos: MascotaMapa }) {
  const imagen = imagenSegura(datos.image)
  const perdida = datos.status === "Perdida"
  return (
    <Link href={`/mascotas/${datos.id}`} className="block rounded-[1.0625rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {imagen && <Foto key={imagen} src={imagen} alt={datos.species} />}
      <span className={`block px-2 pb-1.5 pt-2.5 ${imagen ? "" : "pr-12"}`}>
        <strong className="block text-[0.9375rem] font-semibold leading-tight">{datos.species}</strong>
        <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Phone className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          {`Teléfono: ${datos.phone}`}
        </span>
        {datos.description && <span className="mt-1.5 line-clamp-2 text-[0.8125rem] leading-snug">{datos.description}</span>}
        <span className="mt-2 flex">
          <Etiqueta fondo={perdida ? "var(--destructive)" : "var(--primary)"} texto="var(--card)">{getPetStatusAdjective(datos.status)}</Etiqueta>
        </span>
        <PieEnlace accion="Ver mascota">{formatearFechaArgentina(datos.createdAt)}</PieEnlace>
      </span>
    </Link>
  )
}

/** Última línea del enlace: los datos de la publicación y la acción. */
function PieEnlace({ accion, children }: { accion: string; children: ReactNode }) {
  return (
    <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span className="flex min-w-0 gap-1">{children}</span>
      <span className="ml-auto flex shrink-0 items-center gap-0.5 text-sm font-semibold text-[color:color-mix(in_oklab,var(--primary)_80%,var(--foreground))]">
        {accion}
        <ChevronRight className="size-4" aria-hidden="true" />
      </span>
    </span>
  )
}

/**
 * Tarjeta de lo elegido en el mapa.
 *
 * @param elegido - Reporte o mascota.
 * @param onCerrar - Cierra la tarjeta.
 */
export function TarjetaMapa({ elegido, onCerrar }: { elegido: ElegidoMapa; onCerrar: () => void }) {
  const seccionRef = useRef<HTMLElement>(null)
  const nombre = elegido.tipo === "reporte" ? "reporte" : "mascota"
  const id = elegido.datos.id

  // El marcador queda lejos en el orden del teclado: el foco pasa a la tarjeta al abrirla.
  useEffect(() => {
    const seccion = seccionRef.current
    seccion?.scrollTo({ top: 0 })
    seccion?.focus({ preventScroll: true })
  }, [nombre, id])

  return (
    <section
      ref={seccionRef}
      tabIndex={-1}
      data-tarjeta-mapa=""
      aria-label={elegido.tipo === "reporte" ? "Reporte elegido" : "Mascota elegida"}
      className="tarjeta-mapa vidrio-liquido vidrio-lectura absolute z-20 overflow-y-auto rounded-3xl border p-2 text-foreground outline-none"
      onKeyDown={(evento) => {
        if (evento.key === "Escape") onCerrar()
      }}
    >
      {elegido.tipo === "reporte" ? <CuerpoReporte datos={elegido.datos} /> : <CuerpoMascota datos={elegido.datos} />}
      <button
        type="button"
        aria-label={`Cerrar ${nombre}`}
        onClick={onCerrar}
        className="absolute right-3.5 top-3.5 flex size-11 items-center justify-center rounded-full border border-white/70 bg-card/85 shadow-sm hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4.5" aria-hidden="true" />
      </button>
    </section>
  )
}
