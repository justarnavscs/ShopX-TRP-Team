# ShopX TRP Team Edition · Release checklist

## Automated

1. On Node.js 24, run `npm test` for the ERP and shared server tests. They use synthetic data and a temporary SQLite database.
2. For browser tests, run `npm ci`, `npx playwright install chromium` and `npm run test:browser`. The browser test opens separate desktop and mobile-size sessions for an owner and invited cashier.
3. Run `cargo test --locked --manifest-path rust-core/Cargo.toml` if testing the Rust source. The Node suite also runs a smoke check of the compiled WebAssembly artifact.
4. Verify the GitHub checks passed for the exact commit you plan to run. The host matrix runs the Node suite on Windows, macOS and Linux, including launcher start/stop, duplicate-host refusal, synthetic migration, owner login and restart. Browser tests on Ubuntu use Chromium with emulated viewports, not real phones. Check whether the certificate fixture was skipped when OpenSSL was absent.
5. On each supported host, run `node team/server.mjs --check`, launch from the extracted folder and close with `stop`. Re-extract to another location and confirm the same test company survives under the same OS user. Practice migration on a **copy**, and check re-login and invitation renewal. See [Team setup](Team-Setup.md).

## On your real equipment before going live

- **Private access:** Verify trusted HTTPS from the host and at least one Android device over the office Wi-Fi. Ensure the app cannot be reached from an untrusted network. Do not port-forward it.
- **Owner and staff:** Start a test company. Use separate browser profiles. Check the owner, cashier, inventory viewer and any custom roles. Try a role change or revocation while a staff tab is open. Confirm there is no signup or company-creation option for staff.
- **Read-only review:** invite an Accountant, compare trial balance, posted results and inventory ledger with the owner, and inspect a posting. Confirm no posting, export, staff or backup controls. Change the role to Inventory viewer, refresh and check that financial data is gone.
- **Two registers:** Have two people add the last unit at the same time. Exactly one sale should complete. On the other, the error should be clear and stock should not go negative.
- **Inventory:** Receive and remove stock, cross the reorder threshold and confirm the alert. Review whether your team did or did not see stock value according to its role. As owner, open **Inventory → Review valuation** and verify the stock register matches the posted Inventory account.
- **Cash:** Set a test threshold using a known opening float, cross it with a cash sale, and compare the result with the actual drawer count. Verify non-cash sales do not add to drawer cash.
- **UPI:** Use your own approved merchant VPA. Confirm the QR shows the intended merchant and exact amount in the payment app before paying. Confirm the merchant account actually received the money before recording it in ShopX. No live UPI transfer is part of the automated suite.
- **Camera and receipt:** Try the specific phone, camera and browser, and your configured scanner. Verify the exact printer, paper width and operating-system print dialog. Do not infer support from a desktop print preview or from the reference video.
- **Imports:** Try a CSV with one invalid row, a duplicate barcode, and a repeat sales reference. Verify a blocked import posts nothing, a confirmed catalogue import starts at zero stock, and an exact sales replay does not issue a second receipt.
- **Recovery:** Make an encrypted data-only export and a protected full backup. Confirm an incorrect passphrase changes nothing. Restore the encrypted company snapshot into a separate empty test host, then compare receipt count, stock and trial balance. Staff accounts are not included in the encrypted data-only restore. Never practice over the live database.
- **Operations:** Decide who will maintain the server and certificates, apply security updates, monitor disk space and verify backups. Keep your original records until you have verified migration.

The test suite reduces known regressions; it is not a claim that the software has no bugs or an independent production security audit.

## Linux amd64 installed host candidate

The draft GitHub workflow **Verify installed Team Linux DEB** builds an unsigned, non-publishing Debian package using the pinned Node 24.24.0 runtime (including upstream license). It installs the package on Ubuntu 24.04 and runs the actual `/usr/bin/shopx-trp-team` entry point as an ordinary user, without using the tool-cache Node in the host's PATH. It exercises setup, a synthetic sale, duplicate retry, encrypted data-only backup, rejection of inconsistent recovery, clean destination restore and restart comparison. This is a local host launcher, not a full native desktop client: open the printed HTTP loopback address in a browser. For LAN deployment follow the existing trusted TLS/private-IP instructions.

The package installs no privileged service, does not start the host automatically, and does not place business data in package directories. Keep the default per-user private data directory or use an explicit private `SHOPX_DATA` path. Stop the host before upgrading or removing software; take and verify encrypted backups first. This workflow does not certify package signing, previous-release upgrade/rollback, physical printing, Windows/macOS/Android installers, or release clearance. A passing candidate is not a public release.
