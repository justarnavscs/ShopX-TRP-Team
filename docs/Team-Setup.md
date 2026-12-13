# ShopX TRP Team Edition
## Setup and operations

**Team Edition is a private, self-hosted service.** The program runs on your computer and stores one company in SQLite. You and invited cashiers sign in to the same server, not to ChatGPT. Do not upload the server's data folder, database or private TLS key to GitHub or any website.

### 1. Start on one computer

Install **Node.js 24 LTS** on the one computer that will hold the company. Expand the full archive, including `team/` and `dist/`. Do not open `dist/index.html` or run a static file server: that is not the shared application. The host needs no npm install. Staff only need a browser. No public service is created.

**Before starting**, open Terminal or PowerShell in the extracted folder and run `node team/server.mjs --check`. It prints the selected data folder, whether it sees a database, and the configured URL without starting the service, creating a database or printing a code. This is a configuration check, not a database health check or proof of network access. If upgrading, verify the path before continuing.

| Host | Start |
| --- | --- |
| Windows | Double-click `start-team.cmd` or run `.\start-team.cmd` in PowerShell. |
| macOS | Run `sh ./start-team.command` in Terminal. A trusted executable copy can also be opened from Finder. If a ZIP lost its executable bit, use the Terminal command. Do not disable system security checks. |
| Linux | In a terminal run `sh ./start-team.sh`. |
| Any of these | From the extracted folder use `node team/server.mjs`. If a desktop shortcut cannot find Node, use a terminal where `node -v` reports v24 or newer. |

1. Open the exact URL printed in the terminal, normally `http://127.0.0.1:8787/`. That URL works only on the host.
2. **New company only:** enter the private one-time owner setup code from the console, company name, owner email, and a unique password of at least 12 characters. Store it in a password manager. The code changes on restart before setup and is not shown once setup succeeds. If you expected a login and see setup, **stop**. Verify the data location and OS account instead of starting over.
3. **Stop and restart:** finish pending sales, type `stop` and press Enter in the host terminal, or press Ctrl+C. Wait for **ShopX stopped.** before copying data, updating, or shutting down. Run the same launcher with the same OS account and settings; expect **Sign in**, not owner setup. Another copy of this launcher cannot open the same folder while running. If the port is in use, check for a running instance first; don't create a different company to fix a port conflict.

#### Data location and upgrading a previous Team installation

Default folder for this host account, independent of the application version or extracted folder:

- Windows: `%LOCALAPPDATA%\ShopX-TRP-Team`
- macOS: `~/Library/Application Support/ShopX-TRP-Team`
- Linux: `$XDG_DATA_HOME/shopx-trp-team`, normally `~/.local/share/shopx-trp-team`

A private local folder supplied in `SHOPX_DATA` overrides these defaults. Use an absolute path. Avoid cloud-sync and network drives; all staff use one server, not separate database copies. Keep overrides in the same terminal when starting; double-click doesn't carry settings from a separate shell.

If you already have a Team database in `.shopx-team`:

1. Stop the previous server cleanly. Make an encrypted backup of the **whole** original folder. Never remove SQLite sidecar files by hand. If there are outstanding WAL or journal files, reopen and cleanly stop the old server before retrying.
2. Either **keep using the original** by setting `SHOPX_DATA` to that existing folder on every launch, **or** copy it once using the commands below. Migration uses the default profile location unless you set `SHOPX_DATA` to a **new, nonexistent destination**. It refuses to overwrite any existing directory. Only the project folder and current directory are checked for older `.shopx-team` installations, so locate any other old copies yourself.
3. From the new application directory, use the applicable command, replacing the example path with the original **directory**:

   - PowerShell: `node team/server.mjs --migrate-from "C:\Old ShopX\.shopx-team"`
   - macOS/Linux: `node team/server.mjs --migrate-from "$HOME/Old ShopX/.shopx-team"`

4. Wait for **Verified copy**. Migration checks the company and SQLite integrity; the original is retained. Users, password hashes, roles and company records travel with the copy. Sessions and outstanding invitations are cleared in the copy: sign in again and issue new invites. If interrupted, keep the original and use a **different** new destination; never remove the pending marker to bypass checks.
5. Run `--check` again, launch and verify the company, recent receipts, stock, staff permissions and balances before resuming work. If both copies are present the profile is preferred unless you set `SHOPX_DATA`. Keep the old copy protected and offline; do not enter sales in two copies. To roll back **before new entries**, stop the new server and explicitly select the old folder. After new entries, reconcile first to avoid losing sales.

This is different from importing a **browser-only** backup (section 4).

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

Equivalent macOS/Linux example:

```sh
export SHOPX_BIND=192.168.1.20
export SHOPX_PORT=8787
export SHOPX_ORIGIN=https://192.168.1.20:8787
export SHOPX_TLS_CERT="$HOME/secure/shopx-cert.pem"
export SHOPX_TLS_KEY="$HOME/secure/shopx-key.pem"
node team/server.mjs --check
node team/server.mjs
```

The launcher accepts one specific private IPv4 address (10.x, 172.16–31.x or 192.168.x) for Wi-Fi, not a wildcard or public listener. The URL must match the port and certificate, with no final slash. For a LAN hostname, make sure it resolves to that host on every device. Supply the server certificate followed by its chain in PEM format and a matching private key readable only by the server account. Keep both outside the repository. Preflight checks the key pair, server certificate dates and hostname, not trust on every client. Start from the same configured shell after each reboot.

