# ShopX Solo: production APK release gate

## Identity and signing

Choose a stable **production** application ID before signing the first public APK. The existing `me.arnite.shopx.solo.preview` build is a separate app. Let a stable owner-controlled signing key sign production APKs privately; use only its public certificate SHA-256 in a verification job. Upgrade the same package with the same signer and higher version code. A separate production package does not inherit local preview data; do not uninstall or clear the preview. If anybody entered real records in preview, first verify an encrypted export on its same-key preview update and restore it into the production package as a separate company.

GitHub may host a self-distributed, owner-signed APK once intended-device testing passes. Google Play adds enrollment, version-specific target API rules, and app bundle/signing setup; its upload certificate need not match installed signing certificate.

## Static CI (read-only, no publishing or private keys)

Run `verify-release-apk.sh <package-id> <owner-public-cert-sha256> <candidate.apk> [<previous.apk>]` with the official SDK's build tools. Supply `RELEASE_CHANNEL=play` for the Play target-SDK check. Do not schedule a publish job from a static gate alone. Validate the source commit, reproducible bundle and APK checksum separately. Keep unsigned inputs, build records, and test captures private.

## Android runtime and device sign-off (mandatory)

Test the exact APK and record its SHA-256. Use one physical Android device plus a disposable Android emulator on a supported runner; cover an older supported Android/WebView and a recent one. Have the owner independently verify real Google Drive picker behavior on a phone. Use synthetic sample records only. Test different Android system locales and portrait/landscape.

1. Fresh install and first start with no network. Use Settings and an offline sale with sample inventory; verify receipt totals, WASM startup, rotating/relaunching the activity, and persistence after process death. Installed app data is separate from the user's browser.
2. On separate disposable device state, install the *previous production artifact* and create a distinctive sample transaction. Install the candidate in-place with `adb install -r`, without uninstalling, clearing data, forcing a downgrade, or allowing a test-only APK. Validate data/status after app restart; independently test preview-to-production export/import when changing application ID.
3. Save an encrypted backup to Downloads through the system picker; confirm literal app data and passphrase are absent from the saved JSON. Reopen it, cancel both pickers, test a provider error and wrong/malformed/oversize files. Verify wrong passphrase and ciphertext alteration do not import records; with the correct passphrase review and restore into a separate company, leaving the original unchanged. Verify after restart. Confirm the file size limit is acceptable and represented accurately.
4. On a physical phone with Google Drive configured, confirm it appears in Android's document picker. Save the encrypted file then independently check it has synchronized in Drive before claiming it was uploaded. Select it through the system picker and restore. No app Google credentials or embedded OAuth; explain that provider availability and synchronization are Android/Drive responsibilities.
5. Implement native print and test actual A4/A5 and supported receipt roll printers/PDF, not just web `window.print()`. Verify camera permission only after request, management of product image picking if advertised, and manual barcode fallback with camera denied. Until implemented, hide/deactivate those actions in native mode and document that limitation.
6. Confirm no debug certificate or placeholder label, no unintended OS permissions or outbound connections, no bypass for file access, and no production data in logs. Re-run the signed artifact identity gate after the last packaging change.

## Primary references

- Android signing and upgrades: <https://developer.android.com/studio/publish/app-signing>
- Android package versioning: <https://developer.android.com/studio/publish/versioning>
- Android hardware tests and ADB: <https://developer.android.com/studio/run/device> and <https://developer.android.com/tools/adb>
- Android Storage Access Framework: <https://developer.android.com/training/data-storage/shared/documents-files>
- Native WebView print: <https://developer.android.com/training/printing/html-docs>
- Play target API policy: <https://support.google.com/googleplay/android-developer/answer/11926878>
