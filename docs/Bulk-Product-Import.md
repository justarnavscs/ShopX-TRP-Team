# Add new catalogue items from a CSV

1. Open **Inventory → Import new products** in ShopX TRP Team Edition. You need the **Products** permission or the owner account.
2. Choose **Download CSV template**. Open it in a spreadsheet editor, replace the example with your own products, and save as **UTF-8 CSV**. Keep the existing seven column names and their order. Format the barcode column as text to preserve any leading zeros.
3. Upload the CSV and choose **Preview CSV**. Fix all row errors before continuing.
4. Review the count and the sample of up to 20 products. Choose **Confirm import** when ready. If inventory changed in another tab or device, preview again. If confirmation timed out, retry the same confirmation before using another file.

The import accepts up to 300 rows and 200 KB. SKU, name, unit price in INR, tax rate as a percentage and reorder point are required. Barcode and category may be blank. Use one product per line and keep text fields on one line; fields containing a comma may be quoted. Prices and tax percentages may have up to two decimal places. Use plain numbers without rupee symbols, thousands separators, or percent signs.

The file can only create new products. A repeated SKU or barcode, including one assigned to an archived product, blocks the whole file. Everything starts at zero stock and zero inventory value. Receive stock separately using a role with **Stock** access. The importer doesn't set photos, balances, or any passwords, and does not change existing catalogue items.
