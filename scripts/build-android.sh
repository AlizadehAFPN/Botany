#!/usr/bin/env bash
# Builds the Android APK that is handed out to install (there is no Play Store listing).
#
#   scripts/build-android.sh            → dist/botany-<version>-<versionCode>.apk
#   scripts/build-android.sh --offline  extra arguments go to Gradle
#
# The APK is signed with the app's own key, kept outside the repo in
# ~/.config/botany-sync/android/ (botany-release.p12 and signing.env, see
# plugins/with-release-signing.js). Every later APK must be signed with the same key, or phones
# refuse to install it over the old one; keep a copy of that folder somewhere safe.
#
# The APK talks to the production server, unless EXPO_PUBLIC_SYNC_URL is set (a staging build).
# Before each new APK, raise "versionCode" in app.json (and "version" when it is worth a name).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SIGNING_DIR="$HOME/.config/botany-sync/android"
SIGNING_ENV="$SIGNING_DIR/signing.env"
# Phones in use are ARM; leaving out the x86 emulator builds roughly halves the APK.
ARCHITECTURES="arm64-v8a,armeabi-v7a"

[ -f "$SIGNING_ENV" ] || { echo "No signing key: $SIGNING_ENV is missing." >&2; exit 1; }
cd "$ROOT"

echo "Server: ${EXPO_PUBLIC_SYNC_URL:-production (botany-sync.morur-app.workers.dev)}"
yarn -s content:check

CI=1 npx expo prebuild --platform android --no-install </dev/null

set -a
# shellcheck source=/dev/null
. "$SIGNING_ENV"
set +a
(cd android && ./gradlew assembleRelease -PreactNativeArchitectures="$ARCHITECTURES" "$@")

APK="android/app/build/outputs/apk/release/app-release.apk"
[ -f "$APK" ] || { echo "No signed APK at $APK (was the key found?)." >&2; exit 1; }

# The APK's signer must be the app's key, not the debug key.
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
APKSIGNER="$(ls -d "$SDK"/build-tools/*/apksigner | sort -V | tail -1)"
want="$(keytool -list -v -keystore "$ORG_GRADLE_PROJECT_botanyStoreFile" -storepass:env ORG_GRADLE_PROJECT_botanyStorePassword \
  | awk '/SHA256:/ { gsub(":", "", $2); print tolower($2); exit }')"
# The digest is the last field: older apksigner prints "Signer #1 certificate SHA-256 digest: …",
# newer ones "V2 Signer: certificate SHA-256 digest: …".
got="$("$APKSIGNER" verify --print-certs "$APK" | awk -F': ' '/certificate SHA-256 digest/ { print $NF; exit }')"
[ -n "$want" ] && [ "$want" = "$got" ] || { echo "The APK is not signed with the app's key." >&2; exit 1; }

version="$(node -p 'require("./app.json").expo.version')"
code="$(node -p 'require("./app.json").expo.android.versionCode')"
mkdir -p dist
OUT="dist/botany-$version-$code.apk"
cp "$APK" "$OUT"
echo "Signed with the app's key: $OUT ($(du -h "$OUT" | cut -f1))"
