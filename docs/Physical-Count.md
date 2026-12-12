# Physical stock count · Team owner

Use a count to correct a difference between the shelf and ShopX. **Do not use it to record a delivery, sale or return.** It does not pay a supplier, record tax, change cash or generate an invoice.

1. As the owner, open **Inventory** and select **Count** on an active product. Pause movements for this SKU while you count. Include the entire company's stock, not one shelf or location.
2. Enter the **total units you counted**, including zero if none remain. Add a reason or count-sheet reference. If ShopX shows zero and you found units, also enter their documented positive unit cost in rupees. Leave that box empty for a zero-to-zero match.
3. Select **Review count**. Check the SKU, date (India time), company revision, old and new quantities, signed difference, value change, new valuation and account directions. Close the dialog to cancel. Nothing has been posted.
4. Check the confirmation box, then select **Post stock adjustment** or **Record matching count**. A preview expires after five minutes, at an India date change, after another company transaction or on server restart. If stale, refresh the company, recount and review again. If the result is uncertain, retry the **same confirmation** before entering a new count.
5. Find the **PC-** reference in **Settings → Activity log** (latest 50 events). The reason, actor, IST date, original revision, unit totals and values are recorded there. Differences also appear in **Inventory → Stock movements** (latest 25); nonzero monetary postings share the reference in the ledger. Use **Review valuation** to compare the stock register with the Inventory ledger. To correct a mistake, recount with a new reason citing the prior reference.

**Example:** Three units worth ₹10.00 in total are counted as one. ShopX rounds ₹10.00 × 2 ÷ 3 once to ₹6.67, debits Stock adjustments and credits Inventory. One unit worth ₹3.33 remains. A surplus reverses the account directions. Stock already on hand uses its moving weighted-average cost, not the selling price or a rounded unit price. A zero-value difference changes quantity without a monetary entry; an exact match adds only an audit event and increments the company revision.

This is one active SKU at a time in the shared company, using today's open accounting date and whole units. No warehouse or batch split, backdating or bulk approval. Staff with stock permissions retain their separate receive/remove workflow; they cannot preview or post owner counts.
