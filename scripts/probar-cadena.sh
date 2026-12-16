#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Prueba la Defensa D1 en un Postgres de PRUEBA
# Autor: Maldonado Jorge Matias
#
# Crea una base vacía «jarvis_prueba_d1», le pone lo mínimo de Supabase
# (roles, auth.users, auth.uid, es_dueno), crea la tabla «actividad» tal
# como la define la migración de la Fase 0, carga filas viejas, aplica la
# migración de la D1 y corre supabase/tests/cadena_actividad.sql.
# Al final prueba escrituras simultáneas: la cadena no se puede bifurcar.
#
# NUNCA usar con la base de Jarvis. Usa las variables PG* de siempre
# (PGHOST, PGPORT, PGUSER). En GitHub corre con el Postgres que ya trae
# el servidor de Actions. Uso: bash scripts/probar-cadena.sh
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

BASE=jarvis_prueba_d1
MIGRACION=$(ls supabase/migrations/*_defensa_d1_cadena.sql)
psql_() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

psql_ -d postgres -c "drop database if exists $BASE" -c "create database $BASE"
export PGDATABASE=$BASE

# Lo mínimo de Supabase
psql_ <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function public.es_dueno() returns boolean language sql stable as $$ select true $$;
grant usage on schema auth to authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
insert into auth.users values ('00000000-0000-0000-0000-000000000001');
SQL

# La tabla «actividad» tal cual la crea la Fase 0, con sus permisos
{ awk '/^create table public.actividad \(/,/^\);/' supabase/migrations/20261127000000_fase0_base.sql
  echo "alter table public.actividad enable row level security;"
  echo "grant select on public.actividad to authenticated;"
  echo "grant select, insert on public.actividad to service_role;"
} | psql_

# Filas viejas, de antes de la D1
psql_ <<'SQL'
insert into public.actividad (user_id, tipo, herramienta, resultado, ok, canal, creado) values
  ('00000000-0000-0000-0000-000000000001', 'chat', null, '{"texto": "hola"}', true, 'web', now() - interval '3 days'),
  (null, 'acceso_denegado', null, null, false, 'web', now() - interval '2 days'),
  ('00000000-0000-0000-0000-000000000001', 'herramienta', 'clima', '{"c": 21.5}', true, 'telegram', now() - interval '1 day');
SQL

psql_ -f "$MIGRACION"
# La migración tiene que poder aplicarse dos veces sin romper nada
psql_ -f "$MIGRACION"
psql_ -f supabase/tests/cadena_actividad.sql

# Escrituras simultáneas: 4 conexiones agregan 50 filas cada una
for i in 1 2 3 4; do
  psql_ -c "set role service_role;" -c "do \$\$ begin for k in 1..50 loop insert into public.actividad (tipo, canal) values ('chat', 'p$i'); end loop; end \$\$" &
done
wait
res=$(psql -X -At -c "select public.verificar_cadena_actividad()")
echo "$res" | grep -q '"ok": true' || { echo "FALLA: escrituras simultáneas rompieron la cadena: $res"; exit 1; }
echo "$res" | grep -q '"filas": 206' || { echo "FALLA: faltan filas después de las escrituras simultáneas: $res"; exit 1; }
echo "✓ 200 escrituras simultáneas: la cadena sigue íntegra"

psql_ -d postgres -c "drop database $BASE"
echo "✓ Defensa D1: todas las pruebas de la cadena pasaron"
