# Encrypted folder backups and legacy recovery

## Save versions

1. Open Settings as the owner in a supported secure desktop browser. If **Set up folder backups** is unavailable, use the existing manual encrypted export where offered. Folder access requires a browser with a writable directory picker.
2. Choose **Set up folder backups**, enter a unique 12–256 character passphrase twice and choose a private folder outside the application files. Keep the passphrase separately. Losing it prevents decryption.
3. Wait for **Verified** with the filename and company revision. ShopX validates the books, encrypts and decrypts the snapshot, compares it to the original, writes it to a new file, then reads the saved bytes back for comparison. The filename alone does not establish verification.
4. Keep this tab open. ShopX checks committed revisions every 15 minutes. **Check now** requests another check. Unchanged revisions produce no additional file. An active or uncertain write can defer a check. Browser sleep, suspension and lost connectivity can delay it. When the visible tab regains focus or connectivity, an overdue check runs, provided no write is pending. Unsaved carts are excluded.
5. **Stop backups**, page exit, company changes and role preview end the session. Re-enable after reopening the app. The passphrase and directory handle are held in memory. Use a trusted, private browser profile.

Every snapshot is a full copy. ShopX never prunes this folder. Check free space and keep verified copies on a separate device. A folder on the same disk cannot protect against losing that disk. This feature does not synchronize live records or run as an operating-system service. The existing 20 MB plaintext limit applies.

## On failure

If access expires, storage fills, validation fails or readback differs, the session stops. An incomplete file may remain. Keep the last verified file. Check the original workspace, folder permissions and available space before restarting. Do not clear browser storage or overwrite a working company during recovery.

## Recovery drill

Use synthetic records in a separate test profile. Record a sale, save version A, enter another transaction and save version B. Review each file with its passphrase and restore into separate empty destinations. Compare invoice totals, journals, stock counts and values. Close and reopen each destination and repeat the comparison. Confirm a wrong passphrase or a damaged copy leaves the destination unchanged.

Earlier versions recorded SKU codes on stock movements without permanent product IDs. Recovery can use unambiguous document references or a single supported rename to bind those movements. It keeps historical codes and amounts intact. If identity is unclear, import stops before saving. Preserve the original file and recover another verified version or review the source catalog in isolation. Do not guess by name, price or quantity.

## Shared company

Only a signed-in owner can create automatic versions. Files go to the folder on the owner's browser device. Changing login sessions stops the next save. Use a fresh Team host with its own empty data directory for each test and import as its owner. Saved business records exclude staff credentials, sessions and merchant configuration. Reconfigure these independently. Shared Team Drive transfer remains manual.

## Manual Google Drive copy (Team)

Team does not have connected Google Drive backup history or automatic provider transfer. From the owner browser, download a verified encrypted export or select a previously verified encrypted folder snapshot. Upload that encrypted file using Google Drive's own interface; never upload live SQLite, an unencrypted export, or the passphrase. Confirm the intended file has actually appeared in Drive. Keep the previous verified copy outside the application folder.

For a recovery drill, download the file from Drive and review it with its passphrase in **Settings → Import backup** on a separate empty Team installation. Compare expected company, journal, stock values and receipted sales, then verify restart persistence. An uploaded or listed file is not proof of successful restoration. Do not overwrite the working company, rely on unverified uploads, or assume Google Drive retains every version forever. Live Drive transfer and clean-host provider recovery must be separately demonstrated before commercial qualification.

This is the manual Team workflow. Solo's connected Drive history and media readback behavior are not Team features.
