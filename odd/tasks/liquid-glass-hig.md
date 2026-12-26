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

## Tasks

- [x] T1 (artboards de la barra inferior) — S2, S3, S5, S6, S7, S8 — delegada — commit: el que agrega este documento
- [ ] T2 (elección de la barra en el canvas) — S1 — usuario
- [ ] T3 (barra inferior de vidrio) — S2, S3, S5, S7, S8 — sin ruta aún — commit: pendiente
- [ ] T4 (correcciones del vidrio existente y design/system) — S4, S5, S6, S7, S8 — sin ruta aún — commit: pendiente

## Log

- L1 (pedido original): «tene en cuenta esto para el liquid glass que quiero incorporar en reporty https://developer.apple.com/design/human-interface-guidelines/»
- L2: el usuario eligió «Barra inferior + correcciones (recomendado)».
- L3: límite técnico informado: es web (también la TWA de Android); se imita con CSS, sin el material nativo de Apple.
- L4: artboards en `design/navegacion-vidrio/`: `01-capsula-completa.html`, `02-capsula-y-crear-aparte.html` (recomendada) y `03-capsula-que-se-achica.html`. Verificados con Playwright (tamaños, solapamientos, foco, `aria-current`, achique) y revisados en captura. Ajuste propio: Términos necesita un fondo liso chico, porque sin él se pisa con los marcadores.
