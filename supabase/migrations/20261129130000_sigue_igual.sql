-- Confirmación rápida «Sigue igual» (#285).
--
-- Un vecino puede decir que un reporte abierto sigue igual una vez cada 7 días, con o sin cuenta.
-- Sin cuenta también puede avisar que está reparado: es otra opinión en la misma fila, que nunca
-- cierra el reporte (con cuenta la reparación se informa con una foto).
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
  opinion text not null default 'igual' check (opinion in ('igual', 'reparado')),
  created_at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(usuario_id, dispositivo) >= 1)
);
comment on table public.verificaciones_sigue_igual is
'Verificaciones «Sigue igual» y avisos «Está reparado» sin cuenta: a lo sumo una opinión por persona o dispositivo y reporte cada 7 días. Solo service_role.';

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

/** Indica si hay una foto publicada en verificación; la que espera moderación no se revela. */
create function private.foto_en_verificacion(p_reporte_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.evidencias_reparacion e
    where e.reporte_id = p_reporte_id and e.estado = 'en_verificacion')
$$;
comment on function private.foto_en_verificacion(bigint) is
'El reporte tiene una foto de reparación publicada que los vecinos pueden confirmar.';

/** Cuenta con la que un dispositivo verificó el reporte por última vez; `null` si nunca lo hizo. */
create function private.cuenta_de_dispositivo(p_reporte_id bigint, p_dispositivo text)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.usuario_id from public.verificaciones_sigue_igual c
  where c.reporte_id = p_reporte_id and c.dispositivo = p_dispositivo and c.usuario_id is not null
  order by c.created_at desc, c.id desc limit 1
$$;
comment on function private.cuenta_de_dispositivo(bigint, text) is
'Cuenta por la que opina un dispositivo sin sesión en un reporte.';

/**
 * Opiniones de un reporte, sin límite de tiempo: de cada vecino vale la última. Un vecino es una
 * cuenta, o un dispositivo que nunca lo verificó con una; si lo hizo, opina por esa cuenta.
 */
create function private.opiniones_sigue_igual(p_reporte_id bigint)
returns table (vecinos integer, reparados integer)
language sql stable security definer set search_path = '' as $$
  with ultimas as (
    select distinct on (f.vecino) f.opinion
    from (
      select v.id, v.created_at, v.opinion, coalesce(v.usuario_id::text, (
        select c.usuario_id::text from public.verificaciones_sigue_igual c
        where c.reporte_id = v.reporte_id and c.dispositivo = v.dispositivo and c.usuario_id is not null
        order by c.created_at desc, c.id desc limit 1), v.dispositivo) as vecino
      from public.verificaciones_sigue_igual v where v.reporte_id = p_reporte_id
    ) f
    order by f.vecino, f.created_at desc, f.id desc
  )
  select (count(*) filter (where u.opinion = 'igual'))::integer,
         (count(*) filter (where u.opinion = 'reparado'))::integer
  from ultimas u
$$;
comment on function private.opiniones_sigue_igual(bigint) is
'Vecinos que dicen que el reporte sigue igual y que está reparado, según la última opinión de cada uno.';

/**
 * Opinión vigente (menos de 7 días) de quien mira. Sin sesión, la que el dispositivo dio con una
 * cuenta no es deshacible: hay que ingresar.
 */
create function private.vigente_sigue_igual(p_reporte_id bigint, p_usuario_id uuid, p_dispositivo text)
returns table (opinion text, disponible_desde timestamptz, deshacible boolean)
language sql stable security definer set search_path = '' as $$
  select v.opinion, v.created_at + interval '7 days', p_usuario_id is not null or v.usuario_id is null
  from public.verificaciones_sigue_igual v
  where v.reporte_id = p_reporte_id
    and case when p_usuario_id is null then v.dispositivo = p_dispositivo
        or v.usuario_id = private.cuenta_de_dispositivo(p_reporte_id, p_dispositivo)
      else v.usuario_id = p_usuario_id or (v.usuario_id is null and v.dispositivo = p_dispositivo) end
    and v.created_at > clock_timestamp() - interval '7 days'
  order by v.created_at desc, v.id desc limit 1
$$;
comment on function private.vigente_sigue_igual(bigint, uuid, text) is
'Opinión vigente de la cuenta o el dispositivo, cuándo puede repetir y si puede deshacerla.';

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
 * Registra la opinión «igual» o «reparado». Dentro de los 7 días repetirla es idempotente
 * (`registrada = false`, sin puntos) y dar la otra cambia la vigente, sin abrir otro plazo. Para no
 * contar dos veces al mismo vecino, lo que el dispositivo haya dicho sin cuenta pasa a ella, y sin
 * sesión vale también lo que el dispositivo dijo con una cuenta (`deshacible = false`). «Reparado»
 * es solo un aviso sin cuenta en un reporte Pendiente y sin foto en verificación (PSI01): con cuenta se informa con una foto
 * (PSI04). Nunca cambia el estado. Sin cuenta falla con PSI03 si su red ya registró 30 en una hora.
 */
create function public.registrar_sigue_igual(
  p_reporte_id bigint, p_usuario_id uuid, p_dispositivo text, p_red text, p_opinion text)
returns table (registrada boolean, vecinos integer, reparados integer, opinion text,
  disponible_desde timestamptz, puntos integer, deshacible boolean)
