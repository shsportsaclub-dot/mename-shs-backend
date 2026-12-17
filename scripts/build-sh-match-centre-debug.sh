#!/usr/bin/env bash
set -euo pipefail
# Standalone review build using installed Android SDK Build Tools and JDK.
# The app ID is deliberately different from the production app so it can coexist.
: "${ANDROID_TOOLS:?Set ANDROID_TOOLS to the Android build-tools directory}"
: "${ANDROID_JAR:?Set ANDROID_JAR to the SDK platform android.jar}"
: "${SH_DEBUG_KEYSTORE:?Set SH_DEBUG_KEYSTORE to a review-only Android Debug keystore}"
root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:?Supply a new output directory}"
version="${SH_REVIEW_VERSION:?Set SH_REVIEW_VERSION to the exact review revision}"
[[ "$version" =~ ^[a-f0-9]{7,40}$ ]]
mkdir -p "$out"
out="$(cd "$out" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/classes" "$tmp/dex" "$tmp/assets/sh-match-centre"
cp -R "$root"/public/sh-match-centre/. "$tmp/assets/sh-match-centre/"
sed -i 's#^const api=location.origin;$#const api="https://scoring-heroes-api.onrender.com";#' "$tmp/assets/sh-match-centre/mobile.mjs"
grep -q '^const api="https://scoring-heroes-api.onrender.com";$' "$tmp/assets/sh-match-centre/mobile.mjs"
printf '%s\n' "$version" > "$tmp/assets/revision.txt"
sed "s/@REVISION@/$version/g" "$root/android/review/AndroidManifest.xml" > "$tmp/AndroidManifest.xml"
tool="$ANDROID_TOOLS"
"$tool/aapt2" link -I "$ANDROID_JAR" -A "$tmp/assets" --manifest "$tmp/AndroidManifest.xml" -o "$tmp/unsigned.apk"
javac --release 17 -cp "$ANDROID_JAR" -d "$tmp/classes" "$root/android/review/MainActivity.java"
"$tool/d8" --release --min-api 24 --lib "$ANDROID_JAR" --output "$tmp/dex" $(find "$tmp/classes" -name '*.class')
(cd "$tmp/dex"; zip -q -0 "$tmp/unsigned.apk" classes.dex)
"$tool/zipalign" -f -p 4 "$tmp/unsigned.apk" "$tmp/aligned.apk"
apk="$out/SH-Match-Centre-Review-${version:0:7}.apk"
"$tool/apksigner" sign --ks "$SH_DEBUG_KEYSTORE" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out "$apk" "$tmp/aligned.apk"
"$tool/apksigner" verify --verbose "$apk"
"$tool/zipalign" -c -p 4 "$apk"
printf '%s\n' "$apk"