**Android / iPhone / iPad:** connect to the same trusted Wi-Fi. Open the printed HTTPS address in Chrome or Safari and verify the address with no certificate warning. Do not use localhost, the account-free URL or an invitation created while the server was still in localhost mode. The owner can now create invites at the HTTPS address. After joining, bookmark the base address, not the invite. Test with synthetic stock first. Team needs a live connection to the host and is not an offline client or a public internet deployment.

### 3. Invite a cashier

1. Once the team URL works on the staff device, the **owner** opens that same URL, signs in and goes to **Settings → Manage staff**.
2. Enter the staff email, select a role, and choose **Create invite**. Copy and privately share the link with that person. ShopX doesn't send their email. The link is a one-time credential that expires after 24 hours. If it leaks or expires, revoke it and generate another.
3. Staff open the link, enter the **invited email**, and set their own password. Later they can open the same server URL and sign in. They shouldn't create a company or set up another server.
4. Separate browsers or distinct browser profiles can verify setup before involving staff: leave one signed in as owner, open the invite in the other, and check that the cashier sees **Point of sale**, not **Reports** or **Settings**. A sale lowers stock on the same server. Select **Refresh** if the other view hasn't refreshed yet. Don't test with a real payment.

**Android Team client:** Use the full Team HTTPS address in **Server**, without the invitation fragment. The owner finishes setup on the host first. For a new staff account, open the full invite link in a trusted browser, enter the invited email, and set the password. Then sign in with those same credentials in the APK. In the APK's web sign-in screen you can also choose **Enter invite code** and paste just the code after `#join=`. Never share the invitation in a group or post it publicly. If the browser is already signed in as another Team user, sign out or use a separate browser profile before opening the invite.

**Permissions:** The owner manages books, stock, exports and staff. Use a Cashier, Accountant, Inventory viewer, Stock manager, or Counter lead template, or choose **Add custom role**. Product edits, stock movements, POS, inventory view, low stock and cash warnings are separate permissions. Do not use role previews in the account-free app to grant access. See the [feature and permission reference](Feature-Reference.md).

**Give a bookkeeper read access:** choose **Accountant** when inviting or changing a role. To add alerts, copy the template or choose **Read-only books** in a custom role. This clears selling and inventory-write permissions. The reviewer signs in and opens **Reports** to compare results and closing balances. Choose an account to see its postings, or go to **Inventory accounting → Open Inventory ledger**. Report identifiers such as `J-000001` are not receipt numbers. Stock valuation is current and does not change with the Reports date filter. The owner retains source documents, bill aging and exports. See the [Accountant access details](Feature-Reference.md#accountant-access).

**Remove access:** In **Settings → Manage staff**, choose **Revoke** and confirm. The next request from the former cashier is denied, including from sessions already open. For a cashier who forgot their password, revoke and re-invite the same email. A cashier can retain information already viewed or downloaded. For the owner there is no emailed reset flow; protect the owner password and make tested server backups.

### 4. Bring over the account-free company

1. In the **original browser profile and app URL** that holds the data, open **Settings → Download backup**. Save the JSON to a protected folder, not to the GitHub checkout.
2. Start Team Edition. After owner setup and **before saving a store profile, entering transactions, or importing another backup**, open **Settings → Import backup → Review backup**. For an encrypted file, enter the backup passphrase when asked. Read the store name, product, receipt and journal counts, then confirm. To recover an export once a company has saved changes, always start a separate server with a new data folder first.
3. Check the latest receipt, stock quantities and trial balance before inviting staff. Export a fresh data-only backup after migration. Local profiles, role previews and local-only files are not synced into staff accounts. Team identities are created by invite. Save the original export separately.

### 5. Protect the server and recover

- **Data location:** use the profile directory or explicit `SHOPX_DATA` described in section 1. On Linux/macOS it must be private to the operating-system account (0700). On Windows, restrict access to the service/owner account with NTFS permissions. This release does not encrypt the database on disk; use an encrypted disk or volume and protect host access.
- **Data-only backup:** As the owner, choose **Settings → Encrypted backup** from the host’s local URL or trusted HTTPS on your device. Choose and confirm a separate 12–256 character passphrase. ShopX encrypts the company snapshot in the browser before download. The live database and passphrase are not uploaded, and the exported business records do not include staff accounts, sessions, invites, or merchant UPI configuration. Transaction history can still contain personal information; protect the file.
- **Manual Google Drive copy:** Upload only the downloaded `shopx-team-encrypted-YYYY-MM-DD.json` file to your Google Drive yourself. Do not upload the plain JSON, the server folder, private keys, or your passphrase. This does not copy new transactions automatically. To recover from a cloud copy, download it back from Drive and choose **Settings → Import backup → Review backup** on a separate empty Team installation. Unlock locally, review the company and counts, then confirm. The passphrase is not recoverable.
- **Plain JSON:** An unencrypted export remains under **Plain JSON export** for older workflows. Keep it in restricted local storage. Exports are not database encryption. Test an encrypted restore before relying on your backup.
- **Full server backup:** stop ShopX cleanly and copy the entire private data folder, then restart. Restrict and encrypt backups. To test, restore a copy on a different private machine or port; don't point two processes at one data file. An old backup may contain sessions or invitations that have not yet expired. A data-only restore is safer when past sessions or old staff access must not carry forward.
- **Refresh after a conflict:** if another device saved first, refresh and review the result before retrying. When an action's outcome is uncertain, retry the same action once before entering it again. The server will recognize the retry.
- **Troubleshooting:** if the URL won't open, check that the server is running and the phone and host are on the same trusted Wi-Fi, then check the exact URL, certificate, and firewall. Guest Wi-Fi often isolates devices. If setup appears unexpectedly or data looks missing, check the server address and data directory. The hosted account-free app still opens separately and cannot show shared records.
