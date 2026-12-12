# ShopX TRP Team Edition · Feature reference

This edition runs one shared company on a privately operated server. It uses the existing ShopX interface, adds invite-only staff accounts, and stores accounting data in a single server database. The browser-only edition is separate and does not sync live transactions with Team Edition.

## Who can do what

| Role or permission | What it permits | What it does not permit |
| --- | --- | --- |
| Owner | Set up the company, manage staff and permissions, change payment destination, view and edit the books, manage inventory and exports | No automatic bank settlement check, cloud backup or remote Internet deployment |
| Cashier template | Create paid sales, see the sellable catalogue, reopen own receipts | Change products or stock; sell on credit or with discounts; view other staff receipts, or the books |
| Accountant template | Read posted financial reports, trial balance, chart, ledger and stock reconciliation | Sell, edit stock or books, see underlying bills, export or restore the company, manage staff or settings |
| Inventory viewer template | Read catalogue and quantities; view low-stock alerts | Edit products; move stock; see product cost; issue receipts |
| Stock manager template | Create/edit/archive products, change quantities, see stock costing and movements, view low-stock alerts | Open the accounting dashboard or see customer payments and receipts |
| Counter lead template | Cashier flow, read inventory and see low-stock and high-cash alerts | Edit inventory or view financial books |
| Custom role | Choose POS, inventory view, product edits, stock movement, low-stock alert, high-cash alert or read-only books. Read-only books can combine only with inventory view or alerts. | Owner-only actions are never assignable; staff do not create new companies |

Bulk [product CSV import](Bulk-Product-Import.md) adds new items after preview and is available to staff who can edit products. Imports start at zero stock. [Sales transfer](Sales-Transfer.md) is owner-only, creates current-day paid walk-in receipts under the listed constraints, and does not move money. Reporting CSV files are separate.

Only the owner can create custom roles, invite someone, change their role or revoke them. Each invitation expires after 24 hours. A signed-in person loses server access when the owner revokes it; changed permissions are checked on the next request. A staff role is not a clone of the owner's account.

## Accountant access

Use **Settings → Manage staff → Accountant** or **Add custom role → Read-only books**. If a custom role named Accountant already existed, it is preserved; look for the built-in **Template** with the read-only books permission. A custom role cannot combine that permission with sales, product changes or stock movements. The server also rejects conflicting selections.

- **Reports** opens with profit and loss, balance sheet, closing trial balance and the 50 most recent postings within the period. Select an account for its ledger. Profit and loss uses both dates; closing figures include earlier balances.
- **Chart of accounts** lists groups, ledger names and cost centres, without edit actions. **Ledger explorer** supports date and cost-centre filters plus debit/credit drill-down. Journal references here are report numbers, not original receipt or voucher identifiers.
- **Inventory accounting** compares on-hand value by SKU to all posted Inventory entries. This is a live reconciliation, not historical valuation. The optional inventory-view permission adds sellable catalogue details.
- **Privacy boundary:** the server supplies posted account amounts, names of accounts, groups, cost centres and items, SKU, quantities, reorder points and costs. It withholds source bills, payment records, notes and descriptions, party lists, raw bank feeds, full store settings, audit trails, staff records and planning entries. In place of document-level aging, the reviewer sees a closing trial balance. Do not put confidential details in visible account, centre or product names.
- The app does not offer these reviewers CSV report exports or backup access. This cannot prevent someone from copying what they can see. Grant financial access only to trusted people. Refresh after a role change; revocation blocks subsequent requests but cannot erase already viewed data.

The Accountant role can see accounting names, such as custom ledgers and cost centres. Avoid entering unnecessary personal information in those names. It does not receive the party directory, raw receipts or free-text posting references.

## Checkout and stock

- **Point of sale:** start a bill, filter by category or search by name or SKU, scan with a supported camera or handheld reader, or enter a barcode manually. Basket quantities and the running total stay in view. Staff with product permissions can enter a missing item's details without clearing the bill. Owners may apply discounts or create an on-account sale. Staff use their own login and issue paid bills only.
- **Inventory:** create a SKU and optional barcode, set unit price and tax, set a reorder point, and receive or remove stock with a reference. Stock managers see moving weighted-average value. Archiving keeps the SKU's historical records rather than erasing them.
- **Physical count:** the owner can [review and post a counted quantity](Physical-Count.md) for one active SKU against the live company revision. Differences adjust Inventory and Stock adjustments, never drawer cash.
- **Low-stock alerts:** a non-archived product appears if on-hand quantity is equal to or lower than its reorder threshold. This is an in-app alert, not an email or push notification.
- **High-cash warning:** the owner sets the opening float and warning amount. The estimate is the opening float plus today's posted cash inflow minus posted cash outflow. If the estimate exceeds the threshold, designated staff see a warning but do not see book totals. It is not a cash count, nor does ShopX move any money.
- **Receipts:** a completed checkout issues one receipt, reduces stock and posts ledger entries together. A retry with the same action key doesn't re-issue it. Stale checkout data must be refreshed and reviewed. Choose 58 mm or 80 mm receipt layout via the system print dialog. Browser printing depends on the printer and operating system.
- **UPI:** the owner enters the merchant VPA from their bank or payment provider. Staff select UPI and get a QR for the server's current bill amount. Scanning the QR does not mean paid. Check the credit in the merchant account, enter the bank transaction reference and manually confirm to issue a receipt. See [UPI checkout](upi-checkout.md). No payment gateway or bank API is connected.

