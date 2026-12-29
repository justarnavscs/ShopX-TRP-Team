# Independent ShopX release clearance

This gate is deliberately read-only. A calendar date, a draft, an old CI run, a ZIP, or a green self-test is not clearance. There are no release-write permissions and no publishing API calls. Both editions must be independently cleared, then the repository owner can publish the exact checked drafts through GitHub without an AI subscription.

## Preparation
- Freeze each exact candidate on main. Complete all independent acceptance-ledger checks using synthetic data, including restore into a clean installation; collect links to evidence. Verify actual signed native installers on supported OS, their hashes, release notes, migration, rollback and recovery. An absent native target blocks this release rather than silently dropping the target.
- Make a stable, **draft** GitHub release for the candidate. Precreate the stable tag pointing to the exact full commit SHA (tag is not a preview); set draft target commitish to that full SHA. Upload the actually verified assets, including Edition/version in each installer filename, and SHA256SUMS.txt containing their hashes. The gate streams each draft asset from the GitHub release API without executing it, verifies downloaded length and SHA-256, and checks the SHA256SUMS.txt manifest includes every nonmanifest asset exactly once (lowercase hex, two spaces or space/asterisk, bare exact filename; no directories). The gate limits each asset to 1 GiB, total to 2 GiB, manifest to 64 KiB, and each download to 90 seconds; exceeding a limit or an unavailable binary download blocks clearance. These limits require explicit review if actual installers exceed them. Required: Windows EXE, macOS DMG, Linux Debian and AppImage, Android APK. Never regenerate or substitute files after independent QA.
- A successful Verify ShopX push run must be for the candidate SHA on main. Current baseline has no exact current-main run; use a fresh candidate and verify the job matrix. Additional required jobs must pass, not skip. Any future renaming of CI jobs must be reviewed and reflected in this gate.
- Copy a template receipt below into docs/release-gate-receipt.json in a **separate review PR after the candidate is frozen**. Use actual GitHub release IDs, exact SHA-256 digest values (with sha256: prefix), integer sizes, and exact evidence links. Provide every required category listed in scripts/qa-release-clearance.mjs; never mark pending or simulated work pass. Verify both editions' hashes and evidence together.

## Owner clearance
1. Make a placeholder comment on the existing acceptance ledger; capture its numeric comment ID in the receipt. Keep all private details out of the public ledger. 
2. After QA reviews the complete receipt, merge the receipt-only PR into main. Ensure the candidate is still an ancestor of main. From GitHub on your phone, run **Actions → Independent release clearance → Run workflow → main**. Open the clearance job log and copy the `Receipt SHA-256:` value. This first run must fail while your approval is missing; it prints the digest of the exact committed bytes without printing the receipt. Do not mistake that output for clearance. A receipt is not the software candidate.
3. Owner justarnavscs edits their placeholder comment with exactly:
   `APPROVE SHOPX RELEASE owner/repository <64 lowercase hex receipt SHA256>`
   Use the actual repository and receipt hash, not the placeholders. This pins owner approval to the full receipt, including CI, both candidate identities, and the asset digests. The gate verifies that the comment is on the appropriate acceptance ledger and from the repository owner. Removal or modification blocks verification.
4. Run Actions → Independent release clearance → Run workflow, branch main. If blocked, **do not publish**. A successful clearance validates metadata, owner receipt, downloaded asset hashes and checksum manifest, then rechecks draft metadata and approval after downloading. For Windows and Android it additionally verifies a dedicated production qualification run and proof of exact signed bytes; other signing certificates, notarization, accounting and recovery still need independent evidence. Independently verify signatures and signer identities on supported platforms and link that evidence in the receipt. It does not make mutable drafts immutable. Scheduled Jan 19 readiness checks are best effort and may be delayed.
5. On January 19, run both gates again, verify the latest candidates, counterpart SHA, owner receipt and asset manifests, check that no blocking finding has reopened, and immediately publish both verified drafts via GitHub Releases. Do not change the drafts between checking and publishing; if anything changed, recheck and obtain new approval. This is an intentional human stop against partial cross-repository publication; no extra credential or ChatGPT subscription is required. Do not publish if either edition is blocked. GitHub repository owners still control the release page: this workflow does not claim to technically prevent a user manually bypassing the checklist.

