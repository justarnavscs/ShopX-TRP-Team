# ShopX TRP Team Edition
## Setup and operations

**Team Edition is a private, self-hosted service.** The program runs on your computer and stores one company in SQLite. You and invited cashiers sign in to the same server, not to ChatGPT. Do not upload the server's data folder, database or private TLS key to GitHub or any website.

### 1. Start on one computer

1. Install **Node.js 24 LTS** on the host computer. Keep it updated.
2. Unzip or clone the source. Open Terminal or CMD in that folder. Run `node team/server.mjs` (Windows users can also open `start-team.cmd`).
3. Open the exact URL in the terminal, normally `http://127.0.0.1:8787/`, on that computer. This address is local to that computer and will not work on phones or other PCs.
4. Enter the one-time **owner setup code** from the server console, company name, owner email, and a strong unique password (at least 12 characters; store it in a password manager). Keep the console and setup code private. Setup is disabled once it succeeds. Restarting before setup issues a new code.
5. To stop the server, press Ctrl+C in the terminal. Use the same folder or explicit data directory on restart. If it looks like setup started over, stop and check the intended data path before creating any records.

### 2. Let staff connect on the same Wi-Fi

The default loopback-only mode protects you from exposing passwords over plain HTTP. To use a phone, configure a **TLS certificate trusted by every device** before opening the server on your network. A suitable certificate must cover the exact hostname or IP in the URL. If your router assigns changing IPs, reserve a private IP or use a stable local DNS name. Have whoever manages the network install the certificate properly; never click through a certificate warning. This app does not require router port forwarding and should not be exposed to the public internet. Allow access to the selected port only from the trusted office subnet. Keep the host awake while people use it.

Example for PowerShell, with a private LAN address and example certificate paths. Replace both the address and paths with your own. The certificate must include the address as an IP subject alternative name, or you can use a matching local hostname in `SHOPX_ORIGIN`.

```powershell
$env:SHOPX_BIND = "192.168.1.20"
$env:SHOPX_PORT = "8787"
$env:SHOPX_ORIGIN = "https://192.168.1.20:8787"
$env:SHOPX_TLS_CERT = "C:\secure\shopx-cert.pem"
$env:SHOPX_TLS_KEY = "C:\secure\shopx-key.pem"
node team/server.mjs
```

On macOS/Linux, set the same variables using `export`. For a hostname with a public certificate or private trusted CA, provide the appropriate certificate chain in the PEM file. For server access on the go or Google account sign-in, use a separately configured deployment; neither is built into this LAN release.

### 3. Invite a cashier

1. Once the team URL works on the staff device, the **owner** opens that same URL, signs in and goes to **Settings → Manage staff**.
2. Enter the staff email, select a role, and choose **Create invite**. Copy and privately share the link with that person. ShopX doesn't send their email. The link is a one-time credential that expires after 24 hours. If it leaks or expires, revoke it and generate another.
3. Staff open the link, enter the **invited email**, and set their own password. Later they can open the same server URL and sign in. They shouldn't create a company or set up another server.
4. Separate browsers or distinct browser profiles can verify setup before involving staff: leave one signed in as owner, open the invite in the other, and check that the cashier sees **Point of sale**, not **Reports** or **Settings**. A sale lowers stock on the same server. Select **Refresh** if the other view hasn't refreshed yet. Don't test with a real payment.

**Permissions:** The owner manages books, stock, exports and staff. Use a Cashier, Inventory viewer, Stock manager, or Counter lead template, or choose **Add custom role**. Product edits, stock movements, POS, inventory view, low stock and cash warnings are separate permissions. Do not use role previews in the account-free app to grant access. See the [feature and permission reference](Feature-Reference.md).

**Remove access:** In **Settings → Manage staff**, choose **Revoke** and confirm. The next request from the former cashier is denied, including from sessions already open. For a cashier who forgot their password, revoke and re-invite the same email. A cashier can retain information already viewed or downloaded. For the owner there is no emailed reset flow; protect the owner password and make tested server backups.

### 4. Bring over the account-free company

1. In the **original browser profile and app URL** that holds the data, open **Settings → Download backup**. Save the JSON to a protected folder, not to the GitHub checkout.
2. Start Team Edition. After owner setup and **before saving a store profile, entering transactions, or importing another backup**, open **Settings → Import backup → Review backup**. Read the store name, product, receipt and journal counts, then confirm. To recover an export once a company has saved changes, always start a separate server with a new data folder first.
3. Check the latest receipt, stock quantities and trial balance before inviting staff. Export a fresh data-only backup after migration. Local profiles, role previews and local-only files are not synced into staff accounts. Team identities are created by invite. Save the original export separately.

### 5. Protect the server and recover

- **Data location:** `.shopx-team/` next to your running directory by default; change it with `SHOPX_DATA` to a protected, persistent directory. On Linux/macOS it must be private to the operating-system account (0700). On Windows, restrict access to the service/owner account with NTFS permissions. This release does not encrypt the database on disk; use an encrypted disk or volume and protect host access.
- **Data-only backup:** **Settings → Download backup** exports a company JSON snapshot, not login credentials or the merchant UPI ID. Put it in encrypted, restricted storage. Restore to a fresh server before any company edits.
- **Full server backup:** stop ShopX cleanly and copy the entire private data folder, then restart. Restrict and encrypt backups. To test, restore a copy on a different private machine or port; don't point two processes at one data file. An old backup may contain sessions or invitations that have not yet expired. A data-only restore is safer when past sessions or old staff access must not carry forward.
- **Refresh after a conflict:** if another device saved first, refresh and review the result before retrying. When an action's outcome is uncertain, retry the same action once before entering it again. The server will recognize the retry.
- **Troubleshooting:** if the URL won't open, check that the server is running and the phone and host are on the same trusted Wi-Fi, then check the exact URL, certificate, and firewall. Guest Wi-Fi often isolates devices. If setup appears unexpectedly or data looks missing, check the server address and data directory. The hosted account-free app still opens separately and cannot show shared records.
