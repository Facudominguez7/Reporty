# Reporty — Design System

Fuente única de tokens: `app/globals.css` (Tailwind v4, `@theme inline`). Sync regenerado al diseñar `intro-app/`.

## Colores

| Token | Valor (oklch) | Uso |
| --- | --- | --- |
| `--background` | `94.463% 0.00213 14.416` | Blanco cálido de fondo de superficie |
| `--foreground` | `0.19 0.01 95` | Texto principal (carbón cálido) |
| `--card` / `--card-foreground` | `1 0 0` / `0.19 0.01 95` | Superficies de tarjeta |
| `--primary` | `0.57 0.12 157` | Verde marca (≈ `#2e7d5b`, coincide con `themeColor` TWA) |
| `--primary-foreground` | `0.985 0 0` | Texto sobre verde |
| `--secondary` / `--secondary-foreground` | `#000000` / `#ffffff` | Barra de estado superior (negro); el fondo raíz usa `--background` |
| `--muted` / `--muted-foreground` | `96.115% 0.00011 271.152` / `0.45 0.028 157` | Fondos neutros y texto secundario verdoso |
| `--accent` / `--accent-foreground` | `0.93 0.03 157` / `0.3 0.05 157` | Verde muy claro |
| `--destructive` (+ `-foreground`) | `0.57 0.18 25` / `0.985 0 0` | Peligro |
| `--border` / `--input` | `78.892% 0.00009 271.152` / `96.416% 0.00011 271.152` | Bordes y campos |
| `--ring` | `0.62 0.08 230` | Foco |
| `--surface-subtle` | `94.007% 0.00011 271.152` | Sutil sobre tarjeta |
| `--semantic-info` | `0.56 0.11 240` | Informativo / ranking-points / heat-low |
| `--semantic-success` | `0.57 0.12 157` | Igual al primario |
| `--semantic-warning` | `0.72 0.13 85` | Advertencia / heat-medium |
| `--semantic-danger` | `0.57 0.18 25` | Igual al destructive / heat-high / priority-high |
| `--semantic-admin` | `0.5 0.1 285` | Violeta admin / category-accent |
| `--pet-type` | `0.48 0.17 330` | Fucsia tipo mascota |
| `--ranking-first/second/third` | `0.76 0.14 84` / `0.66 0.01 250` / `0.61 0.09 50` | Oro / plata / bronce |

Alias semánticos: `--priority-high|medium|low`, `--map-heat-high|medium|low|neutral`, `--map-marker-stroke|foreground`.

## Tipografía

- `--font-sans: var(--font-geist-sans)` — **Geist Sans** (fuente del sistema del proyecto; en artboards usar pila system-ui).
- `font-feature-settings: "cv02","cv03","cv04","cv11"` en `body`.
- Escalas usadas: `.page-meta-label` (xs semibold uppercase tracking 0.14em), `.section-title` (2xl–4xl semibold tracking-tight), `.section-eyebrow` (0.7rem semibold uppercase tracking 0.18em).

## Espaciado y radios

- `--radius: 0.75rem` — único radio base; `radius-sm|md|lg|xl` todos apuntan a `0.75rem`.
- `--radius-pill: 999px` para píldoras (eyebrow, section-heading).
- Radios especiales de composición: `.page-container` y welcome usan `rounded-[2.25rem]`.
- Navegación inferior flotante reserva `--bottom-nav-space: calc(4rem + max(0.75rem, env(safe-area-inset-bottom)))`.

## Sombras

- `--elevation-soft: 0 10px 30px color-mix(foreground 12%)`.
- `--card-shadow: 7px 7px 12px color-mix(foreground 20%)` — sombra offset característica (`.card-shadow`).

## Componentes y reglas

- `.page-container`: tarjeta madre redondeada `2.25rem`, borde `white/70`, `bg-card/88`, `sm:px-6 md:w-[80%]`, sombra profunda difusa; en móvil sin backdrop-filter.
- Fondo global: imagen de mapa (`/mapas/mapaMobile.webp` móvil, `mapaDesktop.webp` ≥768px) tras un velo blanco 30–55% (`body::after` en móvil con `.app-header`).
- `.section-heading-icon`: círculo `size-9` verde con icono blanco.
- Tonos por tarjeta: `.tone-info|success|warning|danger-card` = fondo `color-mix` 10% + borde 25%.
- `.incident-list`: grilla 1 col móvil → 2 xl:3, gap 3–4.
- Mapa: controles Leaflet con fondo `--card`, borde `--border`, radio `--radius`, zoom 2.5rem.

## Liquid Glass (`.vidrio-liquido`)