## Receipt skeleton (intentionally incomplete; never commit as approved)
```json
{
  "schema": 1,
  "repository": "replace with owner/repo",
  "release_date": "2027-01-19",
  "status": "pending",
  "candidate_sha": "",
  "other_edition_sha": "",
  "tag": "",
  "release_id": 0,
  "verify_run_id": 0,
  "approval_comment_id": 0,
  "evidence": [],
  "native_qualification": [],
  "assets": []
}
```
Each evidence item: category, status, reference (specific GitHub workflow run or comment/review). Each asset: name, size, digest. The gate refuses this skeleton.

## Windows and Android production proof contract (required before clearance)

This review-only gate adds a mandatory receipt field `native_qualification` containing exactly one object for each platform (windows, android):
`{platform, run_id, job_id, asset, digest, signer_sha256}`.
The installer asset and SHA-256 must exactly match the approved release asset. Each signer_sha256 is the lowercase SHA-256 of the intended production certificate, independently reviewed and bound by the owner receipt. Exactly one EXE and APK are allowed until a reviewed multi-architecture policy is defined; no other platform requirement changes.

The currently available QA workflows do not satisfy this contract. The primary developer must implement and review the dedicated production workflow `.github/workflows/qualify-native-release.yml`, dispatched on main at the frozen candidate SHA before receipt creation. Jobs must be named `production-windows-x64` and `production-android`. All jobs must complete successfully. The proof step `Emit signed native qualification proof` must run only after all actual checks pass, on the actual final signed bytes (not a second build). Hash those bytes immediately before install and after all native tests; both must equal the proof digest and release upload. Mark the installer-digest-stable check only after comparing both. It emits one bare log line:
```text
SHOPX_NATIVE_RELEASE_PROOF {"schema":1,"repository":"owner/repo","platform":"windows","candidate_sha":"<40 lowercase hex>","run_id":123,"job_id":456,"asset":"<exact installer filename>","digest":"sha256:<64 lowercase hex>","signer_sha256":"<64 lowercase hex>","signing":"production","qa_key":false,"checks":["authenticode-trusted","timestamp-valid","installer-digest-stable","installed-runtime","checkout-restart","encrypted-restore","upgrade"]}
```
For Android, checks must be exactly `apksigner-verified`, `production-package`, `production-key-pinned`, `installer-digest-stable`, `installed-runtime`, `checkout-restart`, `encrypted-restore`, `upgrade`; confirm non-preview package, owner-approved stable signing-key fingerprint and same-key upgrade with populated synthetic data. Windows must confirm valid Authenticode chain and trusted timestamp; actual signed installer and upgrade should be tested with synthetic data, not unsigned staging installer. Both need genuine accounting persistence/recovery evidence. Reject QA keys and unsigned installers; compare signing fingerprint to independently approved production configuration, never derive expected fingerprint from the candidate itself. If no key or trusted issuer exists, fail. Do not emit proof from a skipped or simulated step, or echo it as a command.

The gate verifies the actual run ID, workflow path, candidate main SHA, successful latest jobs, exact job identity, named proof step, and one timestamped bare proof line from GitHub's authenticated job logs. It checks the proof fields against the owner-approved receipt and streams/hash-checks the uploaded stable draft assets separately. This is a trust bridge to the reviewed production workflow, not an independent cryptographic Authenticode or APK signature verifier: the workflow's implementation and signer identity still require review. Missing workflow or proof, stale run or job, QA mode or mismatched bytes blocks clearance. No production signing workflow, credentials, certificate or actual release proof is provided by this PR. Keep private keys out of receipts, logs and repository.
