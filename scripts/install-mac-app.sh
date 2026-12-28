#!/usr/bin/env bash
# Builds the working tree as a release does (the widgets, the project's own
# signature) and installs it on this Mac, in place of the copy already there.
# Data is not touched: it lives in ~/Library/Application Support/heracles-records,
# which `npm run dev` and the installed app share.
#
#   npm run install:mac                      # build, replace, open
#   npm run install:mac -- --no-open         # leave it closed
#   npm run install:mac -- --to ~/Applications
#
# Needs Xcode, and the project's signing certificate in the keychain: without
# either it stops. An app signed any other way is another app to macOS: it could
# not update itself, and the keychain would ask again (scripts/mac-sign.cjs).
#
# The installed copy stays as it is until the new one is built and its
# signature checked, and comes back if the swap fails.
set -euo pipefail
cd "$(dirname "$0")/.."

NAME="Heracles Records.app"
# The project's own certificate (CLAUDE.md, Releases). Any other one is not it.
PROJECT_CERT="CF362FE1C94A47091E288824ADB5C92402A05B55"
OUT="release/local"
DEST_DIR="/Applications"
OPEN=1

say() { printf '\n==> %s\n' "$1"; }
fail() { printf 'error: %s\n' "$1" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --to) [ $# -ge 2 ] || fail "--to needs a folder."; DEST_DIR="$2"; shift ;;
    --no-open) OPEN=0 ;;
    -h|--help) sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//p;}' "$0"; exit 0 ;;
    *) fail "Unknown option $1 (see --help)." ;;
  esac
  shift
done

[ "$(uname -s)" = "Darwin" ] || fail "This installs the macOS app; run it on a Mac."
[ -d node_modules ] || fail "No node_modules: run npm install && npm run rebuild first."
mkdir -p "$DEST_DIR"
DEST_DIR="$(cd "$DEST_DIR" && pwd -P)"
[ -w "$DEST_DIR" ] || fail "$DEST_DIR is not writable by this account."
DEST="$DEST_DIR/$NAME"
STAGED="$DEST_DIR/.$NAME.new"
PREVIOUS="$DEST_DIR/.$NAME.previous"

# The Mac's own architecture, also from a shell running under Rosetta.
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = "1" ]; then ARCH=arm64; else ARCH=x64; fi

# Held first: under pipefail, grep -q leaving early could fail security's pipe.
IDENTITIES="$(security find-identity -p codesigning)"
if ! grep -q "$PROJECT_CERT" <<<"$IDENTITIES"; then
  cat >&2 <<'NOTE'
error: the project's signing certificate, "Heracles Records Self-Signed", is not
       in this Mac's keychain. Nothing was built or installed.

       Import the heracles-signing.p12 kept when it was made (macOS asks for its
       password), then run this again:

         security import /path/to/heracles-signing.p12 -k ~/Library/Keychains/login.keychain-db -T /usr/bin/codesign

       Never make a new certificate: this one is the app's identity.
NOTE
  exit 1
fi
export HERACLES_MAC_SIGN_IDENTITY="$PROJECT_CERT"

# A release always carries the Google client; prepare-google-client.mjs reads it
# from the environment or .env.
for key in HERACLES_GOOGLE_OAUTH_ID HERACLES_GOOGLE_OAUTH_KEY; do
  if [ -z "${!key:-}" ] && ! grep -qE "^[[:space:]]*$key[[:space:]]*=[[:space:]]*[^[:space:]]" .env 2>/dev/null; then
    echo "warning: no $key in the environment or .env: this build will not offer Google Drive sync as a release does." >&2
  fi
done

# --- Build ---

say "Building the widgets"
npm run build:mac-widget

say "Building the app"
npm run clean:electron
npm run build

say "Packaging for $ARCH"
rm -rf "$OUT"
# A zip, though only the app is used: electron-builder writes app-update.yml,
# which the updater reads, for a dmg or zip target and not for a plain folder.
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac zip "--$ARCH" --publish never \
  "-c.directories.output=$OUT" -c.compression=store \
  -c.mac.identity=- -c.mac.notarize=false -c.mac.sign=scripts/mac-sign.cjs

BUILT=""
for app in "$OUT"/mac*/"$NAME"; do
  if [ -d "$app" ]; then BUILT="$app"; fi
done
[ -n "$BUILT" ] || fail "electron-builder left no app in $OUT."

say "Checking the signature and the widgets"
bash scripts/check-mac-widget.sh "$OUT"
# What every later release must satisfy to update this copy in place.
REQUIREMENT="$(codesign -d -r- "$BUILT" 2>&1)"
grep -qi "certificate leaf = H\"$PROJECT_CERT\"" <<<"$REQUIREMENT" ||
  fail "The built app is not signed with the project's certificate."

# --- Install ---

# Only processes running from the copy being replaced: `npm run dev` runs from
# node_modules and is left alone.
running() { ps -axww -o pid=,comm= | awk -v dir="$DEST/Contents/$1" 'index($0, dir) { print $1 }'; }

say "Installing to $DEST"
rm -rf "$STAGED"
ditto "$BUILT" "$STAGED"

pids="$(running MacOS/)"
if [ -n "$pids" ]; then
  echo "Closing the running app"
  # SIGTERM is an ordinary quit to Electron: before-quit still runs.
  # shellcheck disable=SC2086
  kill $pids 2>/dev/null || true
  for _ in $(seq 1 60); do
    [ -n "$(running MacOS/)" ] || break
    sleep 0.5
  done
  if [ -n "$(running MacOS/)" ]; then
    rm -rf "$STAGED"
    fail "The app is still running after 30 seconds. Quit it and run this again."
  fi
fi

rm -rf "$PREVIOUS"
if [ -e "$DEST" ]; then mv "$DEST" "$PREVIOUS"; fi
if ! mv "$STAGED" "$DEST"; then
  if [ -e "$PREVIOUS" ]; then mv "$PREVIOUS" "$DEST"; fi
  fail "Could not put the new app in place; the previous one is back."
fi
rm -rf "$PREVIOUS"

# The widget's old process outlives the swap; macOS starts the new one on demand.
pids="$(running PlugIns/)"
# shellcheck disable=SC2086
if [ -n "$pids" ]; then kill $pids 2>/dev/null || true; fi

# One copy only: macOS reads the widgets' settings from the copy it prefers
# (native/macos-widget/CLAUDE.md).
LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
"$LSREGISTER" -u "$PWD/$BUILT" 2>/dev/null || true
rm -rf "$OUT"
"$LSREGISTER" -f "$DEST" || true

VERSION="$(plutil -extract CFBundleShortVersionString raw "$DEST/Contents/Info.plist")"
COMMIT="$(git rev-parse --short HEAD 2>/dev/null || echo "unknown commit")"
if [ -n "$(git status --porcelain 2>/dev/null)" ]; then COMMIT="$COMMIT + uncommitted changes"; fi
say "Installed $VERSION ($COMMIT) at $DEST"

[ "$OPEN" = 1 ] || exit 0

# One instance per data folder: with `npm run dev` up, the installed app would
# only bring that window forward and quit. Chromium's lock names its process.
LOCK="$(readlink "$HOME/Library/Application Support/heracles-records/SingletonLock" 2>/dev/null || true)"
if [ -n "$LOCK" ] && kill -0 "${LOCK##*-}" 2>/dev/null; then
  echo "Not opened: another copy is running on the same data (npm run dev?). Close it, then open the app."
  exit 0
fi
# `open` hands its environment on, and these would change what the app is.
env -u ELECTRON_RUN_AS_NODE -u VITE_DEV_SERVER_URL open "$DEST"
