#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Defensa D2 · Ataques contra la base en un Postgres de PRUEBA
# Autor: Maldonado Jorge Matias
#
# Crea una base vacía «jarvis_prueba_d2», le pone lo mínimo de Supabase
# (supabase/tests/supabase_minimo.sql), aplica TODAS las migraciones en
# orden y corre supabase/tests/ataques.sql. Si un ataque funciona, falla.
#
# Necesita la extensión pgvector instalada en ese Postgres (en GitHub se
# instala el paquete del sistema). pg_cron y pg_net no: las imita el SQL
# mínimo y acá se saltea su «create extension».
#
# NUNCA usar con la base de Jarvis. Usa las variables PG* de siempre
# (PGHOST, PGPORT, PGUSER). Uso: bash scripts/probar-ataques.sh
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

BASE=jarvis_prueba_d2
export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"
psql_() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

psql_ -d postgres -c "drop database if exists $BASE" -c "create database $BASE"
export PGDATABASE=$BASE

psql_ -f supabase/tests/supabase_minimo.sql
for m in supabase/migrations/*.sql; do
  sed -E '/^create extension if not exists (pg_cron|pg_net)/d' "$m" | psql_ || { echo "FALLA: no se pudo aplicar $m"; exit 1; }
done
echo "✓ Todas las migraciones aplicadas ($(ls supabase/migrations/*.sql | wc -l))"

psql_ -o /dev/null -f supabase/tests/ataques.sql

psql_ -d postgres -c "drop database $BASE"
echo "✓ Defensa D2: ningún ataque contra la base funcionó"
