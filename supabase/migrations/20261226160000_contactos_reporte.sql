-- Contacto del autor en una tabla privada (fase 1 de 2).
--
-- El email y el teléfono que el autor deja al avisar a un organismo vivían en public.reportes, que es de
-- lectura pública: la política RLS filtra filas, no columnas. Pasan a una tabla que solo usa service_role.
-- No se usan permisos por columna porque public.reportes_en_zona devuelve «setof reportes» con los
-- permisos de quien llama y dejaría de funcionar para el público.
--
-- La versión de la app publicada al aplicar esta fase todavía escribe en las columnas viejas. Un trigger
-- transitorio lleva ese dato a la tabla nueva y deja las columnas vacías. La fase 2
-- (20261226160100_quitar_contacto_de_reportes.sql) se aplica después del deploy y quita ambas cosas.

create table public.contactos_reporte (
  reporte_id bigint primary key references public.reportes (id) on delete cascade,
  email text,
  telefono text check (telefono is null or length(telefono) between 6 and 40)
);

comment on table public.contactos_reporte is
  'Contacto que el autor dejó al avisar a la institución (mínimo email o teléfono, regla validada en la app). Dato personal: solo service_role lo lee y lo escribe. Viaja en el aviso al organismo y nunca se muestra al público.';

alter table public.contactos_reporte enable row level security;
revoke all on table public.contactos_reporte from public, anon, authenticated;
grant select, insert, update, delete on table public.contactos_reporte to service_role;

-- El trigger va antes de la copia: toma un bloqueo que impide escrituras de la app hasta el commit.
create function private.redirigir_contacto_de_reporte()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.contactos_reporte (reporte_id, email, telefono)
  values (new.id, new.email_contacto, new.telefono_contacto)
  on conflict (reporte_id) do update set email = excluded.email, telefono = excluded.telefono;
  new.email_contacto := null;
  new.telefono_contacto := null;
  return new;
end;
$$;

comment on function private.redirigir_contacto_de_reporte() is
  'Transitoria: lleva a contactos_reporte el contacto que la versión anterior de la app escribe en reportes y vacía las columnas públicas. La elimina la fase 2.';

revoke all on function private.redirigir_contacto_de_reporte() from public, anon, authenticated;

create trigger redirigir_contacto_de_reporte
  before update of email_contacto, telefono_contacto on public.reportes
  for each row
  when (new.email_contacto is not null or new.telefono_contacto is not null)
  execute function private.redirigir_contacto_de_reporte();

-- Mueve los contactos ya cargados: la actualización dispara la misma redirección.
update public.reportes
set email_contacto = email_contacto
where email_contacto is not null or telefono_contacto is not null;
