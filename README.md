# ShopX TRP Team Edition

Self-hosted retail workspace for billing, stock, purchases and bookkeeping. One company database is shared by the owner and invited staff. No ChatGPT or Google sign-in is required. The original account-free browser app remains separate.

- [Team Edition: install, invite staff, migrate and back up](docs/Team-Setup.md)
- [Features and staff permissions](docs/Feature-Reference.md)
- [Roadmap](docs/Feature-Roadmap.md) and [physical stock counts](docs/Physical-Count.md)
- [Bulk inventory CSV](docs/Bulk-Product-Import.md), [new customers CSV](docs/Bulk-Customer-Import.md) and [paid-sales transfer CSV](docs/Sales-Transfer.md)
- [Production release checklist](docs/Release-Checklist.md)
- [Full user guide for the account-free version](docs/User-Guide-Account-Free.md)

- [Customer Khata and reminder drafts](docs/KHATA.md)
- [Receipt printing and PDF](docs/Receipt-Printing.md)
- [Khazana comparison and reliability checklist](docs/Khazana-Reference.md)

## Start on a computer

Install Node.js 24 LTS. Extract the entire project and run `node team/server.mjs --check` from its directory. **Upgrading?** Check the data path first: older `.shopx-team` databases need an [explicit selection or verified copy](docs/Team-Setup.md#data-location-and-upgrading-a-previous-team-installation). New installs store data in your OS profile, outside the app folder.

- **Windows:** double-click `start-team.cmd`.
- **macOS:** run `sh ./start-team.command`.
- **Linux:** run `sh ./start-team.sh`.
- **All three:** `node team/server.mjs` works directly. To shut down, type `stop` and press Enter in the server terminal and wait for **ShopX stopped.**

Open the exact address printed in the terminal, normally `http://127.0.0.1:8787/`. Use the private setup code in that terminal to create the owner account once. Team Edition is not hosted by default; the computer running it must stay on for staff to access it. For phones on the same Wi-Fi, follow the trusted HTTPS configuration in the linked Team Setup guide.

Staff join via one-time private invitations from **Settings → Manage staff**. Choose a role template or create a custom role. Use **Accountant** to review financial reports, ledgers and stock valuation without write access. The owner controls book edits, payment destination, invitations and backup. One company per server is supported.

## Run the account-free edition and verify

Use Node.js 24 or newer for the automated checks. Run `node --test test/*.test.mjs`. To open the UI locally, run `python3 -m http.server 8000 --directory dist` and open `http://localhost:8000/`. For the account-free edition only, serve the contents of `dist/` over HTTPS. Static hosting does not run the Team Edition API. Supported browsers can install it as a web app. Offline use becomes available after the first successful asset cache.

The Rust engine is included as `dist/shopx-money.wasm`. Rebuild it with:

```sh
rustup target add wasm32-unknown-unknown
cargo test --locked --manifest-path rust-core/Cargo.toml
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path rust-core/Cargo.toml
cp rust-core/target/wasm32-unknown-unknown/release/shopx_money.wasm dist/shopx-money.wasm
```

## Included workflows

| Area | What works |
| --- | --- |
| Billing | Barcode or SKU checkout, customer accounts, flexible item-subtotal discounts, saved quotes, unique receipts, payments, voids, returns and a verification code and phrase |
| Purchases | Supplier master, purchase orders, receiving stock, purchase bills, payables, partial payments and purchase returns |
| Accounting | Configurable account groups and ledgers, four built-in voucher types and custom variants, linked voucher reversals, cash counts, customer credit limits, and a period lock |
| Inventory | SKU and barcode catalogue, stock movements, reorder alerts and moving weighted-average valuation |
| Reports | Date-filtered financial statements, ledger explorer with running balances and source postings, bill aging, day book, close review, and CSV exports |
| Planning | Cost-centre allocations, budget versus actual by ledger or group, and separate scenarios with optional promotion to the live books |
| Bank | Review a CSV before import, skip duplicates, then match a posted non-cash payment. This is a view-only statement workflow |
| WhatsApp | Local reply commands and drafts that the operator can choose to share |
| Privacy | Separate browser-local companies, local exports, optional encrypted Google Drive backups, and module visibility previews |
| Devices | Responsive views with desktop and mobile navigation, glass or solid appearance, and the browser's print and install workflows |

## Accounting workflow

1. In **Chart of accounts**, create the ledgers and account groups that match your business. System control accounts receive automatic postings from their respective registers.
2. In **Vouchers**, fill debit and credit lines. Use the running difference to balance the entry, and allocate a line to a cost centre when needed.
3. In **Planning**, compare income or expense budgets to postings. Scenario vouchers affect the selected projection only until you explicitly post them.
4. From **Reports** or **Accounting**, open a ledger and trace individual postings to source receipts, purchase bills, or vouchers. Use **Close review** to check control balances and cash movement before applying the date lock in Settings.

## Optional encrypted Google Drive backup

Enable the Google Drive API for a Google Cloud project. Create an OAuth 2.0 **Web application** client and put the exact ShopX HTTPS origin under **Authorized JavaScript origins**. If your Google OAuth app is in testing, add the participating Google accounts as test users. Paste the public client ID into **Settings → Google Drive backups**. ShopX needs no OAuth client secret. The Google connection is separate from using ShopX and the token expires in memory.

ShopX asks only for the `drive.file` scope. Backups contain an AES-256-GCM encrypted company snapshot with a fresh salt and IV, keyed locally using PBKDF2-SHA-256. The backup and restore passphrase and its plaintext records are kept on the device. Do not lose the passphrase. Drive restores create a separate company and leave existing books available.


## Scope

The public URL delivers code only. Export a local copy or use optional encrypted Drive backups to recover or transfer a company between devices. Role previews configure the interface and do not isolate users sharing one browser profile. Live banking and automated WhatsApp replies require external provider configuration. Indian statutory GST filings, e-invoicing, payroll, manufacturing and full TallyPrime parity are beyond this edition. Tax fields and printed records are for internal accounting.

The original ShopX implementation is available under **MIT OR Apache-2.0**. See `dist/MIT.txt` and `dist/Apache-2.0.txt`.
