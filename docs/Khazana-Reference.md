# Khazana comparison and ShopX reliability checklist

Khazana is a point-of-sale product from Wolphix. This is a feature comparison, not an integration. ShopX does not use Khazana data, code, barcode catalogue or accounts.

## What we could verify about Khazana

- The vendor describes offline billing, stock, credit balances and printing, with internet used for optional backup, sync and WhatsApp. Its terms warn that records kept only on a lost or reset phone cannot be recovered. [Product overview](https://www.khazanapos.com/) · [Terms](https://www.khazanapos.com/terms)
- As checked December 12, 2026, the India App Store showed 4.9 from 9 ratings and Google Play showed 500+ downloads. That is a small sample. Store listings and release notes document features and fixes, not independent uptime, crash rates, or successful recovery in a real shop. [App Store](https://apps.apple.com/in/app/khazana-gst-billing-invoice/id6821341115) · [Google Play](https://play.google.com/store/apps/details?id=com.khazana.pos)
- The vendor lists payment splitting, credit sales and multiple print formats on its billing site. Apps, limits and seller features may vary by device, plan or release; I did not run Khazana on a physical shop device. [Billing documentation](https://www.khazanapos.com/billing-app)

## ShopX boundaries

| Area | ShopX path and limits |
| --- | --- |
| Fast billing | Local products can be tapped, searched, or scanned by camera, manual code or a compatible keyboard-wedge scanner. No third-party product catalogue. Bluetooth or USB scanner compatibility depends on the device and mode. |
| Payments | ShopX records payments made elsewhere; it does not charge customers. The split-tender feature has explicit supported-method restrictions. The Team UPI QR flow is separate and is not bank-verified or available as a split tender. |
| Customer Khata | Saved-customer balances derive from posted open receipts. Users review any reminder draft and decide whether to share it. No automated messaging or customer contact by ShopX. |
| Receipts | The receipt view offers A4, A5, 58 mm and 80 mm through system printing. Where the browser or device offers Save as PDF, that creates a local file. Native direct printer pairing and anonymous/public bill links are not provided. |
| Stock and offline | Account-free can post offline after caching and keeps one browser profile's data. Team has shared stock and owner-reviewed physical counts, but needs its company server available; there is no offline multi-device sync. |
| Customer import | Team owners can import new customer contacts from a reviewed [CSV](Bulk-Customer-Import.md). No credit balances or payments are imported. |
| GST and language | Configurable item taxes and ordinary sales receipts are not statutory GST invoice generation. No complete HSN/GST engine, GST portal filing, e-invoicing, or 23-language rollout is claimed. |
| Hardware and add-ons | Native thermal printer support, weighing scales, label workflows and integrations are separate work. Test your exact hardware before relying on it. |

## Reliability drills for a shop

1. **Disconnection:** load and cache account-free first; disconnect the connection, post a synthetic sale and reload. Confirm the receipt, stock movements and accounts agree. For Team, keep the trusted local server reachable and verify that a lost server does not look like a completed sale.
2. **Retry:** interrupt checkout before seeing confirmation. Check the register for a posted receipt before charging or saving again. In Team check the retry result and stock; a receipt should not be posted twice.
3. **Restore:** export a test backup and recover it into a separate company or empty test server. Compare receipt IDs, quantities, ledger totals and access before using the backup plan with real books.
4. **Payment and printing:** validate split amounts against actual receipt totals. Use test values and a permitted merchant device for its own UPI checks. Preview page sizes and test the actual configured shop printer; a browser PDF test is not proof of hardware support.
5. **Recognize limits:** don't use the prototype as statutory books for unverified tax workflows. Don't depend on a browser profile as the only copy of real books.
