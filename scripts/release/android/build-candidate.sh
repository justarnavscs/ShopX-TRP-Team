#!/usr/bin/env bash
# SPDX-License-Identifier: MIT OR Apache-2.0
# Local non-publishing release candidate builder, no signing material in the repo.
set -euo pipefail
umask 077
fail(){ echo "$*" >&2; exit 1; }
[[ $# == 4 ]] || fail 'Usage: build-candidate.sh qa|owner VERSION_CODE EXPECTED_PUBLIC_CERT_SHA256 /outside/checkout/candidate.apk'
mode=$1; code=$2; cert=${3,,}; output=$4
[[ $mode == qa || $mode == owner ]] || fail 'Unknown build mode.'
[[ $code =~ ^[1-9][0-9]{0,9}$ ]] && ((code <= 2100000000)) || fail 'Invalid versionCode.'
[[ $cert =~ ^[0-9a-f]{64}$ ]] || fail 'Expected the signer public certificate SHA-256.'
: "${JAVA_HOME:?JDK 21}" "${ANDROID_BUILD_TOOLS:?Official Android build tools 35.0.0}" "${ANDROID_PLATFORM_JAR:?Official API 35 android.jar}"
: "${SHOPX_ANDROID_KEYSTORE:?External signing material}" "${SHOPX_ANDROID_KEY_ALIAS:?Key alias}" "${SHOPX_ANDROID_PASSWORD_FILE:?External password file}"
root=$(cd "$(dirname "$0")/../../.." && pwd -P)
here="$root/android-preview"
cd "$root"
git diff --exit-code HEAD -- android-preview scripts/release/android dist package.json >/dev/null || fail 'Build source must be committed.'
[[ -z $(git status --porcelain=v1 --untracked-files=all -- android-preview scripts/release/android dist package.json) ]] || fail 'Unexpected source files in checkout.' 
bt="$ANDROID_BUILD_TOOLS"
export PATH="$JAVA_HOME/bin:$PATH"
for input in "$SHOPX_ANDROID_KEYSTORE" "$SHOPX_ANDROID_PASSWORD_FILE"; do
  resolved=$(realpath "$input")
  [[ -f $resolved && $resolved != "$root"/* ]] || fail 'Signing material must exist outside the checkout.'
done
[[ $output == /*.apk ]] || fail 'Output must be an absolute APK path.'
output=$(realpath -m "$output")
[[ $output != "$root"/* && ! -e $output && ! -L $output ]] || fail 'Choose a new output outside the checkout.'
[[ -d $(dirname "$output") ]] || fail 'Output parent missing.'
version=$(cd "$root" && node -p 'require("./package.json").version')
[[ $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || fail 'Invalid release version.'
package='in.arnx.shopxteam'
label='ShopX TRP Team'
if [[ $mode == qa ]]; then package="$package.preview"; version="$version-qa.$code"; label="$label (QA)"; fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/"{objects,dex,res,assets,jvm}
python3 - "$here/AndroidManifest.xml" "$work/AndroidManifest.xml" "$package" "$code" "$version" "$label" <<'PYMANIFEST'
import sys, xml.etree.ElementTree as ET
src,dst,package,code,version,label=sys.argv[1:]
ns="http://schemas.android.com/apk/res/android"
ET.register_namespace("android",ns)
a=lambda name:"{"+ns+"}"+name
tree=ET.parse(src)
root=tree.getroot()
root.set("package",package)
root.set(a("versionCode"),code)
root.set(a("versionName"),version)
app=root.find("application")
app.set(a("label"),label)
app.set(a("debuggable"),"false")
app.find("activity").set(a("name"),"in.arnx.shopxteam.MainActivity")
tree.write(dst,encoding="utf-8",xml_declaration=True)
PYMANIFEST
cp -R "$here/res/." "$work/res/"
javac --release 8 -d "$work/jvm" "$here/src/in/arnx/shopxteam/TrustedOrigin.java" "$here/test/TrustedOriginCheck.java"
java -cp "$work/jvm" in.arnx.shopxteam.TrustedOriginCheck
mapfile -d '' sources < <(find "$here/src" -type f -name '*.java' -print0)
[[ ${#sources[@]} -gt 0 ]] || fail 'Android activity sources missing.'
javac --release 8 -classpath "$ANDROID_PLATFORM_JAR" -d "$work/objects" "${sources[@]}"
jar cf "$work/classes.jar" -C "$work/objects" .
"$bt/d8" --lib "$ANDROID_PLATFORM_JAR" --min-api 26 --release --output "$work/dex" "$work/classes.jar"
"$bt/aapt2" compile --dir "$work/res" -o "$work/resources.zip"
"$bt/aapt2" link -o "$work/unsigned.apk" -I "$ANDROID_PLATFORM_JAR" --manifest "$work/AndroidManifest.xml" -A "$work/assets" -0 wasm "$work/resources.zip"
(cd "$work/dex" && zip -X -q "$work/unsigned.apk" classes.dex)
"$bt/zipalign" -P 16 -f 4 "$work/unsigned.apk" "$work/aligned.apk"
"$bt/apksigner" sign --ks "$SHOPX_ANDROID_KEYSTORE" --ks-key-alias "$SHOPX_ANDROID_KEY_ALIAS" --ks-pass "file:$SHOPX_ANDROID_PASSWORD_FILE" --v4-signing-enabled false --out "$work/signed.apk" "$work/aligned.apk"
"$bt/zipalign" -c -P 16 4 "$work/signed.apk"
signature=$("$bt/apksigner" verify --verbose --print-certs "$work/signed.apk")
grep -q '^Number of signers: 1$' <<< "$signature" || fail 'Expected one signer.'
grep -q '^Verified using v2 scheme .*: true$' <<< "$signature" || fail 'Expected valid v2 signature.'
actual=$(sed -n 's/^Signer #1 certificate SHA-256 digest: //p' <<< "$signature")
[[ ${actual,,} == "$cert" ]] || fail 'Unexpected signer.'
if [[ $mode == owner ]]; then
  SHOPX_RELEASE_EDITION=team bash "$root/scripts/release/android/verify-release-apk.sh" "$package" "$cert" "$work/signed.apk"
fi
# Do not overwrite another artifact; copy to staging on the destination FS and link atomically.
stage=$(mktemp "$(dirname "$output")/.shopx-apk.XXXXXX")
trap 'rm -f "$stage"; rm -rf "$work"' EXIT
cp "$work/signed.apk" "$stage"
ln -- "$stage" "$output"
sha256sum "$output"
