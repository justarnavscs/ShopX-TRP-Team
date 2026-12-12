# ShopX TRP User Guide

**Account-free web edition · December 2026**

[Open ShopX TRP](https://shopx-workspace.the-studio-a-7733.chatgpt.site/)

Start here if you run the counter, manage purchasing, keep the books, or need to move ShopX to a new device.

> **One browser, its own books.** This edition does not require ChatGPT, Google, or a ShopX account to open. It saves each company's records in the browser profile on the current device. Opening the same link on another device does not open the same company. A role preview is not a staff login.

## 1. Set up your workspace

1. Open the link in a normal Chrome or Edge window, or Safari on an Apple device. On a phone, use the browser rather than an in-app link preview, and tap the menu at the top left to see the full navigation.
2. The first time you open ShopX, **Overview** appears with a blank company called **My company**. For your first real store, go to **Settings → Store profile** and enter the store name, address, tax label and, if applicable, tax registration ID. Select **Save store profile**. ShopX saves the receipt header as it was when each receipt was issued.
3. To keep practice separate from real books, open the company picker at the bottom of the sidebar or choose **Settings → Companies**. Under **Start a separate company**, enter **Practice Counter** and select **Create company**. To switch back, open **Companies** and select the existing business under **Open a workspace**. Check the company name before entering data.
4. Return to **Settings → Backups and migration** to download a first backup. Keep the file outside the browser storage, in a location only authorized people can access.

**Find a screen fast:** tap the search icon at the top or press **/** on a keyboard. Use **Tab** to move between controls and **Escape** to close a dialog. Wide tables scroll sideways. In **About**, select **Reduce transparency** if the solid display is easier to read.

## 2. Practice one complete sale

Use **Practice Counter** for this exercise, not your live books.

1. In **Inventory → Add product**, enter **Sample Notebook**, SKU **NB-01**, unit price **₹100**, tax rate **0**, reorder point **2**, opening stock **10**, and opening unit cost **₹60**. Barcode is optional. Choose **Add product**. These rates are for practice only.
2. Open **Point of sale**, or use **New sale** in the top bar. Find the notebook by name or SKU. Tap the item and set the basket quantity to **2**. A keyboard-wedge barcode scanner can type into the search field and submit with **Enter**.
3. In **Current sale**, select **Cash**, leave Customer blank for a walk-in, check the **₹200** total, and select **Issue receipt**. If cash was used in a real sale, record it only after you receive it.
4. In the receipt dialog, try **Print / save PDF**. Save a PDF through your browser's print menu. Check that **Inventory** now shows **8** in stock and **Accounting → Receipts** shows the sale. In **Reports → Day book**, select a posting reference to see its ledger lines.
5. Download a backup of the practice company and restore it once using section 8. This verifies your recovery process before you enter real records.

## 3. Sales, orders, payments and returns

| I need to… | Where to do it |
| --- | --- |
| Sell available stock | **Point of sale → Current sale**. Add the products and quantities. Review the selling price, line tax and any percentage or fixed discount before issuing the receipt. |
| Bill a customer to pay later | Create the customer in **Parties** first. At checkout choose **On account**, select the **Saved customer** and enter the payment due date. A customer credit limit can block an unpaid sale. |
| Record money received later | **Accounting → Receipts → receipt → Record payment**. Enter the amount received and how it was paid. Use the same receipt for later instalments. Cash, UPI, Card and Bank transfer are recording methods; ShopX does not collect or move money. |
| Save a quote or order | **Point of sale → Build an order**, or **Orders → New order**. Add items, enter the customer's name and optionally a due date and note, then **Save open order**. Saving an order does not issue a sale receipt. |
| Fulfil an open order | **Orders → open the order → Fulfil order**. Enough stock must be available. ShopX carries the quoted items and price into checkout; confirm payment and issue the receipt. |
| Return part or all of a sale | Open the original receipt in **Accounting → Receipts → Record sales return**. Enter only the quantities returned, the reason and any applicable refund method. ShopX records the return; arrange any actual refund separately. |
| Reverse an incorrect whole sale | Open the original receipt and choose **Void receipt**, if available, then enter a reason. If returns have already been recorded, the void action is not offered. Review the receipt history before posting a correction. |
| Share or check a receipt | In the receipt dialog use **Print / save PDF**, **Download text** or **Prepare WhatsApp draft**. In **Verification**, enter both the receipt's code and phrase. Verification checks only the selected company's local records; it is not a public verification lookup. |

## 4. Products, customers, suppliers and purchasing

**Products and stock.** Use **Inventory → Add product** to keep one product per unique SKU and give it a unique barcode if you scan it. The unit selling price is before per-item tax. Enter opening quantities and costs only for stock that is actually on hand at setup. Use a product's **Stock** action to receive or remove stock with a reason or supplier reference. For a supplier bill that belongs in payables, use **Purchases** instead; don't record the same delivery twice. **Stock movements** shows changes. **Export CSV** provides a catalogue extract, not a full backup. Products with positive stock cannot be archived until their stock is zero.

**Customers and suppliers.** In **Parties → New party**, choose **Customer**, **Supplier** or **Both**, then add contact and tax details if needed. For customer credit, leave the limit blank for no limit; enter **0** if payment at checkout should be required. Use **Receivables and payables** to see open balances by document and **Reports → Bill aging** to review dates and outstanding amounts.

**Purchases.** Add the supplier in **Parties** and the items in **Inventory** first. For a delivery you have received, use **Purchases → Record purchase**. Select the supplier, posting date, optional due date and reference, product lines, quantities, unit costs, tax and payment method; then select **Post purchase**. Select **On account** if the supplier remains unpaid. To order first, use **New purchase order → Save purchase order**, and only choose **Receive stock** on the saved order when the delivery arrives. Open a posted purchase to **Pay supplier**, record a purchase return, or print a copy. Enter partial payments against the same bill.

## 5. Books, controls and period close

| Screen | How to use it |
| --- | --- |
| **Chart of accounts** | Create account groups, ledgers and cost centres. Sales, purchases, payments and returns already create balanced entries through their registers; avoid manually posting the same event again. |
| **Vouchers** | Open **New voucher**. Choose the type, posting date, where to record it and a narration. Add debit and credit lines, optionally tag cost centres, and check that the difference is zero before selecting **Save voucher**. Custom voucher types use the rules of their base types. Use **Reverse voucher** on an eligible posted entry instead of entering a duplicate correction. |
| **Ledger explorer** | Select a ledger, optional cost centre and dates, then review running balances. Open a posting to trace it to a voucher, receipt, purchase or return when linked. **Export ledger** creates a CSV. |
| **Accounting** | Review receipts, the trial balance and general journal. Use **Count cash** for the drawer opening float and counted amount. Use **Record expense** for an operating expense actually incurred. |
| **Reports** | Apply a date range to review profit and loss, the balance sheet, bill aging and recent day-book entries. Profit and loss uses the date range; balance sheet and aging use its end date. **Export financial report** exports the figures for review. |
| **Planning** | Create an income or expense budget by ledger or group, optionally by cost centre. **New scenario** and **New planning voucher** let you compare a forecast against posted books. Planning entries stay out of the live books unless you explicitly select **Post to live books**. |
| **Close review** | Check book-to-register differences, open items and cash movement. Export needed reports and take a backup. Then in **Settings → Close an accounting period**, set **Lock through date**, review and confirm the close. New postings must use a later date. Don't use a live company to test a period lock. |

**Bank feed:** this is a statement import and reconciliation screen, not live bank access. Download the CSV template, prepare the columns **date,description,amount,reference**, use dates like **2026-12-12**, and use a minus sign for withdrawals. Select **Review statement**, confirm the import if there are new rows, then open a statement row to match it against an eligible recorded non-cash payment. Matching records the reference; it does not create another payment. CSV files may contain financial or personal information.

**WhatsApp desk:** select **Preview reply** for **HELP**, **ORDER** followed by an order ID, or **VERIFY** followed by a receipt code and phrase. Opening a draft passes it to WhatsApp for you to review, choose the recipient and send. Automated replies are not enabled in this edition.

## 6. Companies, staff and sign-in

| What you see | What it actually does |
| --- | --- |
| **Open a workspace** | Lists companies already saved in this browser profile. It does not search for a company on a server. |
| **Create company** | Starts a separate set of stock, books and numbering in this browser. It does not join someone else's company. Seeing a blank company on another phone is expected; don't start entering real sales there expecting them to sync. |
| **Settings → Local role previews → Add role** | Lets you name a role, choose visible modules and **Save role**. Choose **Preview** to try a cashier or bookkeeper layout, and **Exit preview** to return. It neither creates a user account nor protects data from someone sharing that browser profile. |
| **Connect Google Drive** | Approves access to encrypted backup files only. It does not sign the operator into ShopX, invite staff, or sync sales between devices. |

**For now, use a dedicated browser profile or an access-controlled device for the business.** Do not share access to that profile as a substitute for staff permissions. A backup can move a snapshot to another device, but subsequent edits are independent and are not merged. Running the current static app over Wi-Fi by itself also would not share data; that needs a real shared datastore and access controls.

## 7. End-of-day checklist

- Confirm you're in the correct company and check the day's receipts, returns and voids against what actually happened.
- Count the cash drawer and check any difference. Record payments received separately before trying to match a statement row.
- Review low-stock items, unfulfilled orders, open purchase orders and balances due. Resupply through the appropriate inventory or purchasing workflow.
- Export any reports you need, and **Download backup** for each active company after the day's changes. Keep the copies separate from that browser profile.
- For period end, resolve differences in **Close review**, review a backup, then apply the date lock only when ready.

## 8. Backup, restore and move to another device

### Download and restore a local backup

1. In the original browser, open the correct company, then **Settings → Backups and migration → Download backup**. Save a copy outside the device when possible. Each download covers the selected company only.
2. On the destination, open the ShopX link in a normal browser, then go to **Settings → Backups and migration → Import as a new company**.
3. Select the ShopX **JSON** backup (nonempty and under 20 MB), then choose **Review backup**. Check the company name and counts for products and receipts. Select **Import this backup**.
4. The restored records open separately; the existing company remains intact. Check the latest receipts, stock and report totals before entering new records. The restore is a point-in-time copy, not a merge. Decide which browser now holds the working copy.

Downloaded JSON is not encrypted by ShopX. Keep it in trusted, access-controlled storage and don't send it in an open chat. CSV reports and receipt PDFs are likewise sensitive and cannot restore a company.

### Optional encrypted Google Drive backups

- Setup once: in Google Cloud enable the Drive API and create a **Web application** OAuth client. Add the exact HTTPS origin shown in **Settings → Google Drive backups** to its authorized JavaScript origins. If the OAuth app is in testing, add the intended Google account as a test user. Paste the **public client ID** into ShopX and choose **Save client ID**. Do not paste a client secret.
- Choose **Connect Google Drive** in a supported browser. To save, enter and confirm a passphrase of at least 12 characters and select **Encrypt and upload**. ShopX encrypts the backup before sending it to Drive. Store the passphrase securely; ShopX cannot recover it.
- To restore, connect with the Google account used for the backup, choose **Restore** next to the appropriate file, enter its original passphrase, and select **Restore as a new company**. Verify the restored books as you would with a local backup.

## 9. If something goes wrong

| Symptom | What to do |
| --- | --- |
| ChatGPT asks me to sign in | Open the [account-free ShopX link](https://shopx-workspace.the-studio-a-7733.chatgpt.site/) in Chrome or another regular browser. The older private preview is a different site. |
| My company is missing or empty | Check the exact site address, browser profile, device and **Companies** picker. Private windows and other browsers don't see the same storage. If the original data is available, export from that browser and restore it here. |
| ShopX says storage was blocked or is full | Use a normal, non-private browser tab. If the original company still opens, download a backup before clearing anything. Free space outside ShopX's site data first. Clearing site data can erase the records. |
| Another tab changed this company | Refresh, look for the transaction in the appropriate register and review it before retrying. Avoid posting from multiple tabs when you can. |
| A barcode doesn't add a product | Verify the barcode is stored for that product. Focus the **Point of sale** search field, scan again and press **Enter** if the scanner doesn't send it. For normal sales, check stock first. SKU search is an alternative. |
| Buttons or navigation are missing | Tap the menu on a phone. If a role preview banner is visible, select **Exit preview**. If a record is locked or unavailable, read the message before retrying. |
| Drive connect or restore fails | Check that the OAuth client is a Web application, the origin matches exactly, and the Google account is allowed. Reconnect if the token expired. Check the backup's passphrase. Use a local backup in the meantime. |

## 10. What this edition doesn't replace

ShopX supports browser-local retail operations and double-entry accounting in INR, with dates shown in India Standard Time. On supported browsers you may be able to install the app from the browser menu; offline use depends on the assets already being cached. Installation is not a backup.

There is no remote staff login, automatic cross-device sync, live banking, payment processing, automated WhatsApp messaging, or built-in statutory GST filing or e-invoicing. Printed records and tax fields support internal work; they are not a compliance guarantee. Payroll, manufacturing and full TallyPrime feature parity are outside the scope of this edition.
