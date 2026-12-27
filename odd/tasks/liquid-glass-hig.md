# Liquid Glass según las guías de Apple

Llevar el vidrio a la barra inferior y corregir el que ya existe, con las Human Interface Guidelines (HIG) como criterio.
Rama: `feat/liquid-glass-hig`. Diseño: `design/navegacion-vidrio/`. Primero se elige la barra en el canvas; recién después se toca código de la app.

## Specs

- **S1 — Pedido.** «tene en cuenta esto para el liquid glass que quiero incorporar en reporty https://developer.apple.com/design/human-interface-guidelines/». Alcance elegido por el usuario: «Barra inferior + correcciones (recomendado)»: «Primero te muestro opciones de la barra en el canvas; cuando elijas, la implemento junto con las correcciones.»
- **S2 — Barra inferior** (`components/header-client.tsx`). Hoy es negra, opaca y pegada al borde. HIG: «A tab bar floats above content at the bottom of the screen. Its items rest on a Liquid Glass background that allows content beneath to peek through.» Conserva los cinco destinos (Mapa, Reportes, Crear, Comunidad y el último según la cuenta: Ingresar, Mis reportes o Cuenta), con ícono y texto siempre visibles.
- **S3 — Color.** HIG: «Apply color sparingly»; «To emphasize primary actions, apply color to the background rather than to symbols or text»; «Refrain from adding color to the background of multiple controls». En la barra, el verde va solo en el fondo de Crear; el destino activo se marca con una pastilla neutra, no con texto verde.
- **S4 — Un solo material.** La variante `liquid-glass` de `components/ui/button.tsx` tiene blancos fijos y no cae a opaco con `prefers-reduced-transparency` ni `prefers-contrast`. Pasa a usar `.vidrio-liquido`.
- **S5 — Tamaño.** Controles de 44×44 px como mínimo. Hoy Contactos mide 36 px en teléfono.
- **S6 — Vidrio solo en controles y navegación.** HIG: «Don’t use Liquid Glass in the content layer» y «Use Liquid Glass effects sparingly». La leyenda pasa a material estándar y **sigue siempre visible** (decisión previa del usuario); Términos y condiciones sigue visible, sin vidrio.
- **S7 — Respuesta al toque.** El vidrio responde al presionar; con `prefers-reduced-motion` no hay movimiento.
- **S8 — Accesibilidad.** Texto con contraste AA sobre cualquier fondo, foco visible, y superficie opaca con menos transparencia, más contraste o sin `backdrop-filter`.

- **S9 — Barra elegida: artboard 02.** Cápsula de vidrio con cuatro destinos (Mapa, Reportes, Comunidad y el de la cuenta) y Crear aparte, redondo de 64 px, a la derecha. Flota a 0.75rem de los lados y del borde inferior, o a la altura de `safe-area-inset-bottom` si es mayor; en escritorio va centrada con 30rem de ancho máximo. Alto 4rem, etiquetas de 11px semibold siempre visibles, texto e íconos en `--foreground`. La pastilla neutra se desliza al destino activo (300 ms, `cubic-bezier(0.22,1,0.36,1)`); en `/crear` no hay pastilla y Crear lleva `aria-current`. Crear: fondo `color-mix(in oklab, var(--primary) 90%, var(--foreground))` y texto `--primary-foreground`. Fuera del mapa, un degradado suave de `--background` (62% como máximo) debajo de la barra.
- **S10 — Mapa.** Leyenda: `--card` 94%, borde `--border`, `--elevation-soft`, sin desenfoque. Términos y condiciones: texto con fondo liso chico (`--card` 92%), 24 px de alto como mínimo. Nada se superpone con la barra.
- **S11 — Cámara del reporte sin menú.** Pedido: «a ver al despplegar eso de la camara, se despliega otra cosa que los dos clicks haen lo mismo». Un solo toque en la cámara abre la hoja de reparación. Se elimina el menú intermedio de una sola opción. Se conservan: cuándo aparece el botón, el aviso de la primera vez, el foco que vuelve a la cámara al cerrar la hoja y el estilo de vidrio neutro.

## Tasks

