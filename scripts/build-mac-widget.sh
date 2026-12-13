#!/usr/bin/env bash
# Builds the macOS widget into dist-widget/: HeraclesWidget.appex and
# heracles-widget.node (WidgetCenter for the main process), both universal.
# scripts/after-pack.cjs puts them in the app when dist-widget/ exists, so only
# a build that ran this first carries a widget. macOS with Xcode (with only the
# Command Line Tools the widgets build, but "Edit Widget" offers no setting: the
# App Intents metadata the system reads them from is written by Xcode's
# appintentsmetadataprocessor), and a Node.js that ships its headers (any
# official build).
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

# The protocols whose conformances swiftc writes out as const values for the
# App Intents metadata: Xcode's own list (SWIFT_EMIT_CONST_VALUE_PROTOCOLS).
CONST_PROTOCOLS='["AppIntent","EntityQuery","AppEntity","TransientEntity","AppEnum","AppShortcutProviding","AppShortcutsProvider","AnyResolverProviding","AppIntentsPackage","DynamicOptionsProvider","_IntentValueRepresentable","_AssistantIntentsProvider","_GenerativeFunctionExtractable","IntentValueQuery","Resolver"]'
METADATA_TOOL="$(xcrun --find appintentsmetadataprocessor 2>/dev/null || true)"

rm -rf "$OUT"
mkdir -p "$OUT/obj"
printf '%s\n' "$CONST_PROTOCOLS" > "$OUT/obj/const-protocols.json"

for arch in arm64 x86_64; do
  TARGET="$arch-apple-macos$MIN_MACOS"
  # The extension starts in Foundation's NSExtensionMain, as Xcode links one
  # (Apple's own widgets enter there too); entered at the Swift `main`, the
  # widget exits 0 the moment chronod launches it, and the gallery lists nothing.
  # Whole-module, so the module's const values are one file.
  xcrun swiftc -O -wmo -parse-as-library -application-extension \
    -Xlinker -e -Xlinker _NSExtensionMain \
    -sdk "$SDK" -target "$TARGET" \
    -module-name HeraclesWidget \
    -emit-const-values-path "$OUT/obj/HeraclesWidget-$arch.swiftconstvalues" \
    -Xfrontend -const-gather-protocols-file -Xfrontend "$OUT/obj/const-protocols.json" \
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
# The widgets' "Edit Widget" settings (WidgetSettings.swift), as the system reads them:
# Metadata.appintents, written by Xcode's tool from the const values swiftc wrote.
if [ -n "$METADATA_TOOL" ]; then
  for file in "$SRC"/Widget/*.swift; do
    printf '%s/%s\n' "$PWD" "$file"
  done > "$OUT/obj/sources.txt"
  printf '%s\n' "$PWD/$OUT/obj/HeraclesWidget-arm64.swiftconstvalues" > "$OUT/obj/const-values.txt"
  "$METADATA_TOOL" \
    --toolchain-dir "$(dirname "$(dirname "$(dirname "$(xcrun --find swiftc)")")")" \
    --module-name HeraclesWidget --sdk-root "$SDK" \
    --xcode-version "$(xcodebuild -version | awk '/Build version/ { print $3 }')" \
    --platform-family macOS --deployment-target "$MIN_MACOS" \
    --bundle-identifier app.heraclesrecords.widget \
    --target-triple "arm64-apple-macos$MIN_MACOS" \
    --binary-file "$APPEX/Contents/MacOS/HeraclesWidget" \
    --source-file-list "$OUT/obj/sources.txt" \
    --swift-const-vals-list "$OUT/obj/const-values.txt" \
    --output "$APPEX/Contents/Resources" \
    --compile-time-extraction --deployment-aware-processing --no-app-shortcuts-localization \
    2>&1 | grep -v -E "Starting App Intents|Writing Metadata|Metadata root" || true
  # Every configurable widget's intent made it in, or no "Edit Widget" offers anything.
  for intent in TrainingIntent LastSessionIntent; do
    if ! grep -q "\"$intent\"" "$APPEX/Contents/Resources/Metadata.appintents/extract.actionsdata" 2>/dev/null; then
      echo "No $intent in the App Intents metadata: the widgets would offer no setting." >&2
      exit 1
    fi
  done
else
  echo "warning: no appintentsmetadataprocessor (Command Line Tools only): \"Edit Widget\" will offer no setting. Install Xcode." >&2
fi
# The settings' words, in every language the app speaks.
node --no-warnings --experimental-strip-types scripts/mac-widget-strings.mjs "$APPEX/Contents/Resources"
# An extension's version matches the app that carries it.
plutil -replace CFBundleShortVersionString -string "$VERSION" "$APPEX/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$VERSION" "$APPEX/Contents/Info.plist"

lipo -create "$OUT"/obj/heracles-widget-{arm64,x86_64}.node \
  -output "$OUT/heracles-widget.node"
rm -rf "$OUT/obj"

echo "Built $APPEX and $OUT/heracles-widget.node for $VERSION"
