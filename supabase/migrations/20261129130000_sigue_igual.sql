-- Confirmación rápida «Sigue igual» (#285).
--
-- Una persona puede decir que un reporte abierto sigue igual una vez cada 7 días. Vive en una
-- tabla propia porque los comentarios admiten un solo aporte activo por persona y reporte, dan
-- puntos y avisan al autor; esta acción no hace nada de eso ni cambia el estado del reporte.
-- Ningún cliente lee ni escribe: todo pasa por RPC de service_role.

create table public.verificaciones_sigue_igual (
  id bigint generated always as identity primary key,
  reporte_id bigint not null references public.reportes(id) on delete cascade,
  usuario_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp()
);
comment on table public.verificaciones_sigue_igual is
'Verificaciones «Sigue igual»: a lo sumo una por persona y reporte cada 7 días. Solo service_role.';

-- Sirve al conteo por reporte y a la búsqueda de la última verificación de la persona.
create index verificaciones_sigue_igual_reporte_usuario
  on public.verificaciones_sigue_igual (reporte_id, usuario_id, created_at desc);
-- Sirve a la cascada cuando se borra una cuenta.
create index verificaciones_sigue_igual_usuario on public.verificaciones_sigue_igual (usuario_id);

alter table public.verificaciones_sigue_igual enable row level security;
revoke all on public.verificaciones_sigue_igual from public, anon, authenticated, service_role;
grant select, insert, delete on public.verificaciones_sigue_igual to service_role;
revoke all on sequence public.verificaciones_sigue_igual_id_seq from public, anon, authenticated;

/** Cuenta las personas distintas que verificaron un reporte, sin límite de tiempo. */
create function private.vecinos_sigue_igual(p_reporte_id bigint)
returns integer language sql stable security definer set search_path = '' as $$
  select count(distinct v.usuario_id)::integer
  from public.verificaciones_sigue_igual v where v.reporte_id = p_reporte_id
$$;
comment on function private.vecinos_sigue_igual(bigint) is
'Personas distintas que dijeron que el reporte sigue igual, sin límite de tiempo.';

/**
 * Bloquea el reporte contra un cierre simultáneo y serializa los toques de la misma persona.
 * Falla con PSI01 si el reporte no está abierto y con PSI02 si la cuenta no está habilitada.
 */
create function private.preparar_sigue_igual(p_reporte_id bigint, p_usuario_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.reportes r
    where r.id = p_reporte_id and r.deleted_at is null and r.estado_id in (1, 4)
    for share;
  if not found then
    raise exception using errcode = 'PSI01', message = 'Reporte cerrado o no disponible';
  end if;
  if not private.usuario_habilitado_para_reparacion(p_usuario_id) then
    raise exception using errcode = 'PSI02', message = 'Cuenta no habilitada para verificar';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('sigue_igual:' || p_reporte_id || ':' || p_usuario_id, 0));
end;
$$;
comment on function private.preparar_sigue_igual(bigint, uuid) is
'Valida reporte abierto y cuenta habilitada, y serializa los toques de la misma persona.';

/**
 * Registra que el reporte sigue igual. Dentro de los 7 días es idempotente: devuelve
 * `registrada = false` y no inserta. `disponible_desde` es cuándo puede volver a verificar.
 */
create function public.registrar_sigue_igual(p_reporte_id bigint, p_usuario_id uuid)
returns table (registrada boolean, vecinos integer, disponible_desde timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_ultima timestamptz; v_registrada boolean := false;
begin
  perform private.preparar_sigue_igual(p_reporte_id, p_usuario_id);
  select max(v.created_at) into v_ultima from public.verificaciones_sigue_igual v
    where v.reporte_id = p_reporte_id and v.usuario_id = p_usuario_id;
  if v_ultima is null or v_ultima <= clock_timestamp() - interval '7 days' then
    insert into public.verificaciones_sigue_igual as v (reporte_id, usuario_id)
      values (p_reporte_id, p_usuario_id) returning v.created_at into v_ultima;
    v_registrada := true;
  end if;
  return query select v_registrada, private.vecinos_sigue_igual(p_reporte_id), v_ultima + interval '7 days';
end;
$$;
comment on function public.registrar_sigue_igual(bigint, uuid) is
'Registra «Sigue igual» una vez por persona y reporte cada 7 días; repetir no duplica.';

/** Quita la verificación vigente (menos de 7 días) de la persona; las anteriores quedan. */
create function public.deshacer_sigue_igual(p_reporte_id bigint, p_usuario_id uuid)
returns table (deshecha boolean, vecinos integer)
language plpgsql security definer set search_path = '' as $$
declare v_borradas integer;
begin
  perform private.preparar_sigue_igual(p_reporte_id, p_usuario_id);
  delete from public.verificaciones_sigue_igual v
    where v.reporte_id = p_reporte_id and v.usuario_id = p_usuario_id
      and v.created_at > clock_timestamp() - interval '7 days';
  get diagnostics v_borradas = row_count;
  return query select v_borradas > 0, private.vecinos_sigue_igual(p_reporte_id);
end;
$$;
comment on function public.deshacer_sigue_igual(bigint, uuid) is
'Deshace la verificación vigente de la persona sobre un reporte abierto.';

/**
 * Conteo de hasta 100 reportes visibles y, con `p_usuario_id`, cuándo puede volver a verificar
 * cada uno (`null` si puede hacerlo ya).
 */
create function public.estado_sigue_igual(p_reportes bigint[], p_usuario_id uuid)
returns table (reporte_id bigint, vecinos integer, disponible_desde timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(cardinality(p_reportes), 0) > 100 then
    raise exception 'Demasiados reportes' using errcode = 'invalid_parameter_value';
  end if;
  return query
  select r.id, private.vecinos_sigue_igual(r.id),
    (select max(v.created_at) + interval '7 days' from public.verificaciones_sigue_igual v
      where v.reporte_id = r.id and v.usuario_id = p_usuario_id
        and v.created_at > clock_timestamp() - interval '7 days')
  from public.reportes r
  where r.id = any(p_reportes) and r.deleted_at is null;
end;
$$;
comment on function public.estado_sigue_igual(bigint[], uuid) is
'Vecinos que dijeron que cada reporte sigue igual y disponibilidad de la persona.';

revoke all on function private.vecinos_sigue_igual(bigint), private.preparar_sigue_igual(bigint, uuid),
  public.registrar_sigue_igual(bigint, uuid), public.deshacer_sigue_igual(bigint, uuid),
  public.estado_sigue_igual(bigint[], uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.registrar_sigue_igual(bigint, uuid), public.deshacer_sigue_igual(bigint, uuid),
  public.estado_sigue_igual(bigint[], uuid) to service_role;
