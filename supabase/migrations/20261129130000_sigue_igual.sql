-- Confirmación rápida «Sigue igual» (#285).
--
-- Un vecino puede decir que un reporte abierto sigue igual una vez cada 7 días, con o sin cuenta.
-- Con una cuenta registrada se identifica por ella y suma 1 punto en reportes ajenos; sin cuenta,
-- por un código al azar de su dispositivo (se guarda solo su hash) y no suma puntos. La fila de
-- una cuenta guarda también el dispositivo: si cierra sesión, sigue siendo el mismo vecino. Vive en una
-- tabla propia porque los comentarios admiten un solo aporte activo por persona y reporte y
-- avisan al autor. Nunca cambia el estado del reporte. Ningún cliente lee ni escribe: todo pasa
-- por RPC de service_role.

create table public.verificaciones_sigue_igual (
  id bigint generated always as identity primary key,
  reporte_id bigint not null references public.reportes(id) on delete cascade,
  usuario_id uuid references public.profiles(id) on delete cascade,
  dispositivo text check (dispositivo ~ '^[0-9a-f]{64}$'),
  -- Hash de la red, solo para el tope contra abuso; se borra al día.
  red text check (red ~ '^[0-9a-f]{64}$'),
  puntos smallint not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(usuario_id, dispositivo) >= 1)
);
comment on table public.verificaciones_sigue_igual is
'Verificaciones «Sigue igual»: a lo sumo una por persona o dispositivo y reporte cada 7 días. Solo service_role.';

-- Sirve al conteo por reporte y a la búsqueda de la última verificación propia.
create index verificaciones_sigue_igual_reporte_usuario
  on public.verificaciones_sigue_igual (reporte_id, usuario_id, created_at desc);
-- Sirve a la cascada cuando se borra una cuenta.
create index verificaciones_sigue_igual_usuario on public.verificaciones_sigue_igual (usuario_id);
-- Sirve al tope por red; tiene pocas filas porque la red se borra al día.
create index verificaciones_sigue_igual_red on public.verificaciones_sigue_igual (red, created_at) where red is not null;

alter table public.verificaciones_sigue_igual enable row level security;
revoke all on public.verificaciones_sigue_igual from public, anon, authenticated, service_role;
grant select, insert, delete on public.verificaciones_sigue_igual to service_role;
revoke all on sequence public.verificaciones_sigue_igual_id_seq from public, anon, authenticated;

/**
 * Cuenta los vecinos distintos que verificaron un reporte, sin límite de tiempo: cada cuenta y
 * cada dispositivo que nunca lo verificó con una cuenta.
 */
create function private.vecinos_sigue_igual(p_reporte_id bigint)
returns integer language sql stable security definer set search_path = '' as $$
  select count(distinct coalesce(v.usuario_id::text, v.dispositivo))::integer
  from public.verificaciones_sigue_igual v
  where v.reporte_id = p_reporte_id
    and (v.usuario_id is not null or not exists (
      select 1 from public.verificaciones_sigue_igual c
      where c.reporte_id = v.reporte_id and c.dispositivo = v.dispositivo and c.usuario_id is not null))
$$;
comment on function private.vecinos_sigue_igual(bigint) is
'Vecinos distintos que dijeron que el reporte sigue igual, sin límite de tiempo.';

