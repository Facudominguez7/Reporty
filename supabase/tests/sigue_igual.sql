-- Contrato transaccional de «Sigue igual» (#285); el ejecutor abre y revierte la transacción.
-- Cubre: una verificación por persona y reporte cada 7 días (idempotente), el conteo de personas
-- distintas sin límite de tiempo, deshacer, las cuentas habilitadas, los reportes cerrados o
-- eliminados, los permisos, el voto sin cuenta por dispositivo, los puntos y que no cambian
-- comentarios ni el estado del reporte.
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
  from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501',null,null,'igual')), 'la primera verificación se registra y cuenta un vecino');
select pg_temp.exigir((select not registrada and vecinos = 1
  from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501',null,null,'igual')), 'repetir antes de 7 días no duplica');
select pg_temp.exigir((select vecinos = 2
  from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',null,null,'igual')), 'otra persona suma un vecino');
select pg_temp.exigir((select registrada from public.registrar_sigue_igual(-928505,'10000000-0000-0000-0000-000000028502',null,null,'igual')),
  'un reporte tomado por la Defensoría sigue abierto');

-- Pasados los 7 días la misma persona puede volver a verificar: otra fila, el mismo vecino.
reset role;
update public.verificaciones_sigue_igual set created_at = now() - interval '7 days 1 minute'
  where reporte_id = -928501 and usuario_id = '10000000-0000-0000-0000-000000028501';
set local role service_role;
select pg_temp.exigir((select registrada and vecinos = 2
  from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501',null,null,'igual')), 'a los 7 días puede repetir sin sumar otro vecino');

-- Deshacer quita solo la verificación vigente: la anterior sigue contando.
select pg_temp.exigir((select deshecha and vecinos = 2
  from public.deshacer_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501',null)), 'deshacer quita la vigente y conserva la anterior');
select pg_temp.exigir((select not deshecha and vecinos = 2
  from public.deshacer_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501',null)), 'una verificación vieja no se deshace');
select pg_temp.exigir((select deshecha and vecinos = 1
  from public.deshacer_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',null)), 'deshacer la única resta el vecino');

-- El conteo no excluye por antigüedad.
reset role;
update public.verificaciones_sigue_igual set created_at = now() - interval '3 years' where reporte_id = -928501;
set local role service_role;
select pg_temp.exigir((select vecinos = 1 and disponible_desde is null
  from public.estado_sigue_igual(array[-928501]::bigint[],'10000000-0000-0000-0000-000000028501',null)), 'una verificación de hace 3 años cuenta');
select pg_temp.exigir((select disponible_desde is not null
  from public.estado_sigue_igual(array[-928505]::bigint[],'10000000-0000-0000-0000-000000028502',null)), 'la vigente informa cuándo puede repetir');
select pg_temp.exigir((select vecinos = 1 and disponible_desde is null
  from public.estado_sigue_igual(array[-928505]::bigint[],null,null)), 'sin persona solo devuelve el conteo');
select pg_temp.exigir((select count(*) = 0 from public.estado_sigue_igual(array[-928504]::bigint[],null,null)), 'un eliminado no aparece');
select pg_temp.exigir((select vecinos = 0 from public.estado_sigue_igual(array[-928502]::bigint[],null,null)), 'sin verificaciones el conteo es 0');

-- Reportes cerrados, eliminados o inexistentes.
select pg_temp.exigir(pg_temp.rechaza(format('select public.%s(%s,%L,null%s)', f, r, '10000000-0000-0000-0000-000000028501', case f when 'registrar_sigue_igual' then ',null,''igual''' else '' end),'PSI01'),
  format('%s rechaza el reporte %s', f, r))
from unnest(array['registrar_sigue_igual','deshacer_sigue_igual']) f, unnest(array[-928502,-928503,-928504,-999999]) r;

-- Cuentas no habilitadas: sin confirmar, invitada y operador.
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(-928501,%L,null,null,''igual'')', u),'PSI02'), 'cuenta no habilitada ' || u)
from unnest(array['10000000-0000-0000-0000-000000028503','10000000-0000-0000-0000-000000028504','10000000-0000-0000-0000-000000028505']) u;

reset role;

-- Puntos: A solo verificó reportes propios; B ganó 2 (dos ajenos) y deshizo uno.
select pg_temp.exigir((select p.puntos - a.puntos = 0 from public.profiles p join puntos_antes a using (id) where id = '10000000-0000-0000-0000-000000028501'), 'el reporte propio no da puntos');
select pg_temp.exigir((select p.puntos - a.puntos = 1 from public.profiles p join puntos_antes a using (id) where id = '10000000-0000-0000-0000-000000028502'), 'una verificación ajena vigente vale 1 punto y deshacer lo resta');
set local role service_role;
select pg_temp.exigir((select registrada and puntos = 1 from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',null,null,'igual')), 'informa el punto');
select pg_temp.exigir((select not registrada and puntos = 0 from public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',null,null,'igual')), 'repetir no da puntos');
reset role;
select pg_temp.exigir((select p.puntos - a.puntos = 2 from public.profiles p join puntos_antes a using (id) where id = '10000000-0000-0000-0000-000000028502'), 'el punto se acredita una sola vez');
delete from public.verificaciones_sigue_igual where reporte_id = -928501;

-- Sin cuenta: cuenta por dispositivo, una vez cada 7 días, y no da puntos.
create temp table sin_cuenta as select repeat('a',64) d1, repeat('b',64) d2, repeat('c',64) red, repeat('d',64) otra_red;
grant select on sin_cuenta to service_role;
set local role service_role;
select pg_temp.exigir((select registrada and vecinos = 1 and puntos = 0 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,red,'igual')), 'sin cuenta se registra sin puntos');
select pg_temp.exigir((select not registrada and vecinos = 1 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,otra_red,'igual')), 'el mismo dispositivo no duplica aunque cambie de red');
select pg_temp.exigir((select vecinos = 2 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d2,red,'igual')), 'otro dispositivo de la misma red suma');
select pg_temp.exigir((select disponible_desde is not null from sin_cuenta, public.estado_sigue_igual(array[-928501]::bigint[],null,d1)), 'el dispositivo ve su verificación');
select pg_temp.exigir((select deshecha and vecinos = 1 from sin_cuenta, public.deshacer_sigue_igual(-928501,null,d2)), 'el dispositivo deshace solo la suya');
-- El dispositivo ingresa y verifica con su cuenta: es el mismo vecino y no gana puntos por lo ya hecho.
select pg_temp.exigir((select disponible_desde is not null from sin_cuenta, public.estado_sigue_igual(array[-928501]::bigint[],'10000000-0000-0000-0000-000000028502',d1)), 'al ingresar ve lo que verificó sin cuenta');
select pg_temp.exigir((select not registrada and vecinos = 1 and puntos = 0 from sin_cuenta, public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',d1,red,'igual')), 'lo verificado sin cuenta pasa a la cuenta');
select pg_temp.exigir((select disponible_desde is not null and not deshacible from sin_cuenta, public.estado_sigue_igual(array[-928501]::bigint[],null,d1)), 'sin sesión ya no puede deshacerla');
select pg_temp.exigir((select red is null and puntos = 0 from public.verificaciones_sigue_igual where reporte_id = -928501 and usuario_id = '10000000-0000-0000-0000-000000028502'), 'la cuenta no conserva la red');
select pg_temp.exigir(pg_temp.rechaza('select public.registrar_sigue_igual(-928501,null,null,null,''igual'')','PSI02'), 'alguien tiene que verificar');
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(-928501,null,%L,null,''igual'')', d2),'PSI02'), 'sin cuenta exige la red') from sin_cuenta;
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(-928501,null,%L,%L,''igual'')', 'cualquiera', red),'23514'), 'el dispositivo es un hash') from sin_cuenta;
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(%s,null,%L,%L,''igual'')', r, d1, red),'PSI01'), 'sin cuenta rechaza el reporte ' || r) from sin_cuenta, unnest(array[-928502,-928503,-928504]) r;
-- Al revés: con cuenta, cierra sesión y verifica sin ella en el mismo dispositivo. Sigue siendo un vecino.
reset role; delete from public.verificaciones_sigue_igual where reporte_id = -928501; set local role service_role;
select pg_temp.exigir((select registrada and vecinos = 1 and deshacible from sin_cuenta, public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',d1,red,'igual')), 'con cuenta se registra con su dispositivo');
select pg_temp.exigir((select disponible_desde is not null and not deshacible from sin_cuenta, public.estado_sigue_igual(array[-928501]::bigint[],null,d1)), 'sin sesión el dispositivo ve que ya verificó y no puede deshacerlo');
select pg_temp.exigir((select not registrada and vecinos = 1 and not deshacible from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,red,'igual')), 'sin sesión no suma otro vecino');
select pg_temp.exigir((select not deshecha and vecinos = 1 from sin_cuenta, public.deshacer_sigue_igual(-928501,null,d1)), 'sin sesión no deshace lo de la cuenta');
select pg_temp.exigir((select disponible_desde is null and deshacible from sin_cuenta, public.estado_sigue_igual(array[-928501]::bigint[],'10000000-0000-0000-0000-000000028501',d1)), 'otra cuenta del mismo dispositivo no hereda');
select pg_temp.exigir((select registrada and vecinos = 2 from sin_cuenta, public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028501',d1,red,'igual')), 'otra cuenta del mismo dispositivo es otro vecino');
-- Pasados los 7 días puede repetir sin sesión, pero no es un vecino nuevo; y al ingresar tampoco.
reset role; update public.verificaciones_sigue_igual set created_at = now() - interval '8 days' where reporte_id = -928501; set local role service_role;
select pg_temp.exigir((select registrada and vecinos = 2 and deshacible from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,red,'igual')), 'a los 7 días repite sin sesión y no suma');
select pg_temp.exigir((select not registrada and vecinos = 2 from sin_cuenta, public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',d1,red,'igual')), 'al ingresar lo absorbe sin sumar');
select pg_temp.exigir((select vecinos = 3 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d2,red,'igual')), 'otro dispositivo sí suma');
reset role; delete from public.verificaciones_sigue_igual where reporte_id = -928501; set local role service_role;
-- «Está reparado» sin cuenta: una opinión por vecino, no cierra ni da puntos, y se puede cambiar.
select pg_temp.exigir((select registrada and vecinos = 0 and reparados = 1 and opinion = 'reparado' and puntos = 0
  from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,red,'reparado')), 'sin cuenta avisa que está reparado');
select pg_temp.exigir((select not registrada and reparados = 1 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,red,'reparado')), 'repetir el aviso no duplica');
select pg_temp.exigir((select registrada and vecinos = 1 and reparados = 0 and opinion = 'igual' from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,red,'igual')), 'cambia de opinión sin contar en los dos');
select pg_temp.exigir((select vecinos = 1 and reparados = 1 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d2,red,'reparado')), 'otro vecino opina distinto');
select pg_temp.exigir((select opinion = 'reparado' and vecinos = 1 and reparados = 1 and deshacible from sin_cuenta, public.estado_sigue_igual(array[-928501]::bigint[],null,d2)), 'cada uno ve su opinión');
select pg_temp.exigir((select opinion is null and vecinos = 1 and reparados = 1 from public.estado_sigue_igual(array[-928501]::bigint[],null,null)), 'sin dispositivo solo las cantidades');
select pg_temp.exigir((select deshecha and vecinos = 1 and reparados = 0 from sin_cuenta, public.deshacer_sigue_igual(-928501,null,d2)), 'deshacer quita el aviso');
select pg_temp.exigir((select estado_id = 1 from public.reportes where id = -928501), 'el aviso no cierra el reporte');
select pg_temp.exigir(pg_temp.rechaza($q$select public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',null,null,'reparado')$q$,'PSI04'), 'con cuenta se informa con foto');
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(%s,null,%L,%L,%L)', r, d1, red, 'reparado'),'PSI01'), 'solo un Pendiente acepta el aviso: ' || r) from sin_cuenta, unnest(array[-928502,-928503,-928504,-928505]) r;
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(-928501,null,%L,%L,%L)', d1, red, o),'22023'), 'opinión inválida') from sin_cuenta, unnest(array['otra',null]) o;
-- Pasados 7 días opina de nuevo: vale la última, y deshacerla devuelve la anterior.
reset role; update public.verificaciones_sigue_igual set created_at = now() - interval '8 days' where reporte_id = -928501; set local role service_role;
select pg_temp.exigir((select vecinos = 0 and reparados = 1 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,red,'reparado')), 'vale la última opinión');
select pg_temp.exigir((select vecinos = 1 and reparados = 0 from sin_cuenta, public.deshacer_sigue_igual(-928501,null,d1)), 'deshacer devuelve la anterior');
-- Avisa sin cuenta, ingresa y dice que sigue igual: cambia la misma opinión y no gana el punto.
select pg_temp.exigir((select reparados = 1 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d2,red,'reparado')), 'aviso previo');
select pg_temp.exigir((select registrada and vecinos = 2 and reparados = 0 and puntos = 0 from sin_cuenta, public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',d2,red,'igual')), 'la cuenta cambia el aviso de su dispositivo');
-- Sin sesión no cambia la opinión vigente de la cuenta.
select pg_temp.exigir((select not registrada and opinion = 'igual' and reparados = 0 and not deshacible from sin_cuenta, public.registrar_sigue_igual(-928501,null,d2,red,'reparado')), 'sin sesión no cambia la opinión de la cuenta');
-- Vencida, el mismo dispositivo opina por ese vecino: no es otro.
reset role; update public.verificaciones_sigue_igual set created_at = now() - interval '9 days' where reporte_id = -928501 and dispositivo = (select d2 from sin_cuenta); set local role service_role;
select pg_temp.exigir((select registrada and vecinos = 1 and reparados = 1 from sin_cuenta, public.registrar_sigue_igual(-928501,null,d2,red,'reparado')), 'vencida, actualiza la opinión del mismo vecino');
-- La cuenta opinó hace más de 7 días en d1 y hoy en d2: d1 sin sesión no pisa su opinión vigente.
reset role; delete from public.verificaciones_sigue_igual where reporte_id = -928501; set local role service_role;
select public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',d1,red,'igual') from sin_cuenta;
reset role; update public.verificaciones_sigue_igual set created_at = now() - interval '8 days' where reporte_id = -928501; set local role service_role;
select public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',d2,red,'igual') from sin_cuenta;
select pg_temp.exigir((select not registrada and vecinos = 1 and reparados = 0 and opinion = 'igual' and not deshacible from sin_cuenta, public.registrar_sigue_igual(-928501,null,d1,red,'reparado')), 'sin sesión no pisa la opinión vigente de la cuenta en otro dispositivo');
-- Con una foto en verificación no se avisa sin foto, y solo esa foto pública se informa.
reset role;
insert into public.evidencias_reparacion (reporte_id, autor_id, comentario, estado)
  values (-928501,'10000000-0000-0000-0000-000000028502','Arreglado','informada');
set local role service_role;
select pg_temp.exigir((select not foto_en_verificacion from public.estado_sigue_igual(array[-928501]::bigint[],null,null)), 'una foto sin moderar no se revela');
reset role; update public.evidencias_reparacion set estado = 'en_verificacion', publicada_at = now() where reporte_id = -928501; set local role service_role;
select pg_temp.exigir((select foto_en_verificacion from public.estado_sigue_igual(array[-928501]::bigint[],null,null)), 'la foto en verificación se informa');
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(-928501,null,%L,%L,%L)', repeat('9',64), red, 'reparado'),'PSI01'), 'con foto en verificación no se avisa') from sin_cuenta;
reset role; delete from public.evidencias_reparacion where reporte_id = -928501; set local role service_role;
reset role; delete from public.verificaciones_sigue_igual where reporte_id = -928501; set local role service_role;
-- Tope: 30 por red y hora; una red de hace más de un día se borra.
reset role;
insert into public.verificaciones_sigue_igual(reporte_id,dispositivo,red) select -928505, md5(n::text) || md5(n::text), repeat('e',64) from generate_series(1,30) n;
insert into public.verificaciones_sigue_igual(reporte_id,dispositivo,red,created_at) values (-928505, repeat('f',64), repeat('f',64), now() - interval '25 hours');
set local role service_role;
select pg_temp.exigir(pg_temp.rechaza(format('select public.registrar_sigue_igual(-928501,null,%L,%L,''igual'')', d2, repeat('e',64)),'PSI03'), 'tope por red') from sin_cuenta;
select pg_temp.exigir((select registrada from sin_cuenta, public.registrar_sigue_igual(-928501,null,d2,otra_red,'igual')), 'otra red no está limitada');
reset role;
select pg_temp.exigir((select red is null from public.verificaciones_sigue_igual where dispositivo = repeat('f',64)), 'la red se borra al día');
delete from public.verificaciones_sigue_igual where reporte_id = -928501;

-- No toca comentarios ni estado.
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
     unnest(array['public.registrar_sigue_igual(bigint,uuid,text,text,text)','public.deshacer_sigue_igual(bigint,uuid,text)','public.estado_sigue_igual(bigint[],uuid,text)']) f;

-- Borrar la cuenta borra sus verificaciones.
delete from public.verificaciones_sigue_igual where reporte_id = -928501;
set local role service_role;
select public.registrar_sigue_igual(-928501,'10000000-0000-0000-0000-000000028502',null,null,'igual');
reset role;
delete from auth.users where id = '10000000-0000-0000-0000-000000028502';
select pg_temp.exigir(not exists(select 1 from public.verificaciones_sigue_igual where usuario_id = '10000000-0000-0000-0000-000000028502'), 'cascada al borrar la cuenta');
select 'OK sigue_igual';
