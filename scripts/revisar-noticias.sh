#!/usr/bin/env bash
# =====================================================================
# J.A.R.V.I.S. · Revisa que las fuentes de noticias (RSS) respondan
# Autor: Maldonado Jorge Matias
#
# Lee supabase/functions/_compartido/fuentes-noticias.json y prueba cada
# canal: que responda, que sea RSS/Atom y que tenga titulares. Lo corre
# GitHub Actions en cada cambio de la lista y una vez por semana.
# Falla solo si anda menos de la mitad (Jarvis saltea las que fallen).
# Uso: bash scripts/revisar-noticias.sh
# =====================================================================
set -uo pipefail

LISTA="supabase/functions/_compartido/fuentes-noticias.json"
UA="Mozilla/5.0 (compatible; lector-rss-personal)"
ok=0; total=0

probar() { # $1 nombre  $2 url
  local nombre="$1" url="$2" tmp codigo items
  tmp=$(mktemp)
  codigo=$(curl -sL -m 20 -A "$UA" -H "Accept: application/rss+xml, application/atom+xml, application/xml, text/xml" \
    -o "$tmp" -w "%{http_code}" "$url" || echo "000")
  items=$(grep -oiE "<item[ >]|<entry[ >]" "$tmp" | wc -l | tr -d ' ')
  total=$((total + 1))
  if [[ "$codigo" == "200" && "$items" -gt 0 ]]; then
    ok=$((ok + 1)); echo "✓ $nombre · $items titulares"
  else
    echo "✗ $nombre · HTTP $codigo · $items titulares · $url"
  fi
  rm -f "$tmp"
}

# Medios
while IFS=$'\t' read -r id medio url; do
  probar "$medio ($id)" "$url"
done < <(jq -r '.fuentes | to_entries[] | [.key, .value.medio, .value.url] | @tsv' "$LISTA")

# Búsqueda por tema (Google Noticias)
plantilla=$(jq -r '.busqueda.url' "$LISTA")
while IFS=$'\t' read -r tema consulta; do
  q=$(jq -rn --arg q "$consulta" '$q | @uri')
  probar "Google Noticias · $tema" "${plantilla/\{consulta\}/$q}"
done < <(jq -r '.temas | to_entries[] | [.key, .value.consulta] | @tsv' "$LISTA")

echo
echo "Fuentes que responden: $ok de $total"
if (( ok * 2 < total )); then
  echo "Menos de la mitad de las fuentes anda: revisar la lista." >&2
  exit 1
fi
