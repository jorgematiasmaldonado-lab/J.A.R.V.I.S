#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Firma el APK de Android con la firma guardada en Supabase Vault
# Autor: Maldonado Jorge Matias
#
# Uso (workflow "App Android", entorno produccion):
#   DB_URL=… bash scripts/firmar-apk.sh <apk-sin-firmar> <apk-firmado>
#
# - La firma (un archivo PKCS12 y su contraseña) vive SOLO en Supabase
#   Vault, cifrada. Nunca en el repositorio, ni en el chat, ni en el APK.
# - La primera vez no existe: se genera acá (RSA 4096, 100 años) y se
#   guarda en Vault. Desde entonces se usa siempre la misma, así cada
#   versión nueva se instala ENCIMA de la anterior sin perder la sesión.
# - El archivo de la firma se borra del servidor de GitHub al terminar.
# =====================================================================
set -euo pipefail

ENTRADA="$1"
SALIDA="$2"
NOMBRE="jarvis_firma_android"
[[ -n "${DB_URL:-}" ]] || { echo "::error::Falta DB_URL (conexión a la base)."; exit 1; }
[[ -f "$ENTRADA" ]] || { echo "::error::No encuentro el APK sin firmar: $ENTRADA"; exit 1; }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
KS="$TMP/firma.p12"

leer() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 -At -c \
    "select decrypted_secret from vault.decrypted_secrets where name = '$NOMBRE' limit 1"
}

datos=$(leer)
if [[ -z "$datos" ]]; then
  echo "Primera vez: genero la firma de la app y la guardo en Supabase Vault…"
  clave=$(openssl rand -hex 32)
  echo "::add-mask::$clave"
  keytool -genkeypair -keystore "$KS" -storetype PKCS12 -alias jarvis \
    -keyalg RSA -keysize 4096 -validity 36500 \
    -storepass "$clave" -keypass "$clave" \
    -dname "CN=J.A.R.V.I.S., O=JMM Gestiones y Tecnologia, C=AR" >/dev/null 2>&1
  contenido=$(python3 -c 'import base64, json, sys; print(json.dumps({"clave": sys.argv[1], "p12": base64.b64encode(open(sys.argv[2], "rb").read()).decode()}))' "$clave" "$KS")
  # Si otra ejecución la creó al mismo tiempo, falla por nombre repetido y se usa la existente
  # (el contenido va por variable de entorno, no en la línea de comandos)
  JARVIS_CONTENIDO="$contenido" psql "$DB_URL" -v ON_ERROR_STOP=1 -q >/dev/null 2>&1 <<SQL || echo "La firma ya existía: uso la guardada."
\\getenv contenido JARVIS_CONTENIDO
select vault.create_secret(:'contenido', '$NOMBRE', 'Firma de la app de Android de Jarvis. NO BORRAR: sin ella las actualizaciones no se instalan encima.');
SQL
  unset contenido
  rm -f "$KS"
  datos=$(leer)
  [[ -n "$datos" ]] || { echo "::error::No pude guardar ni leer la firma en Supabase Vault."; exit 1; }
fi

clave=$(printf '%s' "$datos" | python3 -c 'import json, sys; print(json.load(sys.stdin)["clave"])')
echo "::add-mask::$clave"
printf '%s' "$datos" | python3 -c 'import base64, json, sys; sys.stdout.buffer.write(base64.b64decode(json.load(sys.stdin)["p12"]))' > "$KS"
unset datos

# Herramientas oficiales de Android que ya trae el servidor de GitHub
BT="${ANDROID_HOME:-$ANDROID_SDK_ROOT}/build-tools/$(ls "${ANDROID_HOME:-$ANDROID_SDK_ROOT}/build-tools" | sort -V | tail -1)"
"$BT/zipalign" -P 16 -f 4 "$ENTRADA" "$TMP/alineado.apk" 2>/dev/null || "$BT/zipalign" -p -f 4 "$ENTRADA" "$TMP/alineado.apk"
JARVIS_FIRMA_CLAVE="$clave" "$BT/apksigner" sign --ks "$KS" --ks-type PKCS12 --ks-key-alias jarvis \
  --ks-pass env:JARVIS_FIRMA_CLAVE --key-pass env:JARVIS_FIRMA_CLAVE --out "$SALIDA" "$TMP/alineado.apk"
"$BT/apksigner" verify "$SALIDA"
# La huella del certificado es pública (sirve para comprobar que el APK es el original)
huella=$("$BT/apksigner" verify --print-certs "$SALIDA" | grep -m1 "SHA-256 digest" | sed 's/.*: //')
echo "✓ APK firmado. Huella SHA-256 del certificado: $huella"
echo "HUELLA_CERTIFICADO=$huella" >> "${GITHUB_ENV:-/dev/null}"
