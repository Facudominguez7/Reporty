# Supabase access matrix — `project-hygiene-supabase-boundaries`

Compatibility-first rollout target for the current Reporty flows.

## Evidence captured from live project

- `public.reportes`, `public.profiles`, `public.comentarios_reporte`, `public.historial_estados`, `public.votos_no_existe`, `public.votos_reparado`, `public.fotos_reporte`, `public.roles`, and `public.estados` currently have RLS disabled.
- `storage.objects` already has RLS enabled with authenticated `SELECT` / `INSERT` / `UPDATE` / `DELETE` policies for bucket `reportes`.
- Bucket `reportes` currently exists and is public, so object URLs work without a broad `storage.objects` listing policy.

## Access matrix

| Resource | Read | Write / mutate | Trusted boundary for rollout | Notes |
|---|---|---|---|---|
| `public.reportes` | Public list/detail reads for non-deleted rows | Trusted server insert/update/delete only | Server action + use-case + service-role server client | Browser-owned writes were removed from create/detail flows, so read-only RLS is now safe for this table. `reparacion_reportada_at` records the creator's non-final resolution signal and is written only by the owner-validated server action. |
| `public.contactos_reporte` | Service role only (RLS on, no policies, grants revoked from `anon`/`authenticated`) | `avisarOrganismosAction` through the service role | `app/reportes/nuevo/actions.ts` | Email and phone the author leaves when notifying an institution. Never store contact data in `public.reportes`: its RLS filters rows, not columns. Deleted with its report. SQL test: `scripts/local-supabase/test-contactos-reporte.sh` |
| `public.profiles` | Owner reads own full row; shared identity reads go through `public.public_profiles`; trusted/server boundaries read private contact data | No browser-owned writes in current app flow; server-owned points/notifications keep using trusted clients | `public.public_profiles` + server-fetched role/identity helpers + service-role boundaries | Authorization MUST use DB role data, never `user_metadata`. `email` stays out of the public projection and remains trusted-only. |
| `public.comentarios_reporte` | Public read for non-deleted comments on visible reports | Trusted server insert/update(delete-soft) only | Trusted comment workflow + notification route + service-role server client | Browser writes were removed from detail flows, so read-only RLS is now safe here. |
| `public.historial_estados` | Public/admin read on visible report history | Trusted server inserts only | Trusted admin/state-change workflow + service-role server client | Insert path now lives behind server-only mutations, so read-only RLS is now safe here. |
| `public.votos_no_existe` | Authenticated user reads own vote existence; aggregate counts for visible reports | No direct client inserts; one vote per eligible user through the authenticated server action and service-role workflow | `app/reportes/[id]/actions.ts` + `lib/use-cases/reportes/detail-mutations.ts` | Five votes create a private admin review; the vote alone never rejects the report. |
| `public.votos_reparado` | Authenticated user reads own vote existence; aggregate counts for visible reports | No direct client inserts; one vote per eligible non-owner through the authenticated server action and service-role workflow | Same trusted vote workflow | Five votes from users other than the report owner mark it repaired. |
| `public.recordatorios_publicacion` | Service role only (RLS on, no policies, grants revoked from `anon`/`authenticated`) | Daily reminder cron only, through `public.recordatorios_pendientes` (service role) and an upsert after each accepted email | `app/api/cron/recordatorios/route.ts` + `lib/notifications/recordatorios.server.ts` | Last biweekly reminder per report or lost pet. No foreign keys on purpose, so account deletion never depends on it. |
| `public.suscripciones_push` | Service role only (RLS on, no policies, grants revoked from `anon`/`authenticated`) | Authenticated Server Actions validate the session and write with the service role; the push sender deletes endpoints the push service reports as gone (404/410) | `app/cuenta/push-actions.ts` + `lib/push/enviar.server.ts` | One row per browser/device subscribed to Web Push. `endpoint` is unique and moves to the latest account that subscribes it. FK to `auth.users` with `on delete cascade`, so account deletion removes it. |
| `public.preferencias_push` | Service role only (RLS on, no policies, grants revoked from `anon`/`authenticated`) | Authenticated Server Action (per-type toggle in Mi cuenta) through the service role | `app/cuenta/push-actions.ts` | Per-type push preferences. No row means every type is on. FK to `auth.users` with `on delete cascade`. |
| `public.reportes_revision_rechazo` | Admin server boundary only | Service-role workflow only; RLS enabled with no client policies | `lib/moderation/report-status-reviews.server.ts` + admin review Server Action | One pending review is created transactionally when the vote-summary trigger observes five `No existe` votes; admin dismissal/rejection is recorded. |
| `public.verificaciones_sigue_igual` | Server boundary only; public pages receive the count of distinct accounts and devices | Service-role RPCs only (`registrar_sigue_igual`, `deshacer_sigue_igual`, `estado_sigue_igual`); RLS enabled with no client policies | `app/reportes/[id]/sigue-igual-actions.ts` (validates with `getUser()`) + `app/api/reportes/sigue-igual` (read only) | One verification per account or device and report every 7 days, only on Pendiente or Tomado por Defensoría reports. No account is needed: visitors, guests and unconfirmed accounts count by the hash of a random httpOnly cookie, capped at 30 per hashed network and hour (the network hash is cleared after a day, on the next write). Registered accounts with a confirmed email (never operators) earn 1 point on other people's reports, reverted on undo, and take over what their device verified; their rows keep the device hash, so signing out does not make a new neighbor. Without an account a Pendiente report also accepts a photo-less "repaired" notice (one opinion per neighbor, never changes the state). Rows are removed with the account or the report. |
| `public.reportes_vote_summary` | Public/authenticated aggregate counts for visible reports only | No direct client writes; rows are maintained by DB triggers/functions | `private.refresh_report_vote_summary_row()` plus vote/report visibility triggers | Summary rows must exist for every visible report, even with zero votes, and be removed when a report becomes hidden. |
| `public.fotos_reporte` | Public read for visible report images | Trusted report creation/image workflow inserts metadata | Server-owned image metadata writes with dual-read compatibility | Canonical reference moves to `{ bucket, path }` while legacy `url` remains readable during backfill. |
| `public.roles` | Read-only lookup for server and presentation role labels | No client writes | Shared authz constants + DB lookup fallback | Prefer constants in app code, keep DB as persisted source. Row 4 = `operador` (municipal crew operator), added for the `cuadrillas-municipales` change; see `lib/authz/catalog.ts` `ROLE_IDS.OPERADOR`. |
| `public.cuadrillas` | Staff-only read (`rol_id in (1, 4)`, i.e. ADMIN/OPERADOR) | No client writes; all mutations go through `createAdminClient()` (service role) | `lib/authz/roles.ts` `puedeGestionarCuadrillas`/`puedeOperarCuadrillas` + service-role server client | Catalog of municipal crews. Never grants `SELECT` to `anon`. |
| `public.asignaciones_cuadrilla` | Staff-only read (`rol_id in (1, 4)`) | No client writes; all mutations go through `createAdminClient()` (service role) | Same as above | Crew-to-report assignment and its operational lifecycle (`asignada` → `en_revision`/`en_progreso` → `cerrada`). At most one open assignment per report, enforced by a partial unique index, not app code. |
| `public.observaciones_cuadrilla` | Staff-only read (`rol_id in (1, 4)`) | No client writes; all mutations go through `createAdminClient()` (service role) | Same as above | Follow-up notes on an assignment; `observacion_publica` flags the subset exposed through the public timeline view. |
| `public.reportes_estado_operativo_publico` | Public (`anon` + `authenticated`) | No writes; plain view | Column allowlist (`reporte_id`, `estado_operativo`, `cuadrilla_nombre`, `actualizado_at`) + `security_invoker = false` | Only shows the current open operational state of a still-open report (`estado_id = 1`); a report already closed administratively never surfaces a stale chip. |
| `public.reportes_linea_tiempo_operativa_publica` | Public (`anon` + `authenticated`) | No writes; plain view | Column allowlist (`reporte_id`, `tipo_evento`, `ocurrido_at`, `cuadrilla_nombre`, `estado_operativo`, `motivo_cierre`, `contenido`) + `security_invoker = false` | Only surfaces observations flagged `observacion_publica = true`; base tables stay staff-only. |
| `public.estados` | Read-only lookup for report state labels | No client writes | Shared state constants + DB lookup fallback | Admin transitions must validate against canonical state IDs. |
| `storage.objects` bucket `reportes` | Public object URL reads; avoid broad object listing policies | Permanent authenticated users only (restrictive `reportes_permanent_users_only_upload` blocks anonymous JWTs); the app uploads through the service-role workflow | Trusted image workflow + minimal storage policies | Bucket limited to 100 KB per file (migration `20261023130000`) and `image/jpeg`, `image/png`, `image/webp`. |
| `public.report_submission_attempts` | No client access (RLS on, no policies) | Service role only, through `public.claim_report_submission()` | `lib/security/report-submission-guard.server.ts` | Rate limit per actor and per hashed IP plus idempotency key per submission. |