/** Sin sesión, la verificación vigente que el dispositivo hizo con una cuenta solo se deshace ingresando. */
create function private.deshacible_sigue_igual(p_reporte_id bigint, p_usuario_id uuid, p_dispositivo text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_usuario_id is not null or not exists (
    select 1 from public.verificaciones_sigue_igual v
    where v.reporte_id = p_reporte_id and v.dispositivo = p_dispositivo and v.usuario_id is not null
      and v.created_at > clock_timestamp() - interval '7 days')
$$;
comment on function private.deshacible_sigue_igual(bigint, uuid, text) is
'Indica si quien mira puede deshacer su verificación vigente sin ingresar.';

/**
 * Bloquea el reporte contra un cierre simultáneo y serializa los toques del mismo dispositivo y
 * la misma cuenta, siempre en ese orden. Falla con PSI01 si el reporte no está abierto y con
 * PSI02 si la cuenta no está habilitada o falta quién verifica.
 */
create function private.preparar_sigue_igual(p_reporte_id bigint, p_usuario_id uuid, p_dispositivo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.reportes r
    where r.id = p_reporte_id and r.deleted_at is null and r.estado_id in (1, 4)
    for share;
  if not found then
    raise exception using errcode = 'PSI01', message = 'Reporte cerrado o no disponible';
  end if;
  if (p_usuario_id is null and p_dispositivo is null)
     or (p_usuario_id is not null and not private.usuario_habilitado_para_reparacion(p_usuario_id)) then
    raise exception using errcode = 'PSI02', message = 'Cuenta no habilitada para verificar';
  end if;
  if p_dispositivo is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('sigue_igual:' || p_reporte_id || ':' || p_dispositivo, 0));
  end if;
  if p_usuario_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('sigue_igual:' || p_reporte_id || ':' || p_usuario_id, 0));
  end if;
end;
$$;
comment on function private.preparar_sigue_igual(bigint, uuid, text) is
'Valida reporte abierto y quién verifica, y serializa sus toques.';

/**
 * Registra que el reporte sigue igual. Dentro de los 7 días es idempotente: devuelve
 * `registrada = false` y no inserta ni da puntos. Para no contar dos veces al mismo vecino, lo que
 * el dispositivo haya verificado sin cuenta pasa a ella, y sin sesión vale también lo que el
 * dispositivo verificó con una cuenta (`deshacible = false`: hay que ingresar). Sin cuenta falla con PSI03 si su red ya registró 30 verificaciones en una hora.
 */
create function public.registrar_sigue_igual(p_reporte_id bigint, p_usuario_id uuid, p_dispositivo text, p_red text)
returns table (registrada boolean, vecinos integer, disponible_desde timestamptz, puntos integer, deshacible boolean)
language plpgsql security definer set search_path = '' as $$
declare v_ultima timestamptz; v_registrada boolean := false; v_puntos smallint := 0;
begin
  perform private.preparar_sigue_igual(p_reporte_id, p_usuario_id, p_dispositivo);
  update public.verificaciones_sigue_igual v set red = null
    where v.red is not null and v.created_at < clock_timestamp() - interval '1 day';
  if p_usuario_id is not null and p_dispositivo is not null then
    update public.verificaciones_sigue_igual v set usuario_id = p_usuario_id, red = null
      where v.reporte_id = p_reporte_id and v.dispositivo = p_dispositivo and v.usuario_id is null;
  end if;

  select max(v.created_at) into v_ultima from public.verificaciones_sigue_igual v
    where v.reporte_id = p_reporte_id
      and case when p_usuario_id is null then v.dispositivo = p_dispositivo else v.usuario_id = p_usuario_id end;
  if v_ultima is null or v_ultima <= clock_timestamp() - interval '7 days' then
    if p_usuario_id is null then
      if p_red is null then
        raise exception using errcode = 'PSI02', message = 'Falta la red de quien verifica sin cuenta';
      end if;
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sigue_igual_red:' || p_red, 0));
      if (select count(*) from public.verificaciones_sigue_igual v
          where v.red = p_red and v.created_at > clock_timestamp() - interval '1 hour') >= 30 then
        raise exception using errcode = 'PSI03', message = 'Demasiadas verificaciones desde la misma red';
      end if;
    elsif exists (select 1 from public.reportes r where r.id = p_reporte_id and r.usuario_id is distinct from p_usuario_id) then
      v_puntos := 1;
    end if;
    insert into public.verificaciones_sigue_igual as v (reporte_id, usuario_id, dispositivo, red, puntos)
      values (p_reporte_id, p_usuario_id, p_dispositivo,
        case when p_usuario_id is null then p_red end, v_puntos)
      returning v.created_at into v_ultima;
    if v_puntos > 0 then
      update public.profiles p set puntos = coalesce(p.puntos, 0) + v_puntos where p.id = p_usuario_id;
    end if;
    v_registrada := true;
  end if;
  return query select v_registrada, private.vecinos_sigue_igual(p_reporte_id), v_ultima + interval '7 days', v_puntos::integer,
    private.deshacible_sigue_igual(p_reporte_id, p_usuario_id, p_dispositivo);
