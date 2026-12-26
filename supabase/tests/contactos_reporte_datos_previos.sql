-- Datos que existen antes de aplicar las migraciones del contacto privado (los usa
-- scripts/local-supabase/test-contactos-reporte.sh): tres reportes y un contacto en las columnas viejas.
insert into public.estados(id, nombre) values (1, 'Pendiente') on conflict (id) do nothing;
insert into public.categorias(id, nombre) values (1, 'Bache') on conflict (id) do nothing;
insert into auth.users(id, email) values ('10000000-0000-0000-0000-000000040001', 'contactos@ejemplo.invalid');
insert into public.reportes(id, usuario_id, titulo, lat, lon, estado_id, categoria_id)
select id, '10000000-0000-0000-0000-000000040001', 'Contacto', -27.4313728, -55.9460344, 1, 1
from unnest(array[-940001, -940002, -940003]) id;
update public.reportes set email_contacto = 'previo@ejemplo.invalid', telefono_contacto = '3764 111111' where id = -940001;
