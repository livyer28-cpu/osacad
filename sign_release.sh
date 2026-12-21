#!/bin/sh
# Sign a release APK with v1 + v2 + v3. Gradle's own signing left the APK v2-only, and a v2-only package is
# refused by older Android and by some ROM installers, so the release is signed here instead:
#   build unsigned (no BLDGEN_KS in the environment) -> zipalign -> apksigner v1+v2+v3
# Usage: sh sign_release.sh <unsigned.apk> <out.apk>
set -e
BT=${ANDROID_HOME:-/home/sandbox/dev/sdk}/build-tools/34.0.0
IN="$1"; OUT="$2"
KS=${BLDGEN_KS:?BLDGEN_KS not set}
PASSFILE=${BLDGEN_KS_PASS:?BLDGEN_KS_PASS not set}
KS_PASS=$(cat "$PASSFILE")
export KS_PASS
TMP=$(mktemp -d)
"$BT/zipalign" -f -p 4 "$IN" "$TMP/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass env:KS_PASS --ks-key-alias bldgen --key-pass env:KS_PASS \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --min-sdk-version 24 --out "$OUT" "$TMP/aligned.apk"
rm -rf "$TMP"
"$BT/apksigner" verify --min-sdk-version 21 --verbose --print-certs "$OUT"
