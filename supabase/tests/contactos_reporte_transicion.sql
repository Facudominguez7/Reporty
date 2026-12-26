-- Entre las dos migraciones sigue publicada la versión anterior de la app, que escribe el contacto en
-- reportes: la escritura no falla, el dato pasa a la tabla privada y anon nunca lo ve.
set local role service_role;
update public.reportes set email_contacto = 'primero@ejemplo.invalid', telefono_contacto = null where id = -940002;
update public.reportes set email_contacto = null, telefono_contacto = '3764 222222' where id = -940002;
reset role;
set local role anon;
do $$ begin
  if exists (select 1 from public.reportes where email_contacto is not null or telefono_contacto is not null) then
    raise exception 'anon lee contactos en reportes durante la transición';
  end if;
end $$;
reset role;