## Route trust boundaries in this batch

The former `POST /api/send-notification` and `POST /api/send-status-notification` routes were removed: comment and status emails are sent only from server-side workflows (`lib/use-cases/reportes/detail-mutations.ts`), never from a client-callable route.

## Rollout notes

1. Keep browser UX unchanged while replacing sensitive writes and side effects with trusted server boundaries.
2. Use server-only clients with `service_role` for trusted mutations; never expose that key to the browser.
3. Only enable table RLS after each corresponding trusted path is live.
4. Keep legacy image URL reads active until canonical `{ bucket, path }` reads and backfill land.
5. Since `reportes` is a public bucket, remove `storage.objects` listing policies before tightening table RLS any further.
6. `public.public_profiles` runs with `security_invoker = false` (set explicitly by migration `20260422170000_restore_public_profiles_public_projection.sql`, confirmed on the live database). This corrects an earlier version of this note that claimed the opposite. With `security_invoker = true` and `public.profiles` under owner-only RLS, the view would evaluate RLS as the caller: anonymous visitors and other users would see zero rows instead of the public author/ranking columns, breaking home ranking, comments, and report authors for everyone but the row owner. Safety instead comes from the view's column allowlist (no `email`, no `rol_id`; only the boolean `es_invitado`, since migration `20261020120100_public_profiles_drop_rol_id.sql`), the same pattern followed by `public.reportes_estado_operativo_publico` and `public.reportes_linea_tiempo_operativa_publica` below. The column allowlist only protects reads: the view is auto-updatable and writes through it run as its owner, bypassing `profiles` RLS. Write safety therefore depends on `anon` and `authenticated` holding no INSERT/UPDATE/DELETE grant on it, which migration `20261019180000_revoke_public_write_grants.sql` enforces.

