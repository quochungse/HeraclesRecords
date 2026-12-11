#!/usr/bin/env bash
# Writes the pictures the macOS widgets draw (Widget/Style.swift, WidgetAssets) into a folder,
# as PNG, which a widget reads: the laurel for each widget's head — the share image's mark, the
# icon's black tile keyed out — and each labour's emblem. Used by build-mac-widget.sh (the
# extension's Resources) and render-mac-widget-previews.sh.
#
#   bash scripts/mac-widget-assets.sh <folder>
set -euo pipefail
cd "$(dirname "$0")/.."

OUT="$1"
mkdir -p "$OUT"
sips -s format png -z 64 64 src/assets/share/wreath.webp --out "$OUT/Wreath.png" >/dev/null
# Drawn at most 46 points across, so 128 pixels is the 2x the screen asks for.
for emblem in src/assets/labours/*.webp; do
  sips -s format png -z 128 128 "$emblem" --out "$OUT/Labour-$(basename "$emblem" .webp).png" >/dev/null
done
