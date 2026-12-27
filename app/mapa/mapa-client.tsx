"use client"

/** Mapa público con sus capas, controles y avisos durante la visita. */

import { useCallback, useMemo, useRef, useState, useTransition } from "react"
import { preconnect } from "react-dom"
import dynamic from "next/dynamic"
import Link from "next/link"
import { AlertCircle } from "lucide-react"
import { useSearchParams, useServerInsertedHTML } from "next/navigation"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerContent } from "@/components/ui/drawer"
import { FiltrosReportes } from "@/components/filtros-reportes"
import { FiltrosMascotasMapa } from "@/components/filtros-mascotas-mapa"
import { filtrarMascotasMapa } from "./filtros-mascotas-mapa"
import { MapLoadingSkeleton } from "@/components/loading-skeletons"
import { MascotasOnboardingModal, OnboardingModal } from "@/components/onboarding-modal"
import { IntroEntrada } from "@/components/intro-entrada"
import type { ContenidoZonaMapa, FiltrosMapa } from "@/database/queries/reportes/mapa-por-zona"
import { useContenidoZonaMapa } from "@/components/map/use-contenido-zona"
import { AvisoVerificarCerca } from "@/components/map/aviso-verificar-cerca"
import { AvisoCargaZona } from "@/components/map/aviso-carga-zona"
import { AvisoUbicacionDenegada } from "@/components/map/aviso-ubicacion-denegada"
import { AvisoUbicacionFallida } from "@/components/map/aviso-ubicacion-fallida"
import type { ControlMapa } from "@/components/leaflet-map"
import { ColumnaControles } from "@/components/map/columna-controles"
import { PanelCercanos, resumenCercanos } from "@/components/map/panel-cercanos"
import type { ElegidoMapa } from "@/components/map/tarjeta-mapa"
import { useUbicacionCercana } from "@/components/map/use-ubicacion-cercana"
import { useVerificarCerca } from "@/components/map/use-verificar-cerca"
import type { MascotaMapa } from "@/database/queries/mascotas/mapa"
import { getInitialMapTilePreloadScript, MAP_TILE_ORIGIN } from "@/lib/map/initial-view"
import type { FocoReporte } from "@/lib/map/foco-reporte"
import { guardarCapaPreferida, type CapaPreferida } from "@/lib/preferencias/capa"

const loadMapContainer = () => import("@/components/map-container").then((m) => m.MapContainer)

// next/dynamic with ssr: false only requests the chunk once hydration renders it.
// Starting the download when this module runs in the browser overlaps it with hydration.
if (typeof window !== "undefined") {
  void loadMapContainer()
}

const MapContainer = dynamic(loadMapContainer, {
  ssr: false,
  loading: () => <MapLoadingSkeleton />,
})

// Matches `min-h-[32rem]` on the map wrapper below.
const MAP_MIN_HEIGHT_PX = 512

type MapaClientProps = {
  /** Lo que el servidor cargó para la primera vista: puntos, o grupos si la zona es densa. */
  contenidoInicial: ContenidoZonaMapa
  categorias: { id: number; nombre: string }[]
  estados: { id: number; nombre: string }[]
  prioridades: { id: number; nombre: string }[]
  error: string | null
  petError: string | null
  mascotas: MascotaMapa[]
  /** Capa con la que abre el mapa: la última elegida en la lista o en el mapa. */
  capaInicial?: CapaPreferida
  /** Reporte al que el mapa se acerca al abrir, cuando se llega desde su detalle. */
  focoReporte?: FocoReporte | null
}

const MASCOTAS_ONBOARDING_STORAGE_KEY = "reporty_mascotas_onboarding_completed"

export const MAP_LAYER_OPTIONS = [["reportes", "Incidentes"], ["mascotas", "Mascotas"]] as const

export function shouldShowMascotasOnboarding(layer: "reportes" | "mascotas", completed: boolean) {
  return layer === "mascotas" && !completed
}