## Session checks: reads vs writes (issue #310)

The project signs access tokens with an asymmetric ES256 key, so `auth.getClaims()` verifies them in the Worker without calling Supabase Auth. `auth.getUser()` costs one trip to Auth (p50 ~165 ms from the Worker) but also detects a session revoked elsewhere, a deleted user or a ban before the access token expires (at most 1 h).

| Path | Session check | Why |
|---|---|---|
| Proxy (`utils/supabase/middleware.ts`) | `getClaims` | Runs on every request. Route guards then read the role from `profiles` with RLS. |
| Read-only pages: report detail, `/mis-reportes`, `/dashboard`, `/mascotas/nueva`, `/mascotas/[id]`, `/auth/nueva-contrasena` | `getClaims` (`obtenerUsuarioDeLectura`) | PostgREST already accepts the same JWT until it expires, so a claims check opens nothing new for reads made with the user's session. |
| Server actions and route handlers that write | `getUser` | A revoked session must not write. |
| Staff pages that read with `createAdminClient()` (`/admin/*`, `/defensoria`, crews) and the crew panel in the report detail | `getUser` / `sesionVigenteEnAuth` | The role check is the only gate before the service client, so a revoked staff session must not keep reading. |

Claims do not carry `email_confirmed_at`, `new_email` or `last_sign_in_at`. Pages that need them read them from Auth (only guests read `new_email`). `user_metadata.email_verified` is only used to decide what to show. After `updateUser` with the user's own session, the action calls `refreshSession()` so the claims do not stay stale.

## Anonymous guest identities (migration `20261019120000_anonymous_guest_identities.sql`)

Supabase anonymous users use the `authenticated` Postgres role, so a valid user is never proof of a permanent account.

| Capability | Guest (anonymous, `rol_id = 5`) | Registered | Enforced by |
|---|---|---|---|
| View map and public reports | Yes | Yes | Public RLS reads |
| Create reports and attach a photo | Yes | Yes (admin, ciudadano) | `crearReporteAction` + `REPORT_CREATOR_ROLE_IDS` + rate limit |
| See own reports (`/mis-reportes`) | Yes, same browser | Yes | Server Component filtered by the user id from the verified token claims (`auth.getClaims()`) |
| Earn points / appear in ranking or member count | No | Yes | `adjust_profile_points_atomic` skips role 5; ranking/count queries exclude role 5 |
| Comment and vote | No | Yes | `canParticipateInCommunity` in server actions + restrictive vote RLS |
| Dashboard / crew operations | No | By role | Role checks (role 5 is in no staff list); guests are redirected to `/mis-reportes` |


