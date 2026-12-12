# Import new customers in ShopX TRP Team

Only the **owner** can download the blank template, preview a file or add customers in bulk. Use this for new records, not for edits or transfers of balances.

1. In **Settings → Customer directory → Import new customers**, choose **Download CSV template**. It contains headers only, never your customer list.
2. Add one customer per line. Keep all four columns in this order. Save as UTF-8 CSV with no extra blank rows. A file can have **1–300 customers** and at most **200,000 bytes** including the header.
3. Choose the file, then **Preview CSV**. Nothing has been saved. If there are errors, correct the indicated lines and upload again. The first 25 issues are displayed.
4. Review every row. Check the confirmation box and choose **Confirm import**. Find the saved entries in **Parties**. Each one starts as a Customer with **₹0 owed and a ₹0 credit limit**. To allow credit, open the individual party and set an appropriate limit.
5. If another device changed the company, the server restarted, or 10 minutes elapsed, refresh and preview again. If the result is uncertain after a connection failure, retry the same confirmation before starting over. Check Parties and the activity log to verify what was saved.

Example using fictional data:

```csv
name,phone,gstin,address
"Example, Retail",,,"Unit 4, Main Market"
Example Customer,,,
```

- **name** is required, up to 90 characters. Do not enter a party code such as PTY-00001.
- **phone** is optional: 7–15 digits, no plus, separators or spaces. Format as text to preserve leading zeros.
- **gstin** is optional: the standard 15-character pattern. ShopX checks formatting only, not registration status.
- **address** is optional, up to 240 characters. Quote fields containing commas and double any quotation marks inside a quoted value. Keep each field on one line. Do not use spreadsheet formulas or formula prefixes.
- A repeated name, nonblank phone or GSTIN blocks the entire batch, including a match against a supplier or archived party. Names ignore case and repeated spaces. Common Indian phone prefixes are normalized for matching. Review shared phone numbers before importing; leave the optional field empty if necessary.
- Import assigns new party codes. It never updates an existing party, assigns prior bills, posts payments, imports credit terms or sends messages. The records and party creation audit entries are stored with the company. Protect your CSV and backups as customer data.
