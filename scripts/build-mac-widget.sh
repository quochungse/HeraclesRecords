#!/usr/bin/env bash
# Builds the macOS widget probe into dist-widget/: HeraclesWidget.appex and the
# heracles-widget-reload helper, both universal. scripts/after-pack.cjs puts
# them in the app when dist-widget/ exists, so only a build that ran this first
# carries a widget. macOS with Xcode only. See native/macos-widget/CLAUDE.md.
set -euo pipefail
cd "$(dirname "$0")/.."

SRC=native/macos-widget
OUT=dist-widget
MIN_MACOS=14.0
VERSION="$(node -p 'require("./package.json").version')"
SDK="$(xcrun --sdk macosx --show-sdk-path)"

rm -rf "$OUT"
mkdir -p "$OUT/obj"

for arch in arm64 x86_64; do
  xcrun swiftc -O -parse-as-library -application-extension \
    -sdk "$SDK" -target "$arch-apple-macos$MIN_MACOS" \
    -module-name HeraclesWidget \
    "$SRC/HeraclesWidget.swift" -o "$OUT/obj/HeraclesWidget-$arch"
  xcrun swiftc -O \
    -sdk "$SDK" -target "$arch-apple-macos$MIN_MACOS" \
    -module-name WidgetReload \
    "$SRC/WidgetReload.swift" -o "$OUT/obj/heracles-widget-reload-$arch"
done

APPEX="$OUT/HeraclesWidget.appex"
mkdir -p "$APPEX/Contents/MacOS"
lipo -create "$OUT"/obj/HeraclesWidget-{arm64,x86_64} \
  -output "$APPEX/Contents/MacOS/HeraclesWidget"
cp "$SRC/Info.plist" "$APPEX/Contents/Info.plist"
# An extension's version matches the app that carries it.
plutil -replace CFBundleShortVersionString -string "$VERSION" "$APPEX/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$VERSION" "$APPEX/Contents/Info.plist"

lipo -create "$OUT"/obj/heracles-widget-reload-{arm64,x86_64} \
  -output "$OUT/heracles-widget-reload"
rm -rf "$OUT/obj"

echo "Built $APPEX and $OUT/heracles-widget-reload for $VERSION"
