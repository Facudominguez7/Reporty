Feature: confirmación rápida «Sigue igual» / «Está reparado» (issue #285).
Branch: `feat/confirmacion-rapida` (worktree `../JackeMate-worktrees/confirmacion-rapida`); delivery: ask-on-risk; checks: `pnpm test`, `pnpm run lint`, `npx tsc --noEmit`, SQL local con rollback.
Diseño aprobado: https://claude.ai/artifact/8j5cubw9KxE9AxdUnb4bwD

## Specs
- S1: tabla propia para «Sigue igual»; una verificación por persona y reporte cada 7 días, idempotente y segura ante toques simultáneos. Sin puntos por ahora («evaluemos luego como esta el sistema de puntos»), sin email, push ni comentario.
- S2: la tarjeta muestra «X vecinos dicen que sigue igual» («1 vecino dice que sigue igual»). «no, contalos todos no excluyas a ninguno»: sin límite de tiempo; personas distintas (supuesto aceptado al aprobar).
- S3: «Deshacer» quita la propia verificación vigente.
- S4: solo cuentas registradas con correo confirmado, ni invitado ni operador (misma regla que la evidencia de reparación); sin sesión se ofrece Ingresar. Reportes Reparado, Rechazado o eliminados rechazan la acción.
- S5: «Está reparado» abre el flujo existente de foto; nunca cierra el reporte.
- S6: la ficha reemplaza «¿Ya lo arreglaron?» por la tarjeta cuando no hay evidencia; con evidencia sigue el resumen actual.
- S7: listado `/reportes` y popup del mapa con los dos botones en reportes abiertos.
- S8: ruta segura para notificaciones: `/reportes/[id]?accion=verificar` abre una hoja con los dos botones y «No estoy cerca»; `?accion=reparado` abre la hoja de foto. Abrir el enlace nunca escribe.

## Tasks
- T1 (tabla, RPC y RLS) — S1-S4 — inline — done; RED sin migración, GREEN; 12 toques simultáneos = 1 fila; cierre simultáneo rechazado
- T2 (casos de uso, acciones y lectura por lote) — S1-S4 — inline — done; Vitest
- T3 (tarjeta de la ficha y hoja de notificación) — S2-S6, S8 — inline — done; Vitest; navegador en teléfono y escritorio
- T4 (listado y mapa) — S7 — inline — done; Vitest; popup probado en Chrome aislado; listado y mapa en teléfono y escritorio
- T5 (verificación independiente por migración y permisos, ítem 2) — S1-S8 — delegada — done; sin bloqueos; B1-B4, O2, O3, O6, O7, O8 y O9 corregidos, O5 en parte

## Log
L1 — Pedido: «si, vamos con la tabla propia diseñalo primero con claude code como seria, me interesa ver tanto en telefono como en escritorio»; luego «evaluemos luego como esta el sistema de puntos y que es mejor, ahora centremos en este diseño, aca en esta tarjeta mostra directamente x vecinos dicen que esta igual.»; «no, contalos todos no excluyas a ninguno»; aprobación del diseño e implementación en worktree desde main: «si».
L2 — Migración aplicada en la base local. La lectura de `.env.development.local` está bloqueada y `db:setup` recarga los datos, así que la app completa no se levantó: falta la prueba visual. Fallas previas: 3 en `app/mascotas/nueva/resultado-navegacion.test.ts` y 3 errores de tsc en pruebas ajenas. Risk: item 2 (permisos de una tabla nueva).
L3 — Verificación independiente: sin bloqueos de permisos. Corregido: tarjeta vieja tras un cierre del admin, bucle de ingreso del invitado (`requiereCuentaRegistrada`), correo sin confirmar, foco, lectura fallida, `accion` en la URL, panel de cuadrillas y secuencia. Sin cambiar: O1 (caché al volver), O4 (aprobado en el diseño) y nombre accesible por reporte (O5). Las correcciones no se volvieron a verificar de forma independiente.
L4 — Prueba visual con `next dev` y la base local (390×844 y 1280×900): ficha, ingreso, hoja, listado y popup (Pendiente y Tomado por Defensoría), sin errores de consola ni restos en la base.
L5 — 2026-11-29, pedido: «esto saca» (captura de «Límites de barrios: …»). Se quitó la atribución ODbL del popup del mapa; sigue en la ficha y en la bandeja de Defensoría.
