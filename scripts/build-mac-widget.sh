#!/usr/bin/env bash
# Builds the macOS widget into dist-widget/: HeraclesWidget.appex and
# heracles-widget.node (WidgetCenter for the main process), both universal.
# scripts/after-pack.cjs puts them in the app when dist-widget/ exists, so only
# a build that ran this first carries a widget. macOS with Xcode or the Command
# Line Tools (without Xcode, Training's "Edit Widget" setting is not offered),
# and a Node.js that ships its headers (any official build).
# See native/macos-widget/CLAUDE.md.
set -euo pipefail
cd "$(dirname "$0")/.."

SRC=native/macos-widget
OUT=dist-widget
MIN_MACOS=14.0
VERSION="$(node -p 'require("./package.json").version')"
SDK="$(xcrun --sdk macosx --show-sdk-path)"
# Node-API is ABI-stable, so Node's own headers build an addon Electron loads.
NODE_INCLUDE="$(node -p 'require("path").resolve(process.execPath, "..", "..", "include", "node")')"
if [ ! -f "$NODE_INCLUDE/node_api.h" ]; then
  echo "No node_api.h in $NODE_INCLUDE: use an official Node.js build." >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT/obj"

for arch in arm64 x86_64; do
  TARGET="$arch-apple-macos$MIN_MACOS"
  # The extension starts in Foundation's NSExtensionMain, as Xcode links one
  # (Apple's own widgets enter there too); entered at the Swift `main`, the
  # widget exits 0 the moment chronod launches it, and the gallery lists nothing.
  xcrun swiftc -O -parse-as-library -application-extension \
    -Xlinker -e -Xlinker _NSExtensionMain \
    -sdk "$SDK" -target "$TARGET" \
    -module-name HeraclesWidget \
    "$SRC"/Widget/*.swift -o "$OUT/obj/HeraclesWidget-$arch"

  # Node-API symbols come from the process that loads the addon.
  xcrun clang -c -O2 -fvisibility=hidden -isysroot "$SDK" -target "$TARGET" \
    -I "$NODE_INCLUDE" \
    "$SRC/widget_center_addon.c" -o "$OUT/obj/widget_center_addon-$arch.o"
  xcrun swiftc -O -parse-as-library -emit-library \
    -sdk "$SDK" -target "$TARGET" \
    -module-name HeraclesWidgetCenter \
    "$SRC/WidgetCenterBridge.swift" "$OUT/obj/widget_center_addon-$arch.o" \
    -Xlinker -undefined -Xlinker dynamic_lookup \
    -o "$OUT/obj/heracles-widget-$arch.node"
done

APPEX="$OUT/HeraclesWidget.appex"
mkdir -p "$APPEX/Contents/MacOS"
lipo -create "$OUT"/obj/HeraclesWidget-{arm64,x86_64} \
  -output "$APPEX/Contents/MacOS/HeraclesWidget"
cp "$SRC/Info.plist" "$APPEX/Contents/Info.plist"
# The pictures the widgets draw (Style.swift, WidgetAssets): the laurel and the labours' emblems.
bash scripts/mac-widget-assets.sh "$APPEX/Contents/Resources"
# The words of Training's "Edit Widget" setting, in every language the app speaks.
node --no-warnings --experimental-strip-types scripts/mac-widget-strings.mjs "$APPEX/Contents/Resources"
# An extension's version matches the app that carries it.
plutil -replace CFBundleShortVersionString -string "$VERSION" "$APPEX/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$VERSION" "$APPEX/Contents/Info.plist"

lipo -create "$OUT"/obj/heracles-widget-{arm64,x86_64}.node \
  -output "$OUT/heracles-widget.node"
rm -rf "$OUT/obj"

echo "Built $APPEX and $OUT/heracles-widget.node for $VERSION"
