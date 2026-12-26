-- Contrato transaccional del contacto privado del autor; el ejecutor abre y revierte la transacción.
-- Cubre: ni anon ni authenticated leen el contacto; service_role sí; los contactos previos a la
-- migración se conservan; el contacto se borra con su reporte; el mapa sigue leyendo reportes.
create function pg_temp.exigir(ok boolean, mensaje text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception '%', mensaje; end if; end $$;

/** Indica si el rol dado recibe «permission denied» al ejecutar la consulta. */
create function pg_temp.sin_permiso(rol text, consulta text) returns boolean language plpgsql as $$
begin
  execute format('set local role %I', rol);
  execute consulta;
  reset role;
  return false;
exception when insufficient_privilege then
  return true;
end $$;

select pg_temp.exigir(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reportes'
      and column_name in ('email_contacto', 'telefono_contacto')),
  'reportes, que es de lectura pública, no tiene columnas de contacto');

select pg_temp.exigir(
  (select bool_and(pg_temp.sin_permiso(rol, consulta))
   from unnest(array['anon', 'authenticated']) rol,
        unnest(array[
          'select email, telefono from public.contactos_reporte',
          'insert into public.contactos_reporte (reporte_id, email) values (-940001, ''x@ejemplo.invalid'')',
          'update public.contactos_reporte set email = null',
          'delete from public.contactos_reporte']) consulta),
  'anon y authenticated no leen ni escriben contactos');

set local role service_role;
select pg_temp.exigir(
  (select email = 'previo@ejemplo.invalid' and telefono = '3764 111111' from public.contactos_reporte where reporte_id = -940001),
  'el contacto cargado antes de la migración se conserva');
select pg_temp.exigir(
  (select email is null and telefono = '3764 222222' from public.contactos_reporte where reporte_id = -940002),
  'el contacto que escribió la versión anterior de la app se conserva');
insert into public.contactos_reporte (reporte_id, email, telefono) values (-940003, 'nuevo@ejemplo.invalid', null)
  on conflict (reporte_id) do update set email = excluded.email, telefono = excluded.telefono;
select pg_temp.exigir(
  (select email = 'nuevo@ejemplo.invalid' from public.contactos_reporte where reporte_id = -940003),
  'service_role guarda el contacto');
reset role;

set local role anon;
select pg_temp.exigir(
  (select count(*) = 3 from public.reportes where id between -940003 and -940001),
  'anon sigue leyendo los reportes');
select pg_temp.exigir(
  (select count(*) = 3 from public.reportes_en_zona(-55.947, -27.432, -55.945, -27.430) where id between -940003 and -940001),
  'anon sigue leyendo el mapa por zona');
reset role;

delete from public.reportes where id = -940001;
select pg_temp.exigir(
  not exists (select 1 from public.contactos_reporte where reporte_id = -940001),
  'el contacto se borra junto con su reporte');