## Exact accounting calculations

Amounts are integer paise, not floating-point currency. For a basket-wide discount, compute each item's exact proportional share, round down, and distribute remaining paise to the largest fractional remainders. SKU breaks ties, so scanning the same products in a different order cannot shift the tax total. Partial returns allocate the change between successive cumulative shares, so all returned parts add up to the original amount. The automated tests check thousands of deterministic cases and compare the JavaScript and compiled Rust calculations on rounding, ledger movements and returns.

## Owner workflows

| Screen | What it does |
| --- | --- |
| Working desk | Sales, reorder and open-order review; links to the main registers and reports |
| Orders | Save quotes, track open orders and fulfil at the quoted value |
| Purchases | Receive supplier deliveries, track purchase orders, post supplier bills, pay balances and record purchase returns |
| Parties | Maintain customer/supplier records, terms and customer credit limits |
| Vouchers | Post balanced vouchers, define types, and create linked reversals |
| Chart of accounts / Ledger explorer | Manage groups and ledgers, review postings and trace source entries |
| Accounting | Reconcile drawer cash, record expenses, collect customer payments and review sales, voids and returns |
| Inventory accounting | Owner and Accountant tie-out of exact stock values to the posted Inventory ledger, with signed variance, latest entries and drill-down |
| Bank feed | Preview CSV statements, skip duplicates and match posted non-cash payments. Not a live bank connection |
| Reports / Planning / Close review | View trial balance and key financial statements, aging, budgets, scenarios, cost-centre activity and period-close checks |
| Verification / WhatsApp desk | Verify a receipt in the currently signed-in company, or prepare a draft reply for manual sharing |
| Settings | Store header, alert threshold, role templates and staff, UPI destination and portable backups |

ShopX records ordinary business data, not statutory GST filing, e-invoicing or bank settlement. Level of access, workflows and records should be checked against your business and tax requirements before use.

## Project brief: coverage and gaps

- **Stock and valuation:** included as quantities, reorder points, stock movements and moving weighted-average value. Product IDs and SKU/barcode uniqueness are checked.
- **Transaction automation:** a checkout posts stock, accounts and a unique receipt together; orders have their own IDs and backlog. There is no automatic charge, bank transfer, or bulk scheduler.
- **View-only bank:** CSV import and reconciliation only; no live bank connector or ability to move funds.
- **WhatsApp bot:** draft replies and manual sharing are included; an automated bot needs separate WhatsApp Business integration and isn't included.
- **Receipt verification:** receipt code and phrase can be checked within the signed-in company. There is no public lookup across companies.
- **Accounting scope:** double-entry and small retail operations; not full Tally parity.
- **Implementation:** Rust/WebAssembly handles paise rounding and calculation in the browser; the shared service is Node.js and uses integer-paise-equivalent calculations server-side. Source with the dual SPDX notice is MIT or Apache-2.0; third-party notices remain separate.
- **Interface:** follows [Apple’s materials guidance](https://developer.apple.com/design/human-interface-guidelines/materials) by limiting blur and tint to floating navigation, keeping work surfaces opaque, preserving keyboard focus and providing reduced-motion and reduced-transparency fallbacks. A browser approximation, not the native Apple material.

## Security and release limits

- Passwords are verified on the server and only per-password salted scrypt hashes are stored. A salt is random and can be stored beside the hash; its purpose is uniqueness, not secrecy. A password is transiently processed at sign-in rather than stored or logged. Use strong unique passwords because no password hash can guarantee resistance to all guessing.
- The server uses parameterized SQLite queries, server-side permission checks, signed-in cookies restricted to the first-party origin, origin checks for writes and bounded request/body/authentication rates. HTTPS is required beyond your own computer. Rate limits reduce routine overload; a public or distributed attack requires an upstream firewall and DDoS protection. This release is intended for a trusted private LAN.
- Team Edition is single-company, with one owner and named staff. It does not use ChatGPT login. It does not provide Google login, cloud sync, Internet hosting, automatic Google Drive backups, background payment verification, or a fallback login from an offline phone.
- Keep database backups and restore a full copy on an isolated machine; the JSON company export excludes staff logins. The database is not disk-encrypted by ShopX. Use protected OS credentials and encrypted storage. See [Team Setup](Team-Setup.md).
- Do not call a release production-ready for your store until the tests in [Release checklist](Release-Checklist.md) pass in the actual environment.
