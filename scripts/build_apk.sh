#!/usr/bin/env bash
# DASHero APK build pipeline
# Requires: .tools/{aapt2, android.jar, smali.jar, zipalign, apksigner.jar, ziplib}
#           .venv java (jdk4py) or system java
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TOOLS="$ROOT/.tools"
BUILD="$ROOT/build"
DIST="$ROOT/dist"
GAME="$ROOT/game"
ANDROID="$ROOT/android"

# java from jdk4py venv if present
if [ -x "$ROOT/.venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java" ]; then
  JAVA="$ROOT/.venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java"
  KEYTOOL="$ROOT/.venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/keytool"
elif command -v java >/dev/null; then
  JAVA=java
  KEYTOOL=keytool
else
  echo "ERROR: java not found"; exit 1
fi

PKG="com.dashero.game"
APK_NAME="Dashero-v1.0.0.apk"
KEYSTORE="$ROOT/android/dashero.keystore"
STOREPASS="dashero123"
KEYPASS="dashero123"
ALIAS="dashero"

rm -rf "$BUILD/apk"
mkdir -p "$BUILD/apk" "$DIST"

echo "==> [1/6] Assemble classes.dex (smali)"
"$JAVA" -jar "$TOOLS/smali.jar" -a 21 \
  -o "$BUILD/apk/classes.dex" \
  "$ANDROID/smali"
echo "    classes.dex: $(stat -c%s "$BUILD/apk/classes.dex") bytes"

echo "==> [2/6] Compile resources + manifest (aapt2)"
"$TOOLS/aapt2" compile --dir "$ANDROID/res" -o "$BUILD/res.zip"
"$TOOLS/aapt2" link \
  -o "$BUILD/base.apk" \
  -I "$TOOLS/android.jar" \
  -R "$BUILD/res.zip" \
  --manifest "$ANDROID/AndroidManifest.xml" \
  --min-sdk-version 21 \
  --target-sdk-version 29 \
  --version-code 1 \
  --version-name 1.0.0 \
  --auto-add-overlay
echo "    base.apk: $(stat -c%s "$BUILD/base.apk") bytes"

echo "==> [3/6] Package assets (game files under assets/)"
cp "$BUILD/base.apk" "$BUILD/unsigned.apk"
# WebView loads file:///android_asset/... → files must live under assets/
(cd "$GAME" && zip -qr "$BUILD/unsigned.apk" . -x '*.map' -x '*.tgz' -x '.*' \
  && zip -q "$BUILD/unsigned.apk" -d 'index.html' 'css/*' 'js/*' 2>/dev/null || true)
# re-add under assets/ prefix
mkdir -p "$BUILD/pkg/assets"
cp -r "$GAME"/. "$BUILD/pkg/assets/"
rm -f "$BUILD/pkg/assets"/*.tgz 2>/dev/null || true
(cd "$BUILD/pkg" && zip -qr "$BUILD/unsigned.apk" assets)
# add dex at root
(cd "$BUILD/apk" && zip -q "$BUILD/unsigned.apk" classes.dex)
echo "    unsigned.apk: $(stat -c%s "$BUILD/unsigned.apk") bytes"

echo "==> [4/6] zipalign"
export LD_LIBRARY_PATH="$TOOLS/ziplib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
"$TOOLS/zipalign" -f -p 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"
echo "    aligned: $(stat -c%s "$BUILD/aligned.apk") bytes"

echo "==> [5/6] Sign (v1+v2+v3)"
if [ ! -f "$KEYSTORE" ]; then
  "$KEYTOOL" -genkeypair -keystore "$KEYSTORE" -alias "$ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$STOREPASS" -keypass "$KEYPASS" \
    -dname "CN=DASHero, OU=Game, O=DASHero, L=Warsaw, C=PL"
fi
"$JAVA" -jar "$TOOLS/apksigner.jar" sign \
  --ks "$KEYSTORE" --ks-key-alias "$ALIAS" \
  --ks-pass "pass:$STOREPASS" --key-pass "pass:$KEYPASS" \
  --out "$DIST/$APK_NAME" \
  "$BUILD/aligned.apk"

echo "==> [6/6] Verify"
"$JAVA" -jar "$TOOLS/apksigner.jar" verify --verbose --print-certs "$DIST/$APK_NAME" | grep -E "Verifies|Verified using|Signer #1 certificate DN" || true

echo ""
echo "DONE: $DIST/$APK_NAME ($(stat -c%s "$DIST/$APK_NAME") bytes)"