export function PetLayerError({ error }: { error: string | null }) {
  if (!error) return null
  return <div role="alert" className="absolute left-1/2 top-20 z-30 w-[min(92vw,32rem)] -translate-x-1/2 rounded-lg border border-destructive/30 bg-card/95 p-3 text-sm text-destructive shadow-lg">No se pudieron cargar las mascotas: {error}</div>
}

/** Lista vacía estable para cuando la zona llega como grupos. */
const SIN_PUNTOS: never[] = []

type MapaPorZonaProps = {
  contenidoInicial: ContenidoZonaMapa
  filtros: FiltrosMapa
  mascotas: MascotaMapa[]
  layer: "reportes" | "mascotas"
  focoReporte: FocoReporte | null
  filtrosActivos: number
}

/**
 * Mapa con carga por zona (#281) y lo que la persona tiene cerca (#297). Esos estados viven acá y
 * no en `MapaClient`: así cada zona o búsqueda que llega redibuja solo el mapa y su columna de
 * controles, no los filtros ni el resto de la página.
 */
function MapaPorZona({ contenidoInicial, filtros, mascotas, layer, focoReporte, filtrosActivos }: MapaPorZonaProps) {
  const { contenido, alCambiarZona, estado, reintentar } = useContenidoZonaMapa(contenidoInicial, filtros)
  const cerca = useUbicacionCercana()
  const { aviso, optIn, verificarAhora, cerrar, alVerificar } = useVerificarCerca(cerca.ubicacionParaVerificar)
  // Memorizada: el mapa solo redibuja el punto y el círculo si cambian la ubicación o el radio.
  const ubicacionPersona = useMemo(
    () => (cerca.ubicacion ? { lat: cerca.ubicacion.lat, lon: cerca.ubicacion.lon, radio: cerca.radio } : null),
    [cerca.ubicacion, cerca.radio],
  )

  // Un solo panel abierto por vez: la tarjeta de lo elegido o «cerca tuyo».
  const [elegido, setElegido] = useState<ElegidoMapa | null>(null)
  const [cercaAbierto, setCercaAbierto] = useState(false)
  const controlRef = useRef<ControlMapa | null>(null)

  // Al cambiar de capa o de filtros, o al agruparse los puntos, lo elegido ya no está en el mapa.
  const vista = JSON.stringify([layer, filtros, layer === "mascotas" ? mascotas.length : contenido.tipo])
  const [vistaElegido, setVistaElegido] = useState(vista)
  if (vistaElegido !== vista) {
    setVistaElegido(vista)
    setElegido(null)
  }

  const elegir = useCallback((nuevo: ElegidoMapa | null) => {
    setElegido(nuevo)
    setCercaAbierto(false)
  }, [])

  return (
    <>
    {/* Columna de avisos bajo las pestañas: se apilan sin taparse entre sí. */}
    <div className="pointer-events-none absolute inset-x-0 top-[4.75rem] z-[1000] flex flex-col items-center gap-2 px-4">
      {cerca.avisoDenegado && <AvisoUbicacionDenegada onCerrar={cerca.cerrarAviso} />}
      {cerca.avisoFallo && <AvisoUbicacionFallida estado={cerca.avisoFallo} enApp={cerca.enApp} onReintentar={cerca.reintentarUbicacion} onCerrar={cerca.cerrarAviso} />}
      {layer === "reportes" && <AvisoCargaZona estado={estado} onReintentar={reintentar} />}
      {aviso && (
        <AvisoVerificarCerca
          key={aviso.reporte.id}
          reporte={aviso.reporte}
          estado={aviso.estado}
          optIn={optIn}
          onCerrar={() => cerrar(aviso.reporte.id)}
          onVerificado={(nuevoEstado) => alVerificar(aviso.reporte.id, nuevoEstado)}
        />
      )}
    </div>
    <MapContainer
      reports={contenido.tipo === "puntos" ? contenido.reportes : SIN_PUNTOS}
      grupos={contenido.tipo === "grupos" ? contenido.grupos : undefined}
      onCambioZona={alCambiarZona}
      mascotas={mascotas}
      layer={layer}
      showLegend
      focoReporte={focoReporte}
      ubicacionPersona={ubicacionPersona}
      pedidoCentrar={cerca.pedidoCentrar}
      elegido={elegido}
      onElegir={elegir}
      controlRef={controlRef}
    />
    {ubicacionPersona && cercaAbierto && (
      <PanelCercanos
        estado={cerca.estado}
        cercanos={cerca.cercanos}
        radio={cerca.radio}
        aproximada={cerca.aproximada}
        onCambiarRadio={cerca.setRadio}
        onReintentar={cerca.reintentar}
      />
    )}
    <ColumnaControles
      layer={layer}
      filtrosActivos={filtrosActivos}
      onVerificarCerca={verificarAhora}
      cerca={ubicacionPersona ? {
        ...resumenCercanos(cerca.estado, cerca.cercanos),
        estado: cerca.estado,
        abierto: cercaAbierto,
        onAlternar: () => {
          setCercaAbierto((abierto) => !abierto)
          setElegido(null)
        },
      } : undefined}
      zoom={{ acercar: () => controlRef.current?.acercar(), alejar: () => controlRef.current?.alejar() }}
      onAbrirMenu={() => elegir(null)}
    />
    </>
  )
}

