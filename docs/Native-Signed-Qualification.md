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
Use .exe names for Windows and include a `version` field (strict numeric major.minor.patch) on each Windows asset object. Both assets must exist in private draft releases in the same repository; do not publish a predecessor for testing. Retain the same approved production signer and package identity. On first production release, the predecessor may be a privately signed production-format candidate with lower version and synthetic records only. No account or customer records may be used. The GITHUB_TOKEN is supplied only to the acquisition step; it must not reach the downloaded application.

Acquisition checks exact repository, main dispatch SHA, draft source and asset membership; verifies exact size, metadata digest and streamed SHA-256; rejects redirects outside the expected GitHub asset delivery hosts and never forwards the token to the redirect target. The Windows runner verifies valid timestamped Authenticode and SignTool policy with the owner-pinned certificate fingerprint, exact dispatch job identity and strict increasing version. It installs the predecessor first, seeds a synthetic sale, upgrades in place, checks installed build metadata, accounting, inventory, receipt and session persistence, new idempotent sale, independently restored encrypted workspace, invalid/overwrite refusal and exact before/after installer hashes. The proof line is emitted only after the actual harness succeeds and bytes are rechecked. A PR-only synthetic negative workflow checks metadata, proof, draft acquisition and actual signature rejection of unsigned and changed fixtures.

**Intentionally blocked:** the Android proof step still fails until an independently verified native signed predecessor-to-candidate runtime and recovery adapter exists. This draft does not demonstrate any real production signature, trusted-main dispatch, actual signed upgrade or commercial clearance. Physical device/provider qualification and independent clearance remain required. The original all-platform final release gate is unchanged.
