#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Crea las dos llaves de la copia de seguridad
# Autor: Maldonado Jorge Matias
#
# Se corre UNA VEZ, en su PC (Git Bash en Windows, o cualquier terminal
# con OpenSSL). Crea en la carpeta actual:
#   jarvis-copia-PRIVADA.pem  la que ABRE las copias. Protegida con una
#                             frase. Guárdela en un pendrive y/o en su
#                             gestor de contraseñas. NUNCA la suba a
#                             GitHub, a Supabase ni al chat.
#   jarvis-copia-publica.pem  la que solo CIERRA (cifra). No es secreta:
#                             se pega en GitHub como variable.
# Si pierde la privada o la frase, las copias no se pueden abrir.
# =====================================================================
set -euo pipefail

PRIVADA="jarvis-copia-PRIVADA.pem"
PUBLICA="jarvis-copia-publica.pem"

command -v openssl >/dev/null || { echo "✗ No encuentro OpenSSL. En Windows, use Git Bash (viene con Git)."; exit 1; }
[[ -e "$PRIVADA" ]] && { echo "✗ Ya existe $PRIVADA en esta carpeta. No la piso: muévala o bórrela si de verdad quiere otra."; exit 1; }

echo "Elija una FRASE para proteger la llave privada (mínimo 12 caracteres)."
echo "Anótela junto a la llave: sin ella, las copias no se pueden abrir."
read -rsp "Frase: " FRASE; echo
read -rsp "Repita la frase: " FRASE2; echo
[[ "$FRASE" == "$FRASE2" ]] || { echo "✗ Las frases no coinciden."; exit 1; }
[[ ${#FRASE} -ge 12 ]] || { echo "✗ La frase es muy corta."; exit 1; }
export FRASE

# Certificado autofirmado (RSA 4096, 100 años): solo sirve para cifrar las copias
openssl req -x509 -newkey rsa:4096 -sha256 -days 36500 -subj "/CN=JARVIS copia de seguridad" \
  -keyout "$PRIVADA" -out "$PUBLICA" -passout env:FRASE 2>/dev/null
chmod 600 "$PRIVADA" 2>/dev/null || true

# Prueba completa: cifrar con la pública y abrir con la privada + frase
prueba=$(mktemp -d)
echo "prueba de J.A.R.V.I.S." > "$prueba/a.txt"
openssl cms -encrypt -binary -aes-256-gcm -in "$prueba/a.txt" -out "$prueba/a.cms" -outform DER -recip "$PUBLICA"
openssl cms -decrypt -binary -inform DER -in "$prueba/a.cms" -inkey "$PRIVADA" -passin env:FRASE -out "$prueba/b.txt"
cmp -s "$prueba/a.txt" "$prueba/b.txt" || { echo "✗ La prueba de cifrado falló."; rm -rf "$prueba"; exit 1; }
rm -rf "$prueba"
unset FRASE FRASE2

echo
echo "✓ Llaves creadas y probadas."
echo
echo "1) GUARDE $PRIVADA y su frase en un lugar seguro (pendrive, gestor de contraseñas)."
echo "2) En GitHub → Settings → Environments → copias → Environment variables → Add variable:"
echo "     Nombre: COPIA_CERTIFICADO"
echo "     Valor:  TODO el contenido de abajo (de BEGIN a END, incluidas esas líneas)"
echo
cat "$PUBLICA"