Superficie flotante inspirada en iOS 26, definida una sola vez en `app/globals.css`. Se usa en la **barra inferior** (cápsula de cuatro destinos; Crear es un botón verde sólido redondo de 64 px, aparte), en los **controles flotantes del mapa** (selector Incidentes/Mascotas, columna de controles —filtros, «cerca tuyo», menú y, en escritorio, zoom—) y en los **botones de vidrio del encabezado** (`variant: "liquid-glass"` de `Button`: Contactos y Cómo usar, 44×44 px mínimo en teléfono) y en el **botón flotante de la cámara del reporte** (neutro, porque queda sobre Crear), además de los paneles que se abren (tarjeta de lo elegido, «cerca tuyo» y menú). No va en el mapa ni en los botones verdes. La **leyenda de prioridad** y los **términos** ya no llevan vidrio: la leyenda es material estándar (`--card` 94%, borde `--border`, `--elevation-soft`, sin desenfoque, siempre visible) y los términos son texto con fondo liso chico (`--card` 92%, alto mínimo 24 px).

- Barra inferior: cápsula de vidrio de 4 destinos con pastilla neutra (`--foreground` 10%) que se desliza con `translateX` por índice (300 ms, `cubic-bezier(0.22, 1, 0.36, 1)`), solo con `prefers-reduced-motion: no-preference`; en `/crear` no hay pastilla. Debajo, fuera del mapa, un degradado suave de `--background` (62% como máximo) con `pointer-events: none` y `z-index: 30`: por debajo del encabezado, los diálogos y los avisos.
- Atribución de OpenStreetMap: siempre visible, con fondo liso (`--card` 92%) y sin vidrio. En teléfono va a la izquierda sobre la franja de prioridades y «Tomado por Defensoría»; los términos están en Más opciones. Desde 768 px el crédito va a la derecha a la altura de los términos; desde 1024 px se alinean con la barra, igual que la leyenda y los controles (`--esquina-mapa`).
- Los paneles con texto suman `.vidrio-lectura`: tinte `--card` 80% y `blur(18px)`.
- Solo pinta: fondo, color de borde, sombras y `backdrop-filter`. No cambia tamaño, posición ni ancho de borde; el elemento conserva su `border` y radio.
- Capas: tinte `--card` 56% + reflejo especular radial arriba a la izquierda + luz refractada abajo a la derecha + gradiente de espesor; borde de luz 62%; sombras internas (filo superior, filo inferior, contorno 0.5px, espesor abajo) y dos externas suaves.
- Filtro: `blur(10px) saturate(175%) brightness(1.06)`. Sin filtros SVG ni animaciones.
- Variables: `--vidrio-luz` (`--card` 30% + blanco), `--vidrio-tinte`, `--vidrio-sombra` (`--foreground` 18%). Al derivar de los tokens, el vidrio sigue al tema claro u oscuro.
- Hover en `a`/`button`: el tinte sube a 82%.
- Respuesta al toque: `:active` da un cambio leve de luz (`brightness(0.96)`) y, solo con `prefers-reduced-motion: no-preference`, escala a 0.95; con movimiento reducido no hay desplazamiento.
- Accesibilidad: sin soporte de `backdrop-filter`, con `prefers-reduced-transparency: reduce` o `prefers-contrast: more` cae a `--card` opaco con `--elevation-soft`; en `forced-colors` el borde es `CanvasText`.
- Foco: los botones y enlaces de vidrio, y Crear, usan un contorno de 2px en `--ring`, porque sus sombras tapan el anillo de Tailwind.
- `!important` es intencional: gana a las reglas de Leaflet y a las utilidades de las variantes de `Button`.
- El vidrio convencional anterior (`.mapa-vidrio-superficie`, blur 8px) queda para los avisos.

## Animación (prefers-reduced-motion: no-preference)

| Keyframes | Valores |
| --- | --- |
| `reporty-reveal-up` | `opacity 0→1`, `translateY(1rem)→0`, 520–600 ms `cubic-bezier(0.22,1,0.36,1)` |
| `reporty-home-enter` | `translateY(1.25rem) scale(0.985)→0/1`, 700 ms, mismo easing (welcome) |
| Stagger de entrada | delays en cascada 70–280 ms (hijos de `.page-container` / `.incident-list`) |
| `reporty-skeleton-shimmer` | gradiente 105°, 1.7 s infinito (delays 100/180 ms) |
| `.scroll-reveal` | transición 520 ms al entrar en viewport |
| Splash TWA nativo | fondo `#2e7d5b`, fade `splashScreenFadeOutDuration: 300` ms |