- [x] T1 (artboards de la barra inferior) — S2, S3, S5, S6, S7, S8 — delegada — commit: el que agrega este documento
- [x] T2 (elección de la barra en el canvas) — S1 — usuario: artboard 02
- [x] T3 (barra inferior de vidrio) — S2, S3, S5, S7, S8, S9 — delegada — commit: el que cierra este documento
- [x] T4 (correcciones del vidrio existente y design/system) — S4, S5, S6, S7, S8, S10 — delegada — commit: el que cierra este documento
- [x] T5 (cámara que abre la reparación directamente) — S11 — delegada — commit: el que cierra esta línea

## Log

- L1 (pedido original): «tene en cuenta esto para el liquid glass que quiero incorporar en reporty https://developer.apple.com/design/human-interface-guidelines/»
- L2: el usuario eligió «Barra inferior + correcciones (recomendado)».
- L3: límite técnico informado: es web (también la TWA de Android); se imita con CSS, sin el material nativo de Apple.
- L4: artboards en `design/navegacion-vidrio/`: `01-capsula-completa.html`, `02-capsula-y-crear-aparte.html` (recomendada) y `03-capsula-que-se-achica.html`. Verificados con Playwright (tamaños, solapamientos, foco, `aria-current`, achique) y revisados en captura. Ajuste propio: Términos necesita un fondo liso chico, porque sin él se pisa con los marcadores.
- L5: el usuario eligió y pasó a implementación: «Implement the design artboard design/navegacion-vidrio/02-capsula-y-crear-aparte.html [...] Implement it in the project's real stack. Use the artboard as the visual spec: map its parts to the project's existing components and styles, and do not copy the artboard HTML verbatim. Take colors, typography, spacing, radius and shadows from design/system.md». Las otras dos (01 y 03) quedan como alternativas.
- L6: el trabajo sigue en el worktree `.worktrees/liquid-glass-hig`, porque otra sesión cambia de rama en la carpeta principal.
- L7: T3 (barra inferior de vidrio) y T4 (correcciones del vidrio existente y design/system) terminadas en un solo commit, porque comparten `app/globals.css` y `--bottom-nav-space`. Al revisar se corrigió: el degradado tapaba diálogos y avisos (`z-index` 55 → 30); la atribución de OpenStreetMap quedaba cortada detrás de la barra (ahora va encima, sin el prefijo optativo «Leaflet»); «Comunidad» se partía a 320 px.
- L8: evidencia: `pnpm test` 3449 pruebas aprobadas y 1 omitida; `pnpm run lint` sin errores; `npx tsc --noEmit` igual que antes del cambio. En Chrome a 320, 360, 390, 768 y 1440 px: sin superposiciones, desplazamiento horizontal ni errores de consola. Falta probar en teléfonos reales y con sesión iniciada; la suite e2e no se corrió.
- L9: PR #344. Revisión: se corrigió la atribución del mapa, que con CARTO se pisaba con Términos a 320 px (Codex), y la alerta de CodeQL en `components/header-client.test.ts`. Comprobado en Chrome con sesión iniciada, en un reporte abierto y en el mapa a 320, 359, 360, 390, 768 y 1440 px, sin superposiciones.
- L10: el usuario vio las capturas del botón de la cámara, verde y pegado a Crear, y aprobó («si») pasarlo a vidrio neutro (S3). Cambia `components/report-detail/acciones-flotantes.tsx`.
- L11: «en que casos aparec esa camara?» y luego «a ver al despplegar eso de la camara, se despliega otra cosa que los dos clicks haen lo mismo». El menú nació para varias acciones y quedó con una sola; se agrega S11.
- L12: el vidrio y el relieve de Crear tapaban el anillo de foco del teclado; ahora usan un contorno propio.
- L13: PR #344 (barra y correcciones) y PR #346 (cámara neutra y foco visible) fusionadas por el usuario. T5 (cámara que abre la reparación directamente) va en una PR aparte. Evidencia: en Chrome, un toque abre la hoja, Escape la cierra, el foco vuelve a la cámara y el aviso no reaparece. Suite e2e: 32 aprobadas y 3 fallidas, las mismas que fallan en `main` (`community.spec.ts:175`, `reports.spec.ts:78` y `:110`).
