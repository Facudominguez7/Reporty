#!/usr/bin/env bash
# Prueba el contacto privado del autor sin dejarlo aplicado en la base local: abre una transacción,
# aplica PostGIS y el mapa por zona si faltan, carga datos con el esquema anterior, aplica las dos
# migraciones con la escritura de la app anterior en el medio, ejecuta la prueba SQL y revierte.
# Necesita una base sin estas migraciones: las columnas viejas son parte de lo que se prueba.
set -euo pipefail
raiz="$(cd "$(dirname "$0")/../.." && pwd)"
contenedor="${SUPABASE_DB_CONTAINER:-supabase_db_Reporty}"
migraciones="$raiz/supabase/migrations"
pruebas="$raiz/supabase/tests"
emitir() { while IFS= read -r linea || [[ -n "$linea" ]]; do printf '%s\n' "$linea"; done < "$1"; }
consultar() { docker exec "$contenedor" psql -U postgres -d postgres -Atc "$1"; }
if [[ "$(consultar "select to_regclass('public.contactos_reporte') is not null")" == "t" ]]; then
  echo "La base local ya tiene la migración del contacto privado: esta prueba necesita el esquema anterior." >&2
  exit 1
fi
{
  printf 'begin;\n'
  if [[ "$(consultar "select exists(select 1 from information_schema.columns where table_schema='public' and table_name='reportes' and column_name='ubicacion')")" != "t" ]]; then
    emitir "$migraciones/20261124120000_postgis_ubicacion.sql"
  fi
  if [[ "$(consultar "select exists(select 1 from pg_proc where proname='reportes_en_zona')")" != "t" ]]; then
    emitir "$migraciones/20261124130000_mapa_por_zona.sql"
  fi
  emitir "$pruebas/contactos_reporte_datos_previos.sql"
  emitir "$migraciones/20261226160000_contactos_reporte.sql"
  emitir "$pruebas/contactos_reporte_transicion.sql"
  emitir "$migraciones/20261226160100_quitar_contacto_de_reportes.sql"
  emitir "$pruebas/contactos_reporte.sql"
  printf 'rollback;\n'
} | docker exec -i "$contenedor" psql -U postgres -d postgres -v ON_ERROR_STOP=1
