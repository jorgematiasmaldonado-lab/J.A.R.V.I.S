#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Abre una copia de seguridad cifrada
# Autor: Maldonado Jorge Matias
#
# Uso (en su PC, Git Bash): bash restaurar-copia.sh <copia.cms> <jarvis-copia-PRIVADA.pem> [carpeta]
# Pide la frase de la llave privada y deja los archivos SQL en la
# carpeta (por defecto ./copia-abierta). No toca ninguna base de datos:
# para volver a cargarla, siga docs/RECUPERACION.md.
# Ojo: lo abierto tiene sus datos sin cifrar. Bórrelo al terminar.
# =====================================================================
set -euo pipefail
archivo="$1"; privada="$2"; destino="${3:-copia-abierta}"

[[ -f "$archivo" ]] || { echo "✗ No encuentro $archivo"; exit 1; }
[[ -f "$privada" ]] || { echo "✗ No encuentro la llave privada $privada"; exit 1; }
[[ -e "$destino" ]] && { echo "✗ Ya existe $destino: elija otra carpeta."; exit 1; }

if [[ -z "${FRASE:-}" ]]; then read -rsp "Frase de la llave privada: " FRASE; echo; fi
export FRASE
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if ! openssl cms -decrypt -binary -inform DER -in "$archivo" -inkey "$privada" -passin env:FRASE -out "$tmp/copia.tar.gz" 2>/dev/null; then
  echo "✗ No se pudo abrir: la frase no es la correcta, la llave no es la de esta copia, o el archivo fue modificado."
  exit 1
fi
(umask 077; mkdir -p "$destino")
tar -C "$destino" -xzf "$tmp/copia.tar.gz"
echo "✓ Copia abierta en $destino:"
ls -la "$destino"
if [[ -f "$destino/claves-vault.sql" ]]; then
  echo
  echo "⚠ claves-vault.sql tiene la clave que cifra nombres y documentos y la firma de la app."
  echo "  Cárguela en el proyecto nuevo (docs/RECUPERACION.md) y BORRE la carpeta $destino al terminar."
else
  echo
  echo "Esta copia es anterior a la Fase 5: no trae las claves de Vault."
fi
