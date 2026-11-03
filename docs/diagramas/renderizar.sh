#!/usr/bin/env bash
# Regenera los PNG de los diagramas de secuencia a partir de los .mmd (Mermaid).
#
#   cd docs/diagramas && ./renderizar.sh            # todos
#   cd docs/diagramas && ./renderizar.sh 05a_checkout_validacion_pago.mmd
#
# Requiere Node.js. Usa @mermaid-js/mermaid-cli (npx lo descarga la primera vez).
# Si tu Chromium necesita --no-sandbox (Docker/CI), crea un puppeteer.json con
#   { "args": ["--no-sandbox"] }   y exporta PUPPETEER_CONFIG=puppeteer.json
set -euo pipefail
cd "$(dirname "$0")"
archivos=("$@")
[ ${#archivos[@]} -eq 0 ] && archivos=(*.mmd)
opciones=(-c mermaid-config.json -b white -s 2)
[ -n "${PUPPETEER_CONFIG:-}" ] && opciones+=(-p "$PUPPETEER_CONFIG")
for f in "${archivos[@]}"; do
  echo "  ${f%.mmd}.png"
  npx --yes -p @mermaid-js/mermaid-cli mmdc "${opciones[@]}" -i "$f" -o "${f%.mmd}.png"
done
