#!/usr/bin/env bash
# Draws the macOS widgets into PNG sheets (dark and light) from a snapshot,
# with the widget's own SwiftUI views: no packaging, signing or desktop needed.
#
#   npm run mac-widget:preview -- [snapshot.json] [out-folder] [ISO date]
#
# The snapshot defaults to the newer of the one the app last wrote for the
# widget and the one `npm run dev` writes beside the profile; the date to now.
# macOS with Xcode or the Command Line Tools.
# See native/macos-widget/CLAUDE.md.
set -euo pipefail
cd "$(dirname "$0")/.."

WIDGET_FILE="$HOME/Library/Application Support/heracles-records/widget/heracles-widget.json"
DEV_FILE="$HOME/Library/Application Support/heracles-records/widget-preview.json"
if [ -n "${1:-}" ]; then
  SNAPSHOT="$1"
elif [ -f "$DEV_FILE" ] && { [ ! -f "$WIDGET_FILE" ] || [ "$DEV_FILE" -nt "$WIDGET_FILE" ]; }; then
  SNAPSHOT="$DEV_FILE"
else
  SNAPSHOT="$WIDGET_FILE"
fi
OUT="${2:-dist-widget-preview}"
DATE="${3:-}"
if [ ! -f "$SNAPSHOT" ]; then
  echo "No snapshot at $SNAPSHOT: pass one, run npm run dev, or add the widget and open the app." >&2
  exit 1
fi
echo "Drawing $SNAPSHOT"

SRC=native/macos-widget
BIN="$(mktemp -d)/RenderPreviews"
SDK="$(xcrun --sdk macosx --show-sdk-path)"
# Every widget file but the extension's entry point, which the harness replaces.
SOURCES=()
for file in "$SRC"/Widget/*.swift; do
  [ "$(basename "$file")" = "HeraclesWidgets.swift" ] || SOURCES+=("$file")
done
xcrun swiftc -O -parse-as-library -sdk "$SDK" -target "$(uname -m)-apple-macos14.0" \
  -module-name HeraclesWidgetPreview "${SOURCES[@]}" "$SRC/Preview/RenderPreviews.swift" -o "$BIN"
# The pictures the extension carries in its Resources, in a folder of their own.
ASSETS="$(dirname "$BIN")/assets"
bash scripts/mac-widget-assets.sh "$ASSETS"
rm -f "$OUT"/widgets-*.png
HERACLES_WIDGET_ASSETS="$ASSETS" "$BIN" "$SNAPSHOT" "$OUT" ${DATE:+"$DATE"}
