#!/bin/sh
set -eu
: "${JAVA_HOME:?Set JAVA_HOME to a local JDK}"
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to official Android build-tools}"
: "${ANDROID_PLATFORM_JAR:?Set ANDROID_PLATFORM_JAR to the official Android 35 android.jar}"
: "${SHOPX_ANDROID_KEYSTORE:?Set SHOPX_ANDROID_KEYSTORE to an existing signing keystore outside the checkout}"
: "${SHOPX_ANDROID_KEY_ALIAS:?Set SHOPX_ANDROID_KEY_ALIAS to the signing key alias}"
if [ "$#" -ne 1 ]; then echo 'Usage: build-test-apk.sh /outside/checkout/output.apk' >&2; exit 2; fi
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
root=$(CDPATH= cd -- "$here/.." && pwd -P)
keystore=$(python3 -c 'from pathlib import Path; import sys; p=Path(sys.argv[1]).resolve(strict=True); assert p.is_file(); print(p)' "$SHOPX_ANDROID_KEYSTORE")
out=$(python3 -c 'from pathlib import Path; import sys; p=Path(sys.argv[1]); parent=p.parent.resolve(strict=True); assert parent.is_dir() and p.suffix.lower()==".apk"; print(parent/p.name)' "$1")
case "$keystore" in "$root"/*) echo 'Keep the signing key outside the checkout.' >&2; exit 2;; esac
case "$out" in "$root"/*) echo 'Write the APK outside the checkout.' >&2; exit 2;; esac
test ! -e "$out" && test ! -L "$out" || { echo 'Choose a new APK output path.' >&2; exit 2; }
export JAVA_HOME
export PATH="$JAVA_HOME/bin:$PATH"
work=$(mktemp -d "${TMPDIR:-/tmp}/shopx-team-android-build.XXXXXX")
trap 'rm -rf "$work"' EXIT
umask 077
mkdir -p "$work/classes" "$work/dex" "$work/jvm"
cd "$here"
javac --release 8 -d "$work/jvm" src/in/arnx/shopxteam/TrustedOrigin.java test/TrustedOriginCheck.java
java -cp "$work/jvm" in.arnx.shopxteam.TrustedOriginCheck
"$ANDROID_BUILD_TOOLS/aapt2" compile --dir res -o "$work/resources.zip"
"$ANDROID_BUILD_TOOLS/aapt2" link -I "$ANDROID_PLATFORM_JAR" --manifest AndroidManifest.xml -o "$work/unsigned.apk" "$work/resources.zip"
javac --release 8 -cp "$ANDROID_PLATFORM_JAR" -d "$work/classes" src/in/arnx/shopxteam/*.java
(cd "$work/classes" && jar cf "$work/classes.jar" .)
"$ANDROID_BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_PLATFORM_JAR" --output "$work/dex" "$work/classes.jar"
(cd "$work/dex" && zip -q -9 "$work/unsigned.apk" classes.dex)
"$ANDROID_BUILD_TOOLS/zipalign" -p -f 4 "$work/unsigned.apk" "$work/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" sign --v4-signing-enabled false --ks "$keystore" --ks-key-alias "$SHOPX_ANDROID_KEY_ALIAS" --out "$work/signed.apk" "$work/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" verify --verbose "$work/signed.apk"
"$ANDROID_BUILD_TOOLS/zipalign" -c 4 "$work/signed.apk"
python3 - "$work/signed.apk" "$out" <<'PYAPK'
from pathlib import Path
import os, shutil, sys, tempfile
source, destination = map(Path, sys.argv[1:])
with tempfile.NamedTemporaryFile(dir=destination.parent) as staging:
    with source.open('rb') as apk:
        shutil.copyfileobj(apk, staging)
    staging.flush()
    os.link(staging.name, destination)  # fails rather than overwriting
PYAPK
printf 'Verified Android test APK: %s\n' "$out"
