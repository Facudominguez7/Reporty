# Verificar reportes cerca mío (#286)

Objective: while `/mapa` is open and visible, a person who opts in gets a non-intrusive prompt when they pass next to a pending report, with «Sigue igual» / «Está reparado» from the existing quick confirmation (#285). Branch: `feat/verificar-cerca-mio`. Test runner: vitest (`pnpm test`), plus `pnpm run lint` and `npx tsc --noEmit`.

## Specs

- **S1** Issue #286 scope (verbatim): "MVP web/PWA/TWA: solicitar permiso de ubicación en contexto de la función voluntaria «Ayudar a verificar cerca mío»; usar geolocalización solo con app visible." Decision (user): "Solo en el mapa". User correction (L4): "tiene que estar activado por dedault, la ubicacion la utiiiza tal cual funciona ahora." → no opt-in toggle and no new permission request: it is on by default and reuses the position the map already obtains (`use-ubicacion-cercana`); without permission or position it does nothing.
- **S2** "Consultar pendientes públicos cercanos, utilizando posición y precisión puntuales; no guardar historial de ubicación. Probar radio inicial 100–200 m configurable y descartar precisión insuficiente." User on the radius: "vos que decis aca? porque la persona lo ve al bache en vivo digamos, tiene que pasar por el por ejemplo". Agent decision: prompt only when the report is ≤ 60 m away and the reading's accuracy is ≤ 30 m (both configurable constants); query `cerca_de` with its minimum radius (100 m) and filter the rest on the client. Reports only (no pets).
- **S3** User decision: pending = "Pendiente y Tomado" (the states `aceptaSigueIgual` already accepts).
- **S4** "Mostrar aviso no intrusivo con Sigue igual / Está reparado y enlace al flujo de confirmación rápida". Reuse the existing actions/components (`components/sigue-igual/`, `enlaceAccionRapida`); one report at a time, the nearest first.
- **S5** "Evitar repetición por usuario/reporte, agrupar candidatos y aplicar cooldown; sin solicitar interacción mientras conduce, recomendar verificar cuando esté detenido." User decision: a prompt closed without answering can reappear after 24 h (per device); an answered report follows the existing rule (one verification every 7 days, `disponibleDesde`).
- **S6** "Desactivar al salir de la pantalla o revocar permiso; alternativa manual «Verificar reportes cerca mío»."
- **S7** Acceptance (verbatim): "Simulación de GPS: cerca/lejos, imprecisión, permiso denegado y cambios de estado." / "No se envían avisos repetidos ni se registran trayectos." / "Acciones respetan workflow y autenticación existentes." / "La función no afirma detectar pasos con la app cerrada". Operators (rol 4) cannot verify, so they get no prompt.
- **S8** User: "notificacion push falta, cuando pasa por un problema" → after explaining the web limit, "hace las dos". In this branch: when the nearby prompt appears for a report, also show a device notification (sound/vibration) if notification permission is already granted (never ask for it here), once per report, reusing the 24 h / 7-day rules; tapping it opens that report's quick confirmation. Works only while Reporty is open; the native geofencing with the app closed is #288, a separate branch.

## Tasks

| ID | Specs | Route | Status | Evidence |
|----|-------|-------|--------|----------|
| T1 | S2, S3, S5, S7 | worker | pending | pure logic: candidate selection, accuracy filter, cooldown store + tests |
| T2 | S1, S4, S6, S7 | worker | pending | hook + opt-in + prompt on /mapa, manual button + tests |
| T3 | S1-S7 | inline | done | lint 0 errors; tsc: no errors in touched files (15 pre-existing); vitest 174 focused green, full suite only the 3 pre-existing failures; emulator L5 |
| T4 | S8 | worker | pending | Notificación local implementada; RED: 5 fallas esperadas; GREEN: 164/164; suite: 3378 pasaron, 3 fallas preexistentes y 1 omitida; lint: 0 errores, 13 advertencias. Pendiente: verificar tipos sin reescribir el caché incremental del repo. |

## Log

- **L1** (2026-12-08) "con que podemos seguir" → selected #286 in the options table.
- **L2** (2026-12-08) Answers: "Solo en el mapa (Recomendado)"; radius: "vos que decis aca? porque la persona lo ve al bache en vivo digamos, tiene que pasar por el por ejemplo"; "Pendiente y Tomado (Recomendado)"; "A las 24 horas (Recomendado)".
- **L4** (2026-12-08) "tiene que estar activado por dedault, la ubicacion la utiiiza tal cual funciona ahora."
- **L5** (2026-12-08) Emulator check (Chrome tab on localhost:3000, GPS simulated): prompt «Bache en Bolívar 2025, Posadas · a 7 m» with «Sigue igual» / «Está reparado» shown; the three pending reports at 7 m (297, 298, 299) appear one at a time and none reappears after being closed; far away (-27.3900, -55.9300) no prompt. Installing the PWA from localhost on the emulator did not create an app (no WebAPK for localhost). User: "ojo que en el navegador no estas abriendo la pwa, estas abriendo desde google".
- **L6** (2026-12-08) "notificacion push falta, cuando pasa por un problema" / "pero escucha, por eso justamente tenemos pwa" / "hace las dos".
- **L3** Explorer map: RPC `cerca_de(lat, lon, radio_m, estados[])` (radius 100–2000, returns reports and pets with `metros`, no state) in `supabase/migrations/20261125120000_mapa_cercanos.sql`; `POST /api/mapa/cerca`; `lib/map/cercanos.ts`; `components/map/use-ubicacion-cercana.ts` already watches position on /mapa while visible; quick confirmation in `lib/reportes/sigue-igual.ts`, `app/reportes/[id]/sigue-igual-actions.ts`, `components/sigue-igual/*`; localStorage cooldown pattern in `components/push/invitacion-push.tsx`; vitest runs only `*.test.ts` (node env, `renderToStaticMarkup`).
