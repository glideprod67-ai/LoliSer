#!/bin/sh
# Сборка APK LoliSer. Запуск из Alpine: sh android/build.sh [путь-к-APK]
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
TOOLS="${LOLISER_TOOLS:-/root/.loliser-android}"
OUT="${1:-$ROOT/LoliSer-1.0.apk}"
BUILD="$TOOLS/build"
AAPT2="$TOOLS/tx/bin/aapt2"

cd "$HERE"

if [ ! -x "$AAPT2" ] || [ ! -f "$TOOLS/android.jar" ] || [ ! -f "$TOOLS/r8.jar" ] || [ ! -f "$TOOLS/apksigner.jar" ]; then
  echo ">> Ставим инструменты сборки в $TOOLS"
  python3 setup-tools.py "$TOOLS"
fi
if [ ! -f "$HERE/debug.keystore" ]; then
  echo ">> Создаём ключ подписи debug.keystore"
  keytool -genkeypair -keystore "$HERE/debug.keystore" -storepass loliser -keypass loliser \
    -alias loliser -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=LoliSer, O=LoliSer, C=RU" >/dev/null 2>&1
fi

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$BUILD/assets/www" "$BUILD/res"
cp "$ROOT/index.html" "$BUILD/assets/www/"
cp -r "$ROOT/assets" "$BUILD/assets/www/assets"
cp -r res/. "$BUILD/res/"

echo ">> aapt2 compile + link"
LD_LIBRARY_PATH="$TOOLS/tx/lib" "$AAPT2" compile --dir "$BUILD/res" -o "$BUILD/res.zip"
LD_LIBRARY_PATH="$TOOLS/tx/lib" "$AAPT2" link -o "$BUILD/base.apk" \
  -I "$TOOLS/android.jar" --manifest AndroidManifest.xml \
  -R "$BUILD/res.zip" -A "$BUILD/assets" --java "$BUILD/gen" \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code 1 --version-name "1.0" --auto-add-overlay

echo ">> javac"
javac -nowarn -Xlint:-options -source 8 -target 8 \
  -bootclasspath "$TOOLS/android.jar" -classpath "$TOOLS/android.jar" \
  -d "$BUILD/classes" $(find "$BUILD/gen" src -name '*.java')

echo ">> d8 (classes.dex)"
java -cp "$TOOLS/r8.jar" com.android.tools.r8.D8 --release \
  --lib "$TOOLS/android.jar" --min-api 24 --output "$BUILD/dex" \
  $(find "$BUILD/classes" -name '*.class')

echo ">> упаковка и подпись"
python3 add_dex.py "$BUILD/base.apk" "$BUILD/dex/classes.dex" "$BUILD/unsigned.apk"
java -jar "$TOOLS/apksigner.jar" sign --ks "$HERE/debug.keystore" \
  --ks-pass pass:loliser --key-pass pass:loliser --ks-key-alias loliser \
  --out "$OUT" "$BUILD/unsigned.apk"
java -jar "$TOOLS/apksigner.jar" verify --verbose "$OUT" | head -6
ls -lh "$OUT"
echo "Готово: $OUT"
