-- Contrato transaccional de «Sigue igual» (#285); el ejecutor abre y revierte la transacción.
-- Cubre: una verificación por persona y reporte cada 7 días (idempotente), el conteo de personas
-- distintas sin límite de tiempo, deshacer, las cuentas habilitadas, los reportes cerrados o
-- eliminados, los permisos y que no cambian puntos, comentarios ni el estado del reporte.
create function pg_temp.exigir(ok boolean, mensaje text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception '%', mensaje; end if; end $$;

/** Indica si la consulta falla con el SQLSTATE pedido. */
create function pg_temp.rechaza(consulta text, codigo text) returns boolean language plpgsql as $$
begin
  execute consulta;
  return false;
exception when others then
  return sqlstate = codigo;
end $$;

insert into public.estados(id,nombre) values (1,'Pendiente'),(2,'Reparado'),(3,'Rechazado'),(4,'Tomado por la Defensoría') on conflict (id) do nothing;
insert into public.roles(id,nombre) values (2,'Ciudadano'),(4,'Operador') on conflict (id) do nothing;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
  ('10000000-0000-0000-0000-000000028501','igual-a@ejemplo.invalid',now(),false),
  ('10000000-0000-0000-0000-000000028502','igual-b@ejemplo.invalid',now(),false),
  ('10000000-0000-0000-0000-000000028503','igual-sin-confirmar@ejemplo.invalid',null,false),
  ('10000000-0000-0000-0000-000000028504',null,null,true),
  ('10000000-0000-0000-0000-000000028505','igual-operador@ejemplo.invalid',now(),false);
update public.profiles set rol_id = 4 where id = '10000000-0000-0000-0000-000000028505';

insert into public.reportes(id,usuario_id,titulo,lat,lon,estado_id,deleted_at) values
  (-928501,'10000000-0000-0000-0000-000000028501','Pendiente',-27.43,-55.94,1,null),
  (-928502,'10000000-0000-0000-0000-000000028501','Reparado',-27.43,-55.94,2,null),
  (-928503,'10000000-0000-0000-0000-000000028501','Rechazado',-27.43,-55.94,3,null),
  (-928504,'10000000-0000-0000-0000-000000028501','Eliminado',-27.43,-55.94,1,now()),
  (-928505,'10000000-0000-0000-0000-000000028501','Tomado',-27.43,-55.94,4,null);
create temp table puntos_antes as select id, puntos from public.profiles where id::text like '10000000-0000-0000-0000-0000000285%';

set local role service_role;

select pg_temp.exigir((select registrada and vecinos = 1 and disponible_desde > now() + interval '6 days 23 hours'
  from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501')), 'la primera verificación se registra y cuenta un vecino');
select pg_temp.exigir((select not registrada and vecinos = 1
  from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501')), 'repetir antes de 7 días no duplica');
select pg_temp.exigir((select vecinos = 2
  from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502')), 'otra persona suma un vecino');
select pg_temp.exigir((select registrada from public.registrar_sigue_igual(-928505,'10000000-0000-0000-0000-000000028502')),
  'un reporte tomado por la Defensoría sigue abierto');

-- Pasados los 7 días la misma persona puede volver a verificar: otra fila, el mismo vecino.
reset role;
update public.verificaciones_sigue_igual set created_at = now() - interval '7 days 1 minute'
  where reporte_id = -928501 and usuario_id = '10000000-0000-0000-0000-000000028501';
set local role service_role;
select pg_temp.exigir((select registrada and vecinos = 2
  from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501')), 'a los 7 días puede repetir sin sumar otro vecino');

-- Deshacer quita solo la verificación vigente: la anterior sigue contando.
select pg_temp.exigir((select deshecha and vecinos = 2
  from public.deshacer_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501')), 'deshacer quita la vigente y conserva la anterior');
select pg_temp.exigir((select not deshecha and vecinos = 2
  from public.deshacer_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501')), 'una verificación vieja no se deshace');
select pg_temp.exigir((select deshecha and vecinos = 1
  from public.deshacer_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502')), 'deshacer la única resta el vecino');

-- El conteo no excluye por antigüedad.
reset role;
update public.verificaciones_sigue_igual set created_at = now() - interval '3 years' where reporte_id = -928501;
set local role service_role;
select pg_temp.exigir((select vecinos = 1 and disponible_desde is null
  from public.estado_sigue_igual(array[-928501]::bigint[],'10000000-0000-0000-0000-000000028501')), 'una verificación de hace 3 años cuenta');
select pg_temp.exigir((select disponible_desde is not null
  from public.estado_sigue_igual(array[-928505]::bigint[],'10000000-0000-0000-0000-000000028502')), 'la vigente informa cuándo puede repetir');
select pg_temp.exigir((select vecinos = 1 and disponible_desde is null
  from public.estado_sigue_igual(array[-928505]::bigint[],null)), 'sin persona solo devuelve el conteo');
select pg_temp.exigir((select count(*) = 0 from public.estado_sigue_igual(array[-928504]::bigint[],null)), 'un eliminado no aparece');
select pg_temp.exigir((select vecinos = 0 from public.estado_sigue_igual(array[-928502]::bigint[],null)), 'sin verificaciones el conteo es 0');

-- Reportes cerrados, eliminados o inexistentes.
select pg_temp.exigir(pg_temp.rechaza(format('select public.%s(%s,%L)', f, r, '10000000-0000-0000-0000-000000028501'),'PSI01'),
  format('%s rechaza el reporte %s', f, r))
from unnest(array['registrar_sigue_igual','deshacer_sigue_igual']) f, unnest(array[-928502,-928503,-928504,-999999]) r;

-- Cuentas no habilitadas: sin confirmar, invitada y operador.
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(-928501,%L)', u),'PSI02'), 'cuenta no habilitada ' || u)
from unnest(array['10000000-0000-0000-0000-000000028503','10000000-0000-0000-0000-000000028504','10000000-0000-0000-0000-000000028505']) u;

reset role;

-- No toca puntos, comentarios ni estado.
select pg_temp.exigir(not exists(select 1 from public.profiles p join puntos_antes a using (id) where p.puntos is distinct from a.puntos), 'no cambia puntos');
select pg_temp.exigir(not exists(select 1 from public.comentarios_reporte where reporte_id between -928505 and -928501), 'no crea comentarios');
select pg_temp.exigir((select estado_id = 1 from public.reportes where id = -928501), 'no cambia el estado');

-- Permisos: ningún cliente lee la tabla ni ejecuta las funciones.
select pg_temp.exigir((select relrowsecurity from pg_class where oid = 'public.verificaciones_sigue_igual'::regclass), 'RLS activa');
select pg_temp.exigir(not has_table_privilege(r,'public.verificaciones_sigue_igual','select,insert,update,delete'), r || ' no accede a la tabla')
from unnest(array['anon','authenticated']) r;
select pg_temp.exigir(not has_sequence_privilege(r,'public.verificaciones_sigue_igual_id_seq','usage,select,update'), r || ' no usa la secuencia')
from unnest(array['anon','authenticated']) r;
select pg_temp.exigir(not has_function_privilege(r,f,'execute'), r || ' no ejecuta ' || f)
from unnest(array['anon','authenticated']) r,
     unnest(array['public.registrar_sigue_igual(bigint,uuid)','public.deshacer_sigue_igual(bigint,uuid)','public.estado_sigue_igual(bigint[],uuid)']) f;

-- Borrar la cuenta borra sus verificaciones.
delete from public.verificaciones_sigue_igual where reporte_id = -928501;
set local role service_role;
select public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502');
reset role;
delete from auth.users where id = '10000000-0000-0000-0000-000000028502';
select pg_temp.exigir(not exists(select 1 from public.verificaciones_sigue_igual where usuario_id = '10000000-0000-0000-0000-000000028502'), 'cascada al borrar la cuenta');
select 'OK sigue_igual';