/**
 * Renderiza el mapa interactivo con sus capas, controles, avisos y enlaces legales.
 *
 * @param props - Contenido inicial por zona, filtros disponibles y capa con la que abre.
 * @returns La pantalla completa del mapa.
 */
export function MapaClient({ contenidoInicial, mascotas, categorias, estados, prioridades, error, petError, capaInicial = "reportes", focoReporte = null }: MapaClientProps) {
  // The map tiles are the largest paint of this page. Rendering this hint during SSR
  // puts it in the document head, so the tile connection opens while the map code downloads.
  preconnect(MAP_TILE_ORIGIN)

  // The tile itself still waits for Leaflet. This script, sent only in the server HTML,
  // computes the first map view for the viewport and preloads its center tile meanwhile.
  const tilePreloadInsertedRef = useRef(false)
  useServerInsertedHTML(() => {
    if (error || tilePreloadInsertedRef.current) return null
    tilePreloadInsertedRef.current = true
    const script = getInitialMapTilePreloadScript(null, MAP_MIN_HEIGHT_PX)
    return <script dangerouslySetInnerHTML={{ __html: script }} />
  })

  const searchParams = useSearchParams()
  const [showFilters, setShowFilters] = useState(false)
  const [layer, setLayer] = useState<"reportes" | "mascotas">(capaInicial)
  const [showPetOnboarding, setShowPetOnboarding] = useState(false)
  const [isPending, startTransition] = useTransition()

  const activeFilters = layer === "mascotas"
    ? [searchParams.get("searchMascota"), searchParams.get("tipoMascota"), searchParams.get("estadoMascota")].filter(Boolean).length
    : [searchParams.get("search"), searchParams.get("categoria"), searchParams.get("estado"), searchParams.get("prioridad")].filter(Boolean).length
  const tipoMascota = searchParams.get("tipoMascota") ?? "all"
  const estadoMascota = searchParams.get("estadoMascota") ?? "all"
  const searchMascota = searchParams.get("searchMascota") ?? ""
  // Memorizada: el mapa solo redibuja las mascotas cuando cambia la lista, no en cada carga de zona.
  const mascotasFiltradas = useMemo(
    () => filtrarMascotasMapa(mascotas, { tipo: tipoMascota, estado: estadoMascota, search: searchMascota }),
    [mascotas, tipoMascota, estadoMascota, searchMascota],
  )

  // Mapa por zona (#281): cada movimiento pide los reportes de la zona visible con estos filtros.
  const filtrosZona: FiltrosMapa = {
    search: searchParams.get("search") ?? undefined,
    categoria: searchParams.get("categoria") ?? undefined,
    estado: searchParams.get("estado") ?? undefined,
    prioridad: searchParams.get("prioridad") ?? undefined,
  }

  const handleLayerChange = (nextLayer: "reportes" | "mascotas") => {
    setLayer(nextLayer)
    guardarCapaPreferida(nextLayer)
    if (shouldShowMascotasOnboarding(nextLayer, Boolean(window.localStorage.getItem(MASCOTAS_ONBOARDING_STORAGE_KEY)))) {
      setShowPetOnboarding(true)
    }
  }

  const handlePetOnboardingComplete = () => {
    window.localStorage.setItem(MASCOTAS_ONBOARDING_STORAGE_KEY, "true")
    setShowPetOnboarding(false)
  }

  const handleFilterApplied = useCallback(() => {
    setShowFilters(false)
  }, [])

  const handleDrawerOpenChange = useCallback((open: boolean) => {
    setShowFilters(open)
  }, [])

  return (
    <Drawer open={showFilters} onOpenChange={handleDrawerOpenChange}>
      <div className="mapa-vidrio relative h-[100dvh] min-h-[32rem] overflow-hidden bg-background">
      <IntroEntrada />
      <OnboardingModal />
      <MascotasOnboardingModal open={showPetOnboarding} onComplete={handlePetOnboardingComplete} />
      <div className="absolute inset-0 z-0">
        {error ? (
          <>
          <ColumnaControles layer={layer} filtrosActivos={activeFilters} />
          <div className="flex h-full items-center justify-center p-5">
            <Alert variant="destructive" className="max-w-lg shadow-xl">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertTitle>Error al cargar el mapa</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          </div>
          </>
        ) : (
          <MapaPorZona
            contenidoInicial={contenidoInicial}
            filtros={filtrosZona}
            mascotas={mascotasFiltradas}
            layer={layer}
            focoReporte={focoReporte}
            filtrosActivos={activeFilters}
          />
        )}
      </div>

      {layer === "mascotas" && !error && <PetLayerError error={petError} />}

      <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 pt-[max(env(safe-area-inset-top),0rem)] sm:top-5">
        <div className="vidrio-liquido pointer-events-auto flex rounded-full border p-0.5" role="group" aria-label="Capa del mapa">
          {MAP_LAYER_OPTIONS.map(([value, label]) => <Button key={value} type="button" className="min-h-11 px-4 font-semibold" variant={layer === value ? "default" : "ghost"} aria-pressed={layer === value} onClick={() => handleLayerChange(value)}>{label}</Button>)}
        </div>
      </div>

        <DrawerContent className="max-h-[85dvh] bg-card md:inset-x-[15%]">
          <div className="flex-1 min-h-0 overflow-y-auto">
            {layer === "mascotas" ? <FiltrosMascotasMapa onApply={() => setShowFilters(false)} /> : <FiltrosReportes
              categorias={categorias}
              estados={estados}
              prioridades={prioridades}
              onFilterApplied={handleFilterApplied}
              externalIsPending={isPending}
              externalStartTransition={startTransition}
              variant="sheet"
              onApply={() => setShowFilters(false)}
            />}
          </div>
        </DrawerContent>

      {isPending && (
        <div className="absolute left-1/2 top-32 z-40 -translate-x-1/2 rounded-full border border-border bg-card/95 px-4 py-2 text-sm font-semibold text-foreground shadow-lg backdrop-blur">
          Aplicando filtros...
        </div>
      )}

      {/* Reporty no tiene footer: los términos quedan siempre visibles en la esquina del mapa. */}
      <p className="absolute bottom-[calc(var(--esquina-mapa)+0.125rem)] left-3 z-10 flex rounded-full border border-border bg-[color-mix(in_oklab,var(--card)_92%,transparent)] px-2 text-[0.7rem] leading-5 sm:left-5">
        <Link href="/terminos" className="inline-flex min-h-6 items-center underline-offset-4 hover:underline">Términos y condiciones</Link>
      </p>
      </div>
    </Drawer>
  )
}
