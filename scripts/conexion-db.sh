#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Arma la conexión a la base de Supabase para los workflows
# Autor: Maldonado Jorge Matias
#
# Lo usan los workflows "Backend" y "App Android" (entorno produccion).
# Entrada (variables de entorno):
#   PROJECT_REF            secret SUPABASE_PROJECT_REF (acepta el ref, la URL o la del panel)
#   SUPABASE_DB_PASSWORD   secret con la contraseña de la base
#   DB_CONEXION            variable SUPABASE_DB_CONEXION ("Session pooler", con [YOUR-PASSWORD])
# Salida (en $GITHUB_ENV): PROJECT_REF y DB_URL (oculta en los registros).
# =====================================================================
set -euo pipefail

ref=$(printf '%s' "${PROJECT_REF:-}" | tr -d '[:space:]' | tr 'A-Z' 'a-z' \
  | sed -E 's#^.*/project/([a-z]{20}).*$#\1#; s#^https?://##; s#\.supabase\.co.*$##')
if [[ ! "$ref" =~ ^[a-z]{20}$ ]]; then
  echo "::error::El secret SUPABASE_PROJECT_REF no es válido. Debe ser el identificador del proyecto: 20 letras minúsculas (las que aparecen en https://XXXXXXXXXXXXXXXXXXXX.supabase.co). Tiene ${#ref} caracteres."
  exit 1
fi
[[ -n "${SUPABASE_DB_PASSWORD:-}" ]] || { echo "::error::Falta el secret SUPABASE_DB_PASSWORD en el entorno produccion."; exit 1; }
echo "PROJECT_REF=$ref" >> "$GITHUB_ENV"

# Cadena de conexión: tiene que ser la del "Session pooler" (funciona por IPv4,
# que es lo que tienen los servidores de GitHub) y traer el marcador de contraseña
con=$(printf '%s' "${DB_CONEXION:-}" | tr -d '[:space:]')
[[ -n "$con" ]] || { echo "::error::Falta la variable SUPABASE_DB_CONEXION en el entorno produccion (Supabase → botón Connect → Session pooler)."; exit 1; }
# Supabase usa marcadores como [YOUR-PASSWORD] o [YOUR-DATABASE-PASSWORD]
if [[ "$con" =~ (\[YOUR[-_A-Z]*PASSWORD\]) ]]; then
  marcador="${BASH_REMATCH[1]}"
else
  echo "::error::SUPABASE_DB_CONEXION debe conservar el marcador de contraseña tal cual (por ejemplo [YOUR-PASSWORD]). Si pegó la contraseña ahí, bórrela de la variable y cámbiela en Supabase: las variables no son secretas."
  exit 1
fi
[[ "$con" == *"pooler.supabase.com"* ]] || { echo "::error::SUPABASE_DB_CONEXION tiene que ser la del 'Session pooler' (host …pooler.supabase.com)."; exit 1; }
[[ "$con" == *"postgres.$ref"* ]] || { echo "::error::SUPABASE_DB_CONEXION no corresponde al proyecto de SUPABASE_PROJECT_REF."; exit 1; }
# La contraseña se codifica para URL (puede tener símbolos) y se oculta de los registros
clave=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$SUPABASE_DB_PASSWORD")
url="${con/"$marcador"/$clave}"
echo "::add-mask::$clave"
echo "::add-mask::$url"
echo "DB_URL=$url" >> "$GITHUB_ENV"
echo "✓ Conexión a la base lista (proyecto ${ref:0:4}…)"
