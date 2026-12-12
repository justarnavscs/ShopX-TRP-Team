# Moving paid sales into ShopX Team

**Owner only · Accounting → Receipts → Sales transfer.** Use this for walk-in sales paid outside ShopX **today in India**, not for historical migration. For historical company records, use a validated full backup into an empty company. The ordinary **Export receipts** file is a summary report, not an import file.

## Export or prepare the CSV

- **Download sales** exports today's eligible receipts regardless of the report filter. The dialog shows the excluded count. Large exports are split into numbered files without splitting a bill. Keep each reference unchanged. Downloaded CSVs are not encrypted; store them privately.
- For another source use **Download blank template**. Save UTF-8 comma-separated text. Preserve SKU and reference columns as text, including leading zeroes. Each file can contain up to 50 bills, 250 item rows and 64 KiB.
- This is the format below. Replace the date with today's YYYY-MM-DD in India, references with your own, and sample items with active company SKUs. The first receipt contains two different items; 64.58 is its **whole** total on both rows, not an amount per line.

```csv
shopx_sale_ref,date_ist,method,sku,quantity,unit_inr,tax_percent,bill_total_inr
TILL1-20261212-19,2026-12-12,Cash,TEA,2,20.50,5.00,64.58
TILL1-20261212-19,2026-12-12,Cash,ICE,1,20.50,5.00,64.58
TILL2-20261212-07,2026-12-12,Card,ICE,1,20.50,5.00,21.53
```

Use a globally unique reference per source bill, starting with an uppercase letter followed by uppercase letters, digits, periods, hyphens or underscores, up to 48 characters total. Include a source/till identifier and date; never reuse a reference. Each SKU appears once per bill. Quantities are positive whole units (up to 1,000,000); use the current unit price **before tax**, tax percentage and positive tax-inclusive total, all with up to two decimal places, no currency symbols or thousands separators. Tax is rounded per item row in paise.

Only already received **Cash**, **Card** or **Bank transfer** in a single payment. This format excludes UPI (use checkout), named customers, account sales, split payments, orders, cost centres, discounts, returns, voids and bills above the file limits. It does not carry receipt numbers, customer details, payment identifiers, original posting times, tax documents or inventory costs. The destination must have matching active products, prices, tax rates and sufficient stock. It values stock from its own inventory.

## Review and post

1. Back up the company. Choose the file and **Preview sales**. No sales, stock or ledger entries are saved. Check the references, quantities, tax, payment methods and **new** total. Correct the source file if a row is rejected; partial batches are not posted.
2. Verify the money was received independently and the new sales were not already entered by another route. ShopX only detects duplicates using the same reference, not a similar amount or description. **Never assign a new reference to retry a sale.**
3. Check the confirmation box, then **Post paid sales**. This issues new ShopX receipts, reduces stock, posts sales, taxes, cost and payments to Cash or Bank clearing and records the owner and source reference in the activity log. It does not request, send, verify or collect money. Only post if these accounting effects belong in this company.
4. Changed records, a restart, a new day or a review older than ten minutes may require a fresh preview. If the connection drops, preview the **same file** again. Matching receipts are skipped even after a restart. A reused reference with changed details or a void/return stops the batch. Inspect **Accounting → Receipts** for the original reference before correcting anything.
