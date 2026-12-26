-- Contacto del autor en una tabla privada (fase 2 de 2).
--
-- Aplicar solo cuando la versión publicada de la app ya escribe en public.contactos_reporte: las
-- anteriores fallan al avisar a un organismo si estas columnas no existen.

do $$
begin
  if exists (select 1 from public.reportes where email_contacto is not null or telefono_contacto is not null) then
    raise exception 'Quedan contactos en reportes: moverlos a contactos_reporte antes de borrar las columnas';
  end if;
end;
$$;

drop trigger redirigir_contacto_de_reporte on public.reportes;
drop function private.redirigir_contacto_de_reporte();

alter table public.reportes
  drop column email_contacto,
  drop column telefono_contacto;