language plpgsql security definer set search_path = '' as $$
declare v_actual public.verificaciones_sigue_igual%rowtype; v_registrada boolean := false; v_puntos smallint := 0;
begin
  if p_opinion is null or p_opinion not in ('igual', 'reparado') then
    raise exception 'Opinión inválida' using errcode = 'invalid_parameter_value';
  end if;
  perform private.preparar_sigue_igual(p_reporte_id, p_usuario_id, p_dispositivo);
  if p_opinion = 'reparado' then
    if p_usuario_id is not null then
      raise exception using errcode = 'PSI04', message = 'Con cuenta la reparación se informa con una foto';
    end if;
    perform 1 from public.reportes r where r.id = p_reporte_id and r.estado_id = 1;
    if not found or private.foto_en_verificacion(p_reporte_id) then
      raise exception using errcode = 'PSI01', message = 'El reporte no acepta avisos de reparación';
    end if;
  end if;
  update public.verificaciones_sigue_igual v set red = null
    where v.red is not null and v.created_at < clock_timestamp() - interval '1 day';
  if p_usuario_id is not null and p_dispositivo is not null then
    update public.verificaciones_sigue_igual v set usuario_id = p_usuario_id, red = null
      where v.reporte_id = p_reporte_id and v.dispositivo = p_dispositivo and v.usuario_id is null;
  end if;

  select * into v_actual from public.verificaciones_sigue_igual v
    where v.reporte_id = p_reporte_id
      and case when p_usuario_id is null then v.dispositivo = p_dispositivo
        or v.usuario_id = private.cuenta_de_dispositivo(p_reporte_id, p_dispositivo) else v.usuario_id = p_usuario_id end
      and v.created_at > clock_timestamp() - interval '7 days'
    order by v.created_at desc, v.id desc limit 1;
  if found then
    if v_actual.opinion <> p_opinion and (p_usuario_id is not null or v_actual.usuario_id is null) then
      update public.verificaciones_sigue_igual v set opinion = p_opinion where v.id = v_actual.id;
      v_registrada := true;
    end if;
  else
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
    insert into public.verificaciones_sigue_igual (reporte_id, usuario_id, dispositivo, red, puntos, opinion)
      values (p_reporte_id, p_usuario_id, p_dispositivo, case when p_usuario_id is null then p_red end, v_puntos, p_opinion);
    if v_puntos > 0 then
      update public.profiles p set puntos = coalesce(p.puntos, 0) + v_puntos where p.id = p_usuario_id;
    end if;
    v_registrada := true;
  end if;
  return query
  select v_registrada, o.vecinos, o.reparados, g.opinion, g.disponible_desde, v_puntos::integer, g.deshacible
  from private.opiniones_sigue_igual(p_reporte_id) o,
    private.vigente_sigue_igual(p_reporte_id, p_usuario_id, p_dispositivo) g;
end;
$$;
comment on function public.registrar_sigue_igual(bigint, uuid, text, text, text) is
'Registra o cambia la opinión de una persona o dispositivo, una cada 7 días por reporte; «igual» da 1 punto a cuentas en reportes ajenos.';

/**
 * Quita la verificación vigente (menos de 7 días) propia y sus puntos; las anteriores quedan. Sin
 * sesión no toca lo que el dispositivo verificó con una cuenta.
 */
create function public.deshacer_sigue_igual(p_reporte_id bigint, p_usuario_id uuid, p_dispositivo text)
returns table (deshecha boolean, vecinos integer, reparados integer)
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
  return query select v_borradas > 0, o.vecinos, o.reparados from private.opiniones_sigue_igual(p_reporte_id) o;
end;
$$;
comment on function public.deshacer_sigue_igual(bigint, uuid, text) is
'Deshace la verificación vigente propia sobre un reporte abierto y resta sus puntos.';

/**
 * Conteo de hasta 100 reportes visibles y cuándo puede volver a verificar cada uno la cuenta o el
 * dispositivo (`null` si puede hacerlo ya).
 */
create function public.estado_sigue_igual(p_reportes bigint[], p_usuario_id uuid, p_dispositivo text)
returns table (reporte_id bigint, vecinos integer, reparados integer, opinion text,
  disponible_desde timestamptz, deshacible boolean, foto_en_verificacion boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(cardinality(p_reportes), 0) > 100 then
    raise exception 'Demasiados reportes' using errcode = 'invalid_parameter_value';
  end if;
  return query
  select r.id, o.vecinos, o.reparados, g.opinion, g.disponible_desde, coalesce(g.deshacible, true),
    private.foto_en_verificacion(r.id)
  from public.reportes r
  cross join lateral private.opiniones_sigue_igual(r.id) o
  left join lateral private.vigente_sigue_igual(r.id, p_usuario_id, p_dispositivo) g on true
  where r.id = any(p_reportes) and r.deleted_at is null;
end;
$$;
comment on function public.estado_sigue_igual(bigint[], uuid, text) is
'Vecinos que dijeron que cada reporte sigue igual y disponibilidad de la cuenta o el dispositivo.';

revoke all on function private.foto_en_verificacion(bigint), private.cuenta_de_dispositivo(bigint, text), private.opiniones_sigue_igual(bigint), private.vigente_sigue_igual(bigint, uuid, text), private.preparar_sigue_igual(bigint, uuid, text),
  public.registrar_sigue_igual(bigint, uuid, text, text, text), public.deshacer_sigue_igual(bigint, uuid, text),
  public.estado_sigue_igual(bigint[], uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.registrar_sigue_igual(bigint, uuid, text, text, text), public.deshacer_sigue_igual(bigint, uuid, text),
  public.estado_sigue_igual(bigint[], uuid, text) to service_role;
