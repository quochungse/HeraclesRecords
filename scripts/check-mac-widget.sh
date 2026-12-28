#!/usr/bin/env bash
# Fails unless every packaged Mac app in release/ (or the folder given) carries the widget whole: the
# extension and the addon in both architectures, the extension sandboxed, its
# "Edit Widget" settings written, and the app's seal holding with them inside.
# Run after electron-builder by build.yml, release.yml, mac-widget-probe.yml and install-mac-app.sh;
# it prints what the Mac will judge the widget by (identity, requirement).
# See native/macos-widget/CLAUDE.md.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() {
  echo "::error::$1" >&2
  exit 1
}

shopt -s nullglob
ROOT="${1:-release}"
apps=("$ROOT"/mac*/"Heracles Records.app")
[ ${#apps[@]} -gt 0 ] || fail "No packaged Mac app under $ROOT/."

for app in "${apps[@]}"; do
  echo "== $app"
  appex="$app/Contents/PlugIns/HeraclesWidget.appex"
  addon="$app/Contents/Resources/heracles-widget.node"
  [ -d "$appex" ] || fail "$app carries no widget: build:mac-widget did not run before packaging."
  [ -f "$addon" ] || fail "$app has the widget but not heracles-widget.node."

  codesign --verify --deep --strict "$app"
  codesign -d -r- "$app" 2>&1 | tail -1
  codesign -dv --verbose=2 "$appex" 2>&1 | grep -E "^(Identifier|Authority|TeamIdentifier)" || true
  codesign -d -r- "$appex" 2>&1 | tail -1
  # Held first: under pipefail, grep -q leaving early could fail codesign's pipe.
  entitlements="$(codesign -d --entitlements - "$appex" 2>&1)"
  grep -q "com.apple.security.app-sandbox" <<<"$entitlements" ||
    fail "The widget in $app is not sandboxed."
  grep -q "/Library/Application Support/heracles-records/widget/" <<<"$entitlements" ||
    fail "The widget in $app may not read the app's snapshot: it would show no data."

  for binary in "$appex/Contents/MacOS/HeraclesWidget" "$addon"; do
    archs="$(lipo -archs "$binary")"
    echo "$(basename "$binary"): $archs"
    [[ " $archs " == *" arm64 "* && " $archs " == *" x86_64 "* ]] ||
      fail "$binary is not universal ($archs)."
  done

  actions="$appex/Contents/Resources/Metadata.appintents/extract.actionsdata"
  grep -q '"TrainingIntent"' "$actions" 2>/dev/null ||
    fail "The widget in $app has no App Intents metadata: \"Edit Widget\" would offer no setting."
done