end;
$$;
comment on function public.registrar_sigue_igual(bigint, uuid, text, text) is
'Registra «Sigue igual» una vez por persona o dispositivo y reporte cada 7 días, con 1 punto para cuentas en reportes ajenos.';

/**
 * Quita la verificación vigente (menos de 7 días) propia y sus puntos; las anteriores quedan. Sin
 * sesión no toca lo que el dispositivo verificó con una cuenta.
 */
create function public.deshacer_sigue_igual(p_reporte_id bigint, p_usuario_id uuid, p_dispositivo text)
returns table (deshecha boolean, vecinos integer)
language plpgsql security definer set search_path = '' as $$
declare v_borradas integer; v_puntos integer;
begin
  perform private.preparar_sigue_igual(p_reporte_id, p_usuario_id, p_dispositivo);
  with borradas as (
    delete from public.verificaciones_sigue_igual v
    where v.reporte_id = p_reporte_id
      and (v.usuario_id = p_usuario_id or (v.usuario_id is null and v.dispositivo = p_dispositivo))
      and v.created_at > clock_timestamp() - interval '7 days'
    returning v.puntos
  )
  select count(*), coalesce(sum(b.puntos), 0) into v_borradas, v_puntos from borradas b;
  if v_puntos > 0 then
    update public.profiles p set puntos = greatest(0, coalesce(p.puntos, 0) - v_puntos) where p.id = p_usuario_id;
  end if;
  return query select v_borradas > 0, private.vecinos_sigue_igual(p_reporte_id);
end;
$$;
comment on function public.deshacer_sigue_igual(bigint, uuid, text) is
'Deshace la verificación vigente propia sobre un reporte abierto y resta sus puntos.';

/**
 * Conteo de hasta 100 reportes visibles y cuándo puede volver a verificar cada uno la cuenta o el
 * dispositivo (`null` si puede hacerlo ya).
 */
create function public.estado_sigue_igual(p_reportes bigint[], p_usuario_id uuid, p_dispositivo text)
returns table (reporte_id bigint, vecinos integer, disponible_desde timestamptz, deshacible boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(cardinality(p_reportes), 0) > 100 then
    raise exception 'Demasiados reportes' using errcode = 'invalid_parameter_value';
  end if;
  return query
  select r.id, private.vecinos_sigue_igual(r.id),
    (select max(v.created_at) + interval '7 days' from public.verificaciones_sigue_igual v
      where v.reporte_id = r.id
        and case when p_usuario_id is null then v.dispositivo = p_dispositivo
          else v.usuario_id = p_usuario_id or (v.usuario_id is null and v.dispositivo = p_dispositivo) end
        and v.created_at > clock_timestamp() - interval '7 days'),
    private.deshacible_sigue_igual(r.id, p_usuario_id, p_dispositivo)
  from public.reportes r
  where r.id = any(p_reportes) and r.deleted_at is null;
end;
$$;
comment on function public.estado_sigue_igual(bigint[], uuid, text) is
'Vecinos que dijeron que cada reporte sigue igual y disponibilidad de la cuenta o el dispositivo.';

revoke all on function private.vecinos_sigue_igual(bigint), private.deshacible_sigue_igual(bigint, uuid, text), private.preparar_sigue_igual(bigint, uuid, text),
  public.registrar_sigue_igual(bigint, uuid, text, text), public.deshacer_sigue_igual(bigint, uuid, text),
  public.estado_sigue_igual(bigint[], uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.registrar_sigue_igual(bigint, uuid, text, text), public.deshacer_sigue_igual(bigint, uuid, text),
  public.estado_sigue_igual(bigint[], uuid, text) to service_role;
