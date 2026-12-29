# Signed native qualification (review-only)

The manual workflow `.github/workflows/qualify-native-release.yml` is a read-only preflight toward the independent release clearance. It cannot sign, upload or publish a release. Only an owner manual dispatch on trusted main is eligible. The inputs are two JSON records (Windows and Android), each approved by the owner; supply public signer SHA-256, no private keys or passwords.

Example shape (all placeholders must be replaced with actual approved metadata):
```json
{
 "signer_sha256": "<64 lowercase hexadecimal characters>",
 "package_id": "<Android production package only; omit for Windows>",
 "candidate": {"release_id": 1, "asset_id": 2, "source_sha": "<40-hex exact dispatched main commit>", "name": "ShopX-Edition-v1.0.0.apk", "digest": "sha256:<64 hex>", "size": 100},
 "previous": {"release_id": 3, "asset_id": 4, "source_sha": "<40-hex prior build commit>", "name": "ShopX-Edition-v0.9.0.apk", "digest": "sha256:<64 hex>", "size": 100}
}
```
Use .exe names for Windows. Both assets must exist in private draft releases in the same repository; do not publish a predecessor for testing. Retain the same approved production signer and package identity. On first production release, the predecessor may be a privately signed production-format candidate with lower version and synthetic records only. No account or customer records may be used. The GITHUB_TOKEN is supplied only to the acquisition step; it must not reach the downloaded application.

Acquisition checks exact repository, main dispatch SHA, draft source and asset membership; verifies exact size, metadata digest and streamed SHA-256; rejects redirects outside the expected GitHub asset delivery hosts and never forwards the token to the redirect target. The Windows runner verifies valid Authenticode, timestamp, owner signer fingerprint, SignTool policy and exact data, then tests installed synthetic checkout/restart and encrypted recovery with the existing test harness. The Android runner uses the actual Android signing/manifest gate against candidate and predecessor to require the approved signer, production package, nondebug build and higher version. It does not yet execute actual production Android checkout/recovery.

**Intentionally blocked:** both jobs fail at the proof step. The Windows cross-version adapter must install the earlier signed EXE, check actual installed provenance and version, seed a synthetic transaction, update in place to the candidate, then independently verify accounting/inventory/recovery and exact predecessor/candidate bytes. The Android runtime adapter must install the earlier signed APK on a disposable tested device, seed a transaction via native UI, update the exact candidate with adb install -r, verify restart persistence/restore and reject wrong passphrase or unauthorized Team access; actual physical provider checks remain separately required. No same-version reinstall or merely opening the desk substitutes for checking populated cross-version records. The current narrow Windows tests start empty; do not invoke them as if they were an upgrade adapter.

Once independently implemented and reviewed, the named proof step may emit the existing `SHOPX_NATIVE_RELEASE_PROOF` exact schema only after all actual checks pass, including before/after hashes and actual signature verification. The log is not an independent cryptographic trust anchor: clearance checks trusted exact-main workflow/job/receipt identity and uploaded bytes; manual owner approval and reviewed producer workflow remain essential. No current native release qualification or production signing is represented by this draft. The original all-platform final release gate is unchanged.
