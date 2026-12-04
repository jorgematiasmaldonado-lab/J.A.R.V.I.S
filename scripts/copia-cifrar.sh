#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Empaqueta y cifra la copia de seguridad
# Autor: Maldonado Jorge Matias
#
# Uso: COPIA_CERTIFICADO="<pem>" bash scripts/copia-cifrar.sh <carpeta> <salida.cms>
# Cifra con la llave PÚBLICA (certificado) usando OpenSSL CMS con
# AES-256-GCM: solo la llave privada del dueño la puede abrir, y si
# alguien modifica el archivo, no se abre. Borra la carpeta sin cifrar.
# =====================================================================
set -euo pipefail
carpeta="$1"; salida="$2"

cert="${COPIA_CERTIFICADO:-}"
[[ -n "$cert" ]] || { echo "::error::Falta la variable COPIA_CERTIFICADO (README → Copia de seguridad)."; exit 1; }
if [[ "$cert" == *"PRIVATE KEY"* ]]; then
  echo "::error::COPIA_CERTIFICADO tiene una llave PRIVADA. Bórrela YA de GitHub, cree llaves nuevas y pegue solo el archivo jarvis-copia-publica.pem."
  exit 1
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
printf '%s\n' "$cert" > "$tmp/publica.pem"
openssl x509 -in "$tmp/publica.pem" -noout 2>/dev/null || { echo "::error::COPIA_CERTIFICADO no es un certificado válido (debe empezar con -----BEGIN CERTIFICATE-----)."; exit 1; }

tar -C "$carpeta" -czf "$tmp/copia.tar.gz" .
openssl cms -encrypt -binary -aes-256-gcm -in "$tmp/copia.tar.gz" -out "$salida" -outform DER -recip "$tmp/publica.pem"

# Comprobación: el archivo es un sobre autenticado para ESE certificado
info=$(openssl cms -cmsout -print -inform DER -in "$salida" | head -60)
grep -qi "authEnvelopedData\|id-smime-ct-authEnvelopedData" <<<"$info" || { echo "::error::El archivo cifrado no tiene el formato esperado."; exit 1; }
serie=$(openssl x509 -in "$tmp/publica.pem" -noout -serial | cut -d= -f2 | tr 'A-F' 'a-f')
grep -qi "$serie" <<<"$(tr -d ':' <<<"$info")" || { echo "::error::El archivo no quedó cifrado para COPIA_CERTIFICADO."; exit 1; }

rm -rf "$carpeta"
echo "✓ Copia cifrada: $(du -h "$salida" | cut -f1) (huella del certificado: $(openssl x509 -in "$tmp/publica.pem" -noout -fingerprint -sha256 | cut -d= -f2 | cut -c1-23)…)"
