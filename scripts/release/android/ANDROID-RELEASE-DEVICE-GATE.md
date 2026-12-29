# ShopX Team: production Android client release gate

Team is a shared-company **HTTPS client**, not the offline Solo app. Accounting, stock, authorization and durable transactions belong to the owner-managed Team host. Use a clean synthetic host and a disposable emulator/device profile for every qualification. Do not test on or alter a customer's database.

## Identity and signing

Choose and record a stable, approved production Team application ID before the first public APK. Existing `in.arnx.shopxteam.preview` installations are separate. A production signing key must remain under owner control; publish only its certificate SHA-256 for verification. Updates must retain the approved ID and signing key and increment versionCode. Do not uninstall or clear a user's existing app to force an upgrade; Team records stay on the host, but locally saved server/session preferences may need a documented migration. Do not imply that a QA signer or preview package is release approved.

Run the read-only static APK gate with the official SDK build tools:

```sh
SHOPX_RELEASE_EDITION=team ANDROID_BUILD_TOOLS=/path/to/sdk/build-tools/35.0.0 \
  bash scripts/release/android/verify-release-apk.sh <approved-production-id> <owner-public-certificate-sha256> <candidate.apk> [<previous-production.apk>]
```

Replace the example arguments with the approved public identifiers and file paths. The private key and password are not gate inputs. For first production release there is no prior production APK: explicitly record that fact; demonstrate same-signer upgrade on disposable QA data before release, then test the exact production-signed artifact. If a prior production artifact exists, use it for the actual upgrade test. Supply `RELEASE_CHANNEL=play` only for a Google Play release. Exact APK SHA-256, source commit, signature, version, package, manifest and native runtime evidence must all agree. A static pass is not a device pass. Do not publish from this check.

## Native runtime and device sign-off (mandatory, not yet cleared)

Test a current Android/WebView and the oldest supported OS/WebView combination; include at least one physical device. Record APK digest, host build SHA, OS/WebView, network mode, test identity and pass/fail evidence using synthetic records only.

1. Fresh install. Enter the correct synthetic Team HTTPS host; verify sign-in and explicit errors for reachable HTTP, an untrusted certificate, incorrect hostname, unreachable endpoint and wrong credentials. Use a trusted fixture CA only in an isolated emulator; never disable TLS validation or add unsafe trust to production devices.
2. Sign in as an invited cashier. Create/seed sample inventory on the host, issue a receipt from Android once, verify total and stock on a separate owner session, and check repeat requests or interruption cannot double-charge or duplicate the sale. Force-stop/relaunch, sign in again if needed, and verify the exact durable receipt and stock on the host.
3. Interrupt the network before and after submission. Offline or failed requests must not display success for an uncommitted sale. Reconnect and verify authoritative receipt status before repeating any request. Test stale sessions, role revocation, and a second independent synthetic host; reject cross-host access and do not mix company records.
4. Upgrade the installed app with the same signing identity (higher version code) while keeping its app data. Verify saved host configuration or documented reauthentication, and that host records remain intact. Test preview-to-production migration explicitly when application ID changes; do not pretend a different package inherits local settings.
5. Recovery is host-owned. From a permitted synthetic owner session, export an encrypted populated backup, verify its contents are confidential, restore into a clean independent host and reconnect the client. Check exact financial/inventory records before and after; wrong key, altered or inconsistent backup, interrupted transfer, unauthorized staff, and overwrite refusal must preserve existing data. Do not claim Solo's local Android Storage Access Framework or automatic Drive synchronization for Team unless a separately tested Team feature actually supports it. If Google Drive is offered, verify the encrypted file's real provider round-trip and restoration; a manual upload or simulated picker is not unattended syncing.
6. Verify responsive navigation, accessible receipt controls, keyboard/touch use and rotation. Print or PDF only on supported native paths; test real supported receipts/print output and explicitly document unavailable functionality. No fake success, hidden test controls, debug package, unexpected permissions or customer data in logs. Re-run the exact signed APK gate after final packaging.

## Primary references

- Android signing: <https://developer.android.com/studio/publish/app-signing>
- Android versioning: <https://developer.android.com/studio/publish/versioning>
- Device testing and ADB: <https://developer.android.com/studio/run/device> and <https://developer.android.com/tools/adb>
- Network security configuration: <https://developer.android.com/privacy-and-security/security-config>
- Native WebView print: <https://developer.android.com/training/printing/html-docs>

Release remains blocked until all applicable independent gates, including actual installed signed bytes and clean-host recovery, have passed.