#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Verifica las librerías alojadas en la web (web/vendor)
# Autor: Maldonado Jorge Matias
#
# Descarga el paquete OFICIAL de npm con la versión fija y compara byte
# por byte cada archivo que publicamos. Si alguien cambió un archivo,
# falla. Uso: bash scripts/verificar-librerias.sh
# =====================================================================
set -euo pipefail

# paquete@versión  carpeta-en-web/vendor  archivos (ruta dentro del paquete)
LIBRERIAS=(
  "pdfjs-dist@6.5.438 pdfjs-6.5.438 build/pdf.min.mjs build/pdf.worker.min.mjs LICENSE"
  "@supabase/supabase-js@2.118.0 supabase-js-2.118.0 dist/umd/supabase.js LICENSE"
  "@tailwindcss/browser@4.3.4 tailwind-browser-4.3.4 dist/index.global.js LICENSE"
  "three@0.187.0 three-0.187.0 build/three.module.js build/three.core.js LICENSE"
)

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
FALLAS=0
for linea in "${LIBRERIAS[@]}"; do
  read -r paquete carpeta archivos <<<"$linea"
  (cd "$TMP" && npm pack "$paquete" --silent >/dev/null && mkdir -p "$carpeta" && tar xzf ./*.tgz -C "$carpeta" && rm -f ./*.tgz)
  for a in $archivos; do
    local_="web/vendor/$carpeta/$(basename "$a")"
    if cmp -s "$local_" "$TMP/$carpeta/package/$a"; then
      echo "✓ $paquete · $(basename "$a") idéntico al oficial (sha384-$(openssl dgst -sha384 -binary "$local_" | base64))"
    else
      echo "✗ $paquete · $(basename "$a") NO coincide con el paquete oficial"; FALLAS=1
    fi
  done
done
exit $FALLAS
