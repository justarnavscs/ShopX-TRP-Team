# ShopX TRP Team Edition

Self-hosted retail workspace for billing, stock, purchases and bookkeeping. One company database is shared by the owner and invited staff. No ChatGPT or Google sign-in is required.

## Choose your edition

- **Team · Multiple staff on one company.** This is the self-hosted edition. [Quick start](#start-on-a-computer) · [Full setup guide](docs/Team-Setup.md)
- **Solo · One operator on one device.** Use the separate browser app without staff accounts or a shared server. [Solo repository and quick start](https://github.com/justarnavscs/ShopX-TRP#choose-your-edition)

The editions do not sync with each other.

- [Features and staff permissions](docs/Feature-Reference.md)
- [Roadmap](docs/Feature-Roadmap.md) and [physical stock counts](docs/Physical-Count.md)
- [Bulk inventory CSV](docs/Bulk-Product-Import.md), [new customers CSV](docs/Bulk-Customer-Import.md) and [paid-sales transfer CSV](docs/Sales-Transfer.md)
- [Production release checklist](docs/Release-Checklist.md)
- [Solo user guide](docs/User-Guide-Account-Free.md)

- [Customer Khata and reminder drafts](docs/KHATA.md)
- [Receipt printing and PDF](docs/Receipt-Printing.md)
- [Khazana comparison and reliability checklist](docs/Khazana-Reference.md)

## Start on a computer

Install Node.js 24 LTS. Extract the entire project and run `node team/server.mjs --check` from its directory. **Upgrading?** Check the data path first: older `.shopx-team` databases need an [explicit selection or verified copy](docs/Team-Setup.md#data-location-and-upgrading-a-previous-team-installation). New installs store data in your OS profile, outside the app folder.

- **Windows:** double-click `start-team.cmd`.
- **macOS:** run `sh ./start-team.command`.
- **Linux:** run `sh ./start-team.sh`.
- **All three:** `node team/server.mjs` works directly. To shut down, type `stop` and press Enter in the server terminal and wait for **ShopX stopped.**

Open the exact address printed in the terminal, normally `http://127.0.0.1:8787/`. Use the private setup code in that terminal to create the owner account once. Team Edition is not hosted by default; the computer running it must stay on for staff to access it. For phones on the same Wi-Fi, follow the trusted HTTPS configuration in the linked Team Setup guide. The [Android preview client](android-preview/) also connects to an already configured Team HTTPS server; it does not host a company.

Staff join via one-time private invitations from **Settings → Manage staff**. Choose a role template or create a custom role. Use **Accountant** to review financial reports, ledgers and stock valuation without write access. The owner controls book edits, payment destination, invitations and backup. One company per server is supported.

## Verify and build

Use Node.js 24 LTS and run `npm test` for the automated checks. Start Team Edition using the instructions above; serving `dist/` by itself does not run the Team server or its shared database.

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
| Privacy | Private server data, owner-only backup exports, passphrase-protected copies, and named staff permissions |
| Devices | Responsive views with desktop and mobile navigation, glass or solid appearance, and the browser's print and install workflows |

## Accounting workflow

1. In **Chart of accounts**, create the ledgers and account groups that match your business. System control accounts receive automatic postings from their respective registers.
2. In **Vouchers**, fill debit and credit lines. Use the running difference to balance the entry, and allocate a line to a cost centre when needed.
3. In **Planning**, compare income or expense budgets to postings. Scenario vouchers affect the selected projection only until you explicitly post them.
4. From **Reports** or **Accounting**, open a ledger and trace individual postings to source receipts, purchase bills, or vouchers. Use **Close review** to check control balances and cash movement before applying the date lock in Settings.

## Encrypted local and Google Drive backups

In **Settings → Encrypted backup**, set a separate passphrase and download a data-only JSON file. Team encrypts it in the owner’s browser with AES-256-GCM, a fresh salt and IV, and PBKDF2-SHA-256. The passphrase is never sent to the Team server or Google. Keep it separate from the file; there is no recovery if it is lost.

On supported secure desktop browsers, the owner can also create verified full-snapshot versions in a selected private folder while the tab stays open. [Encrypted folder backup and recovery guide](docs/Encrypted-Folder-Backups.md). This is not background or incremental synchronization.

Keep the file in protected local storage or choose **Google Drive option** for instructions to manually upload the encrypted file. To recover, download it and open **Settings → Import backup** on a separate, empty Team installation. Unlock it in the browser, check the company and record counts, then confirm. No Google account, automatic upload, or live sync is built into Team. The running SQLite database is not encrypted by this export. Use an encrypted host volume and see the [server backup guide](docs/Team-Setup.md#5-protect-the-server-and-recover).

## Scope

The separate Solo preview delivers code only. Team staff use the owner’s running Team host and cannot open Team records offline. Team backups are data-only and can only be recovered into an empty Team company. Live banking and automated WhatsApp replies require external provider configuration. Indian statutory GST filings, e-invoicing, payroll, manufacturing and full TallyPrime parity are beyond this edition. Tax fields and printed records are for internal accounting.

The original ShopX implementation is available under **MIT OR Apache-2.0**. See `dist/MIT.txt` and `dist/Apache-2.0.txt`.

Project updates: [The Studio ArnX on Instagram](https://www.instagram.com/thestudioarnx/).
