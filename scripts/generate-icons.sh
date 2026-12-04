#!/usr/bin/env bash
# Genera los íconos PNG de la PWA a partir de public/favicon.svg.
# Requiere rsvg-convert (paquete librsvg2-bin). Solo se corre si cambia el ícono.
set -euo pipefail

cd "$(dirname "$0")/.."
SRC="public/favicon.svg"

command -v rsvg-convert >/dev/null || { echo "Falta rsvg-convert (instala librsvg2-bin)" >&2; exit 1; }

rsvg-convert -w 192 -h 192 "$SRC" -o public/pwa-192x192.png
rsvg-convert -w 512 -h 512 "$SRC" -o public/pwa-512x512.png

# iOS y el ícono "maskable" necesitan fondo completo (sin esquinas transparentes)
# y el dibujo dentro de la zona segura central.
MASKABLE_SVG="$(mktemp --suffix=.svg)"
trap 'rm -f "$MASKABLE_SVG"' EXIT
cat > "$MASKABLE_SVG" <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#0f766e"/>
  <g transform="translate(51.2 51.2) scale(0.8)">
    <path d="M120 150 L210 230 L270 205 L392 352" fill="none" stroke="#ffffff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M120 392 H392" fill="none" stroke="#99f6e4" stroke-width="24" stroke-linecap="round"/>
    <circle cx="392" cy="352" r="34" fill="#fbbf24"/>
  </g>
</svg>
SVG
rsvg-convert -w 512 -h 512 "$MASKABLE_SVG" -o public/maskable-512x512.png
rsvg-convert -w 180 -h 180 "$MASKABLE_SVG" -o public/apple-touch-icon.png

echo "Íconos generados en public/"
