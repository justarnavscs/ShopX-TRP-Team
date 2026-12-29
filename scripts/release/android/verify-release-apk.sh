#!/usr/bin/env bash
# Non-publishing APK gate. No keystore or signing password is used.
set -euo pipefail
export LC_ALL=C
fail(){ printf '%s\n' "$*" >&2; exit 1; }
[[ $# == 3 || $# == 4 ]] || fail "Usage: ANDROID_BUILD_TOOLS=... $0 app.id owner_public_cert_sha256 candidate.apk [previous.apk]"
: "${ANDROID_BUILD_TOOLS:?Set the official Android SDK build-tools folder}"
edition="${SHOPX_RELEASE_EDITION:-solo}"
[[ "$edition" == solo || "$edition" == team ]] || fail "Expected SHOPX_RELEASE_EDITION=solo or team."
package="$1"
cert="${2//:/}"
cert="${cert,,}"
candidate="$3"
[[ "$package" =~ ^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$ ]] || fail "Invalid application ID."
[[ ! "$package" =~ (^|\.)(preview|test|debug)($|\.) ]] || fail "Production ID must not be a preview/test/debug ID."
[[ "$cert" =~ ^[a-f0-9]{64}$ ]] || fail "Expected the owner's public signing certificate SHA-256, not a private key."
inspect(){
  local apk="$1" summary envtree badge found signers actual minimum target code signature permissions invalid permission_report
  [[ -f "$apk" ]] || fail "APK missing."
  "$ANDROID_BUILD_TOOLS/zipalign" -c -p 4 "$apk" >&2 || fail 'APK alignment verification failed.'
  signature="$("$ANDROID_BUILD_TOOLS/apksigner" verify --verbose --print-certs "$apk")" || fail 'APK signature verification failed.'
  grep -q '^Verified using v2 scheme .*: true$' <<< "$signature" || fail 'No valid APK Signature Scheme v2 signature.'
  signers="$(sed -n 's/^Number of signers: //p' <<< "$signature")"
  [[ "$signers" == 1 ]] || fail 'Expected exactly one approved signer.'
  actual="$(sed -n 's/^Signer #1 certificate SHA-256 digest: //p' <<< "$signature")"
  [[ "${actual,,}" == "$cert" ]] || fail 'APK does not use the owner-approved certificate.'
  badge="$("$ANDROID_BUILD_TOOLS/aapt2" dump badging "$apk")" || fail 'APK metadata could not be inspected.'
  found="$(sed -n "s/^package: name='\([^']*\)'.*/\1/p" <<< "$badge")"
  [[ "$found" == "$package" ]] || fail 'APK application ID does not match the approved ID.'
  code="$(sed -n "s/^package: .* versionCode='\([0-9]*\)'.*/\1/p" <<< "$badge")"
  [[ "$code" =~ ^[1-9][0-9]{0,9}$ ]] && ((code <= 2100000000)) || fail 'APK version code is missing or outside supported release range.'
  summary="$(grep -E '^package:|^application-label:' <<< "$badge")"
  if grep -Eqi 'preview|alpha|beta|debug|([[:blank:][:punct:]])test([[:blank:][:punct:]]|$)' <<< "$summary"; then
    fail 'APK label or version describes a test build.'
  fi
  grep -q '^launchable-activity:' <<< "$badge" || fail 'APK has no launcher activity.'
  if grep -q '^application-debuggable' <<< "$badge"; then fail 'APK is debuggable.'; fi
  minimum="$(sed -n "s/^minSdkVersion:'\([0-9]*\)'$/\1/p" <<< "$badge")"
  target="$(sed -n "s/^targetSdkVersion:'\([0-9]*\)'$/\1/p" <<< "$badge")"
  [[ "$minimum" =~ ^[0-9]+$ && "$target" =~ ^[0-9]+$ ]] || fail 'Invalid SDK levels.'
  [[ "$minimum" -ge 26 && "$target" -ge 35 ]] || fail 'Expected minimum API26 and target API35 or higher for ShopX.'
  if [[ "${RELEASE_CHANNEL:-github}" == play && "$target" -lt 36 ]]; then
    fail 'Current Google Play submissions for phone apps require target SDK 36 or higher.'
  fi
  envtree="$("$ANDROID_BUILD_TOOLS/aapt2" dump xmltree "$apk" --file AndroidManifest.xml)" || fail 'APK manifest could not be inspected.'
  grep -Eq 'android:usesCleartextTraffic\([^)]*\)=(false|(\(type 0x12\))?0x0)$' <<< "$envtree" || fail 'APK does not explicitly disable cleartext networking.'
  grep -Eq 'android:allowBackup\([^)]*\)=(false|(\(type 0x12\))?0x0)$' <<< "$envtree" || fail 'APK does not explicitly disable platform-level backup for this encrypted-export-only build.'
  permission_report="$("$ANDROID_BUILD_TOOLS/aapt2" dump permissions "$apk")" || fail 'APK permissions could not be inspected.'
  permissions="$(grep '^uses-permission' <<< "$permission_report" || true)"
  if [[ "$edition" == solo ]]; then
    # No outbound networking or unrestricted storage is approved for Solo.
    invalid="$(grep -vE "^uses-permission[^:]*: name='android\.permission\.CAMERA'([[:blank:]].*)?$" <<< "$permissions" || true)"
  else
    # The Team APK is only a client to an owner-configured HTTPS server.
    grep -Eq "^uses-permission[^:]*: name='android\.permission\.INTERNET'([[:blank:]].*)?$" <<< "$permissions" ||
      fail 'Team APK must declare Internet permission for the HTTPS client.'
    invalid="$(grep -vE "^uses-permission[^:]*: name='android\.permission\.INTERNET'([[:blank:]].*)?$" <<< "$permissions" || true)"
  fi
  [[ -z "$invalid" ]] || fail "APK declares permissions outside the $edition allowlist."
  printf '%s\n' "$code";
}
new="$(inspect "$candidate")"
if [[ $# == 4 ]]; then
  prev="$(inspect "$4")"
  ((new > prev)) || fail 'Candidate must increment versionCode from the previous owner-signed release.'
fi
printf 'PASS static APK gate: %s versionCode %s; release signing, package, SDK and manifest verified. No device test was run.\n' "$package" "$new"
