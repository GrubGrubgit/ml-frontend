#!/bin/sh
# Build the ML Hockey installable APK. No Gradle, no network past the SDK.
# usage: sh android/apk_build.sh   (outputs android/release/ML-Hockey.apk)
# env: ANDROID_SDK_ROOT (default: work/android-sdk, gitignored)
set -e
MLROOT=/data/data/com.termux/files/home/storage/AiAgent/mutant-league/frontend
cd "$MLROOT"
ANDROOT="$MLROOT/android"
if [ -z "$ANDROID_SDK_ROOT" ]; then SDK="$MLROOT/work/android-sdk"; else SDK="$ANDROID_SDK_ROOT"; fi
if [ -z "$AJAR" ]; then AJAR="$SDK/platforms/android-36/android.jar"; fi
if [ ! -f "$AJAR" ]; then echo "missing $AJAR"; exit 1; fi
if [ ! -f dist/www/index.html ]; then echo "run make-www.py first (missing dist/www)"; exit 1; fi
if [ ! -f dist/www/build/ml_spike.wasm ]; then echo "missing dist/www/build/ml_spike.wasm"; exit 1; fi
if [ -f VERSION ]; then VER_TAG="$(cat VERSION)"; else VER_TAG="0.1.0"; fi
VER_CODE="$(git rev-list --count HEAD 2>/dev/null || echo 1)"
VER_GIT="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
VER="ml-$VER_TAG-$VER_GIT"
echo "app version: $VER_TAG ($VER_CODE) sw: $VER"
rm -rf android/build/www android/build/gen android/build/classes android/build/dex android/build/base.apk
mkdir -p android/build/www android/build/gen android/build/classes android/build/dex android/release
cp -r dist/www android/build/www
aapt2 compile --no-crunch --dir "$ANDROOT/res" -o android/build/compiled.zip
aapt2 link -o android/build/base.apk -I "$AJAR" --manifest "$ANDROOT/AndroidManifest.xml" --java android/build/gen -A android/build/www --min-sdk-version 29 --target-sdk-version 36 --version-name "$VER_TAG" --version-code "$VER_CODE" android/build/compiled.zip
find "$ANDROOT/src" -name "*.java" > android/build/srcs.txt
RJAVA=$(find android/build/gen -name R.java)
javac --release 8 -classpath "$AJAR" -d android/build/classes @android/build/srcs.txt "$RJAVA"
d8 --lib "$AJAR" --release --output android/build/dex $(find android/build/classes -name "*.class")
python3 - "$MLROOT" <<'PYEOF'
import sys, zipfile, os
root = sys.argv[1]
apk = os.path.join(root, "android/build/base.apk")
dex = os.path.join(root, "android/build/dex/classes.dex")
z = zipfile.ZipFile(apk, "a", zipfile.ZIP_DEFLATED)
z.write(dex, "classes.dex")
z.close()
print("dex added")
PYEOF
KS=android/build/debug.keystore
if [ ! -f "$KS" ]; then keytool -genkeypair -keystore "$KS" -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10950 -storepass android -key-pass android -dname "CN=Android Debug"; fi
apksigner sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --out android/release/ML-Hockey.apk android/build/base.apk
apksigner verify --print-certs android/release/ML-Hockey.apk
ls -la android/release/ML-Hockey.apk