## Account deletion (migration `20261113120000_eliminar_cuenta_usuario.sql`)

- `public.eliminar_cuenta_usuario(p_usuario uuid)` is `SECURITY DEFINER`, executable only by `service_role` (revoked from `public`, `anon`, `authenticated`).
- Called only from `app/cuenta/actions.ts`, which takes the user id from the session (`server.ts`), never from the client, and requires the typed confirmation `ELIMINAR`.
- Deletes, in one transaction, the user's reports, pets, moderation rows, repair evidence (including third-party evidence and verifications on the user's reports), point and notice rows, then `auth.users` (profiles cascade). Raises `administrador_no_eliminable` for `rol_id = 1`.
- Returns the orphaned Storage objects (`reportes`, `reportes-pendientes`); the use case removes them after commit.
- Kept on purpose: `donaciones` (`usuario_id` set null) and `audit_events` plus its R2 archive.
- `private.sync_profile_from_auth_user()` gives anonymous users `rol_id = 5` and promotes `5 → 2` only when `auth.users.is_anonymous` becomes false (verified email or linked identity). Other roles are never changed.
- Visitors without a session who open `/reportes/nuevo` are redirected to `/auth?next=/reportes/nuevo`, where they choose to sign in/register or "Continuar como invitado" (`/reportes/nuevo?modo=invitado`, see `lib/routes/guest-report.ts`). Choosing guest mode creates no identity by itself.
- The anonymous session is created only by the browser on the new-report page (`signInAnonymously`), at submit time and only without an existing session, so Supabase's per-IP anonymous sign-in limit and CAPTCHA apply to the visitor's IP. `crearReporteAction` never creates identities: it requires a validated session.

## Neighborhoods (migration `20261125130000_territorio_barrios.sql`, issue #299)

- Schema `territorio` is not exposed through PostgREST. `anon`, `authenticated` and `service_role` have `USAGE` on it.
- `territorio.barrios` and `territorio.importaciones_barrios` have RLS enabled with a read-all policy for `anon` and `authenticated`: the data is public (IDE Posadas, ODbL). Only `service_role` can insert or delete, and only `public.importar_barrios` does it.
- `public.importar_barrios(jsonb, text, text, timestamptz, text, text)` is `SECURITY INVOKER`, executable only by `service_role`. It replaces every neighborhood in one transaction and records the import (source, version, source date, license, attribution). Called only by `scripts/territorio/importar-barrios.mjs`.
- `public.barrios_de_reportes(bigint[])` is `SECURITY INVOKER`, executable by `anon` and `authenticated` (not `service_role`, which bypasses RLS). It returns the neighborhood of each report the caller can see under `reportes` RLS, up to 100 ids per call.
- `territorio.barrio_de(geography)` is `SECURITY INVOKER` and read-only. The neighborhood is never stored in `reportes`.
- Screens that show a neighborhood also show the ODbL attribution, except the map popup (`components/territorio/atribucion-barrios.tsx`).

## Duplicate detection (migration `20261125140000_reportes_duplicados.sql`, issue #300)

- `public.reportes_duplicados_cerca(double precision, double precision, integer, double precision)` is `SECURITY INVOKER`, executable only by `service_role`. It returns the author (`usuario_id`) of each nearby report, so `anon` and `authenticated` cannot call it.
- It returns only Pending reports of the requested category that are not deleted, within `radio_m` (1–100 m), ordered by `ST_Distance`, up to 50 rows. It rejects an invalid point, a missing category or an out-of-range radius with `invalid_parameter_value`.
- Called only by `buscarDuplicado` (`database/queries/reportes/nuevo/buscar-cercanos.ts`) with the admin client, from the report creation flow and `buscarDuplicadoAction`. The form only receives `aAvisoDuplicado`, without the author.

## Metrics by neighborhood (migration `20261125150000_metricas_por_barrio.sql`, issue #302)

- `public.reportes_por_barrio()` and `public.reportes_por_categoria_y_estado()` are `SECURITY INVOKER`, executable only by `authenticated` (not `anon`, and not `service_role`, which bypasses RLS). They aggregate the reports the caller can see under `reportes` RLS and return only totals, never individual rows.
- `reportes_por_barrio` assigns each report to the smallest `territorio.barrios` polygon that covers it (same rule as `territorio.barrio_de`), returns every neighborhood with a simplified GeoJSON geometry (public ODbL data), and one row with null `barrio_id` for reports outside every neighborhood.
- Called from `/admin/metricas`, which only operators can open.
