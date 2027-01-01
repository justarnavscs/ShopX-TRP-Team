#!/usr/bin/env python3
# SPDX-License-Identifier: MIT OR Apache-2.0
"""Exercise exact APKs on a disposable AOSP emulator. Never publishes an artifact."""
import argparse
import contextlib
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import ssl
import socket
import tempfile
import stat
import subprocess
import time
from urllib.parse import urlsplit
import uuid
import xml.etree.ElementTree as ET

PACKAGE = re.compile(r"[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+")
SAFE_INPUT = re.compile(r"[A-Za-z0-9@.:/_-]{1,200}")
BOUNDS = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def byte_digest(path):
    with path.open("rb") as blob:
        return hashlib.file_digest(blob, "sha256").hexdigest()


class Emulator:
    def __init__(self, serial, package):
        self.serial = serial
        self.package = package
        self.xml = f"/data/local/tmp/shopx-fixture-{uuid.uuid4().hex}.xml"

    def result(self, *args, timeout=20, check=True):
        return subprocess.run(["adb", "-s", self.serial, *args], check=check,
                              timeout=timeout, capture_output=True, text=True)

    def adb(self, *args, timeout=20, check=True):
        return self.result(*args, timeout=timeout, check=check).stdout.strip()

    def shell(self, *args, timeout=20):
        return self.adb("shell", *args, timeout=timeout)

    def preflight(self):
        require(os.environ.get("SHOPX_DISPOSABLE_EMULATOR") == "1", "Require a dedicated throwaway emulator.")
        require(re.fullmatch(r"emulator-[0-9]{4,5}", self.serial), "Do not target physical or remote devices.")
        require(self.adb("get-state") == "device", "Emulator must be running.")
        require(self.shell("getprop", "ro.kernel.qemu") == "1", "Not a recognized Android emulator.")
        require(self.shell("getprop", "sys.boot_completed") == "1", "Wait for Android to finish booting.")
        pkg = self.result("shell", "pm", "path", self.package, check=False)
        require(not pkg.stdout.strip() and not pkg.stderr.strip() and pkg.returncode in (0, 1),
                "Application already exists or could not be checked. Use a fresh AVD; never wipe a device.")
        self.shell("input", "keyevent", "82")  # Dismiss the disposable AVD lock screen.

    def launch(self, activity):
        out = self.shell("am", "start", "-W", "-n", f"{self.package}/{activity}", timeout=35)
        require("Error" not in out and "Exception" not in out, "Launcher did not start the requested app.")

    def ui(self):
        self.shell("uiautomator", "dump", self.xml, timeout=15)
        data = self.adb("exec-out", "cat", self.xml, timeout=6)
        return list(ET.fromstring(data).iter("node"))

    def is_visible_app(self, nodes):
        return any(n.get("package") == self.package for n in nodes)

    def wait(self, finder, description, seconds=40):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            try:
                nodes = self.ui()
                if self.is_visible_app(nodes):
                    found = finder(nodes)
                    if found is not None:
                        return found
            except (ET.ParseError, subprocess.SubprocessError):
                pass
            time.sleep(.3)
        raise RuntimeError("Expected app UI was not found: " + description)

    def find_label(self, label, *, contains=False, control=False, seconds=40):
        def matches(node):
            return any((label.casefold() in value.casefold() if contains else label.casefold() == value.casefold())
                       for value in (node.get("text", ""), node.get("content-desc", "")))
        return self.wait(lambda ns: next((n for n in ns if matches(n) and centre(n) and
                          (not control or n.get("clickable") == "true" or
                           n.get("class") == "android.widget.Button")), None), label, seconds=seconds)

    def editors(self, count, *, seconds=40):
        def visible(nodes):
            fields = [n for n in nodes if n.get("class") == "android.widget.EditText" and centre(n)]
            fields.sort(key=lambda n: centre(n)[1])
            return fields if len(fields) == count else None
        return self.wait(visible, f"{count} visible editable field(s)", seconds=seconds)

    def tap(self, node):
        position = centre(node)
        require(position, "Requested control has no touch target.")
        self.shell("input", "tap", *(str(v) for v in position))

    def fill_empty(self, node, value):
        require(SAFE_INPUT.fullmatch(value), "Fixture value contains characters the ADB input gate does not permit.")
        self.tap(node)
        # The first keystroke can be lost while Android is attaching the
        # WebView IME. Give the disposable keyboard a short, bounded settle
        # period before sending synthetic text.
        time.sleep(.5)
        self.shell("input", "text", value)

    def close(self):
        with contextlib.suppress(subprocess.SubprocessError):
            self.adb("shell", "rm", "-f", self.xml, check=False)


def centre(node):
    box = BOUNDS.fullmatch(node.get("bounds", ""))
    if box:
        a, b, c, d = map(int, box.groups())
        if a < c and b < d:
            return ((a+c)//2, (b+d)//2)
    return None


def manifest(apk, package):
    sdk = Path(os.environ["ANDROID_BUILD_TOOLS"])
    lines = subprocess.run([str(sdk / "aapt2"), "dump", "badging", str(apk)],
                           capture_output=True, check=True, text=True, timeout=10).stdout
    match_package = re.search(r"^package: name='([^']+)'", lines, re.MULTILINE)
    activity = re.search(r"^launchable-activity: name='([.A-Za-z0-9_$]+)'", lines, re.MULTILINE)
    require(match_package and match_package[1] == package and activity,
            "APK identity or launchable activity does not match.")
    return activity[1]


def load_fixture(ready):
    require(ready.is_file() and stat.S_IMODE(ready.stat().st_mode) == 0o600,
            "Fixture ready file must be private (0600).")
    data = json.loads(ready.read_text())
    url = urlsplit(data.get("origin", ""))
    require(data.get("schema") == "shopx-android-fixture-v1" and url.scheme == "https" and
            url.hostname == "10.0.2.2" and url.port and not (url.path or url.query or url.fragment or
            url.username or url.password) and data.get("email") == "cashier@example.test",
            "Android Team gate uses only its private local synthetic server.")
    require(all(re.fullmatch(r"[a-f0-9]{32}", data.get(key, "")) for key in ("staffPassword", "ownerPassword")),
            "Invalid generated fixture credentials.")
    return data, url


def owner_state(data, url, *, revoke=False):
    # TLS still validates against the just-created fixture CA. Host must match Team's configured origin.
    conn = http.client.HTTPSConnection("127.0.0.1", url.port, timeout=8,
                                       context=ssl.create_default_context(cafile=data["caPath"]))
    try:
        conn.connect()
        conn.request("POST", "/api/auth/login",
                     json.dumps({"email": "owner@example.test", "password": data["ownerPassword"]}),
                     {"Content-Type": "application/json", "Origin": data["origin"], "Host": url.netloc})
        res = conn.getresponse()
        res.read()
        header = res.getheader("Set-Cookie", "")
        cookie = header.split(";", 1)[0]
        require(res.status == 200 and cookie.startswith("__Host-shopx=") and
                "Secure" in header and "HttpOnly" in header, "Owner fixture session failed.")
        if revoke:
            conn.request("POST", "/api/team/revoke", json.dumps({"email": data["email"]}),
                         {"Content-Type": "application/json", "Origin": data["origin"],
                          "Host": url.netloc, "Cookie": cookie})
            res = conn.getresponse()
            require(res.status == 200 and json.loads(res.read()).get("ok") is True,
                    "Owner revocation of disposable fixture failed.")
        conn.request("GET", "/api/workspace", headers={"Cookie": cookie, "Host": url.netloc})
        res = conn.getresponse()
        require(res.status == 200, "Owner could not read the isolated fixture.")
        return json.loads(res.read())["workspace"]
    finally:
        conn.close()


def run_team_boundaries(device, activity, ready):
    """Fail closed at the native connection entry point, before typing credentials."""
    trusted, trusted_url = load_fixture(ready)
    repo = Path(__file__).resolve().parents[3]

    def reject(address, expected):
        device.shell("am", "force-stop", device.package)
        device.launch(activity)
        device.find_label("Team server address")
        field = device.editors(1)[0]
        require(not field.get("text") or field.get("text") == "https://shop.example.com:8787",
                "Rejected host was unexpectedly remembered.")
        device.fill_empty(field, address)
        device.tap(device.find_label("Connect securely", control=True))
        device.find_label(expected, seconds=40)
        nodes = device.ui()
        require(not any(n.get("text") == "Sign in to ShopX" or n.get("text") == "Point of sale"
                        for n in nodes), "Rejected host reached the sign-in/workspace.")
        device.shell("am", "force-stop", device.package)
        device.launch(activity)
        field = device.editors(1)[0]
        require(not field.get("text") or field.get("text") == "https://shop.example.com:8787",
                "Rejected host was persisted across relaunch.")

    # A cleartext address is rejected before any network request.
    reject(trusted["origin"].replace("https:", "http:", 1),
           "Enter an HTTPS server address, without a sign-in path, username, or password.")
    # Hold a local port reserved but not listening; no external service is contacted.
    with socket.socket() as closed:
        closed.bind(("127.0.0.1", 0))
        reject(f"https://10.0.2.2:{closed.getsockname()[1]}",
               "Could not reach the Team host. Check that it is running and your phone can reach its network.")
    print("PASS Team native connection: cleartext and inaccessible local host rejected without saving address.")

    # A second real Team host has a distinct synthetic CA, deliberately NOT installed
    # on Android. Its authenticated fixture is checked on the host with normal TLS.
    with tempfile.TemporaryDirectory(prefix="shopx-untrusted-") as temp:
        tls = Path(temp) / "tls"
        marker = Path(temp) / "ready.json"
        subprocess.run(["bash", str(repo / "scripts/release/android/create-team-fixture-tls.sh"), str(tls)],
                       check=True, capture_output=True, timeout=30)
        require(byte_digest(tls / "fixture-root.pem") != byte_digest(Path(trusted["caPath"])),
                "Negative fixture must have a different certificate authority.")
        with socket.socket() as reserve:
            reserve.bind(("127.0.0.1", 0))
            port = reserve.getsockname()[1]
        proc = subprocess.Popen(["node", str(repo / "scripts/release/android/team-fixture.mjs"),
                                 str(repo), str(tls), str(port), str(marker)],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            deadline = time.monotonic() + 30
            while not marker.is_file() and proc.poll() is None and time.monotonic() < deadline:
                time.sleep(.2)
            negative, negative_url = load_fixture(marker)
            before = owner_state(negative, negative_url)
            require(not before["invoices"], "Negative fixture must be initialized with no receipts.")
            reject(negative["origin"],
                   "Android could not verify this server’s HTTPS certificate. Ask the owner to fix the secure connection.")
            require(owner_state(negative, negative_url) == before,
                    "Rejected certificate changed the isolated second company.")
            print("PASS Team native connection: initialized HTTPS host with untrusted CA rejected, no sign-in or saved host.")
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=10)
    device.shell("am", "force-stop", device.package)


def connect_trusted(device, ready, data, url, before):
    """Prove host, public CA, native form and actual transition without logging values."""
    audit = Path(str(ready.resolve()) + ".connection-events")
    require(audit.is_file() and stat.S_IMODE(audit.stat().st_mode) == 0o600,
            "Trusted fixture connection observation file is missing or not private.")
    ca = Path(data["caPath"])
    hash_name = subprocess.run(["openssl", "x509", "-in", str(ca), "-subject_hash_old", "-noout"],
                               check=True, capture_output=True, text=True, timeout=8).stdout.strip()
    require(re.fullmatch(r"[a-f0-9]{8}", hash_name), "Invalid fixture CA hash.")
    installed = device.shell("sha256sum", "/system/etc/security/cacerts/" + hash_name + ".0")
    require(installed.split() and installed.split()[0] == byte_digest(ca), "Trusted fixture CA bytes missing from AVD.")
    require(owner_state(data, url) == before, "Trusted fixture health/readback changed synthetic books.")
    offset = len(audit.read_text().splitlines())
    # Ensure IME is dismissed before locating the actual connect button. Back
    # only when the keyboard is explicitly shown; never dismiss the activity.
    field = device.editors(1)[0]
    require(field.get("text") == data["origin"], "Trusted synthetic server address was not entered exactly.")
    if re.search(r"\bmInputShown=true\b", device.shell("dumpsys", "input_method")):
        device.shell("input", "keyevent", "4")
    device.find_label("Team server address")
    require(device.editors(1)[0].get("text") == data["origin"],
            "Trusted origin changed when closing the keyboard.")
    require(device.package in device.shell("dumpsys", "activity", "activities"),
            "Freshly installed QA app has no activity record.")
    print("PASS Team trusted preflight: exact CA bytes, HTTPS owner readback, fresh native form and address.")
    device.tap(device.find_label("Connect securely", control=True))
    try:
        device.find_label("Sign in to ShopX", seconds=65)
    except RuntimeError:
        # Classify observable state before any owner probe adds traffic.
        nodes = device.ui()
        labels = {n.get("text", "") for n in nodes if centre(n)}
        events = audit.read_text().splitlines()[offset:]
        allowed = ("tls-ok", "tls-error", "http-request", "http-ok", "http-error")
        require(all(x in allowed for x in events), "Unexpected connection observation.")
        lifecycle = device.shell("dumpsys", "activity", "activities").splitlines()
        foreground = any(device.package in line and
                         ("mResumedActivity" in line or "topResumedActivity" in line)
                         for line in lifecycle)
        print("Team trusted transition diagnostics: " + json.dumps({
            "foregroundApp": foreground, "appNodes": device.is_visible_app(nodes),
            "form": "Team server address" in labels, "connect": "Connect securely" in labels,
            "addressExact": data["origin"] in labels,
            "signIn": "Sign in to ShopX" in labels,
            "certificateError": any("could not verify this server" in x.casefold() for x in labels),
            "unreachableError": any("could not reach the team host" in x.casefold() for x in labels),
            "events": {k: events.count(k) for k in allowed}
        }, sort_keys=True))
        require(owner_state(data, url) == before, "Trusted fixture health/readback changed during failure.")
        raise
    require("http-request" in audit.read_text().splitlines()[offset:],
            "Trusted sign-in appeared without observed fixture HTTP traffic.")
    print("PASS Team trusted transition: native sign-in and actual HTTPS fixture request.")


def checkout(device, data, receipt_id):
    device.tap(device.find_label(data["productName"], contains=True))
    # On a portrait AVD the catalogue and checkout stack vertically. Scroll the
    # real native WebView viewport in bounded steps until the submit control is
    # visible; this avoids assuming one device-specific viewport height.
    try:
        # Give the WebView an explicit focus before scrolling; this is still
        # bounded to the visible synthetic checkout surface.
        device.tap(device.find_label("Current sale"))
        for attempt in range(5):
            try:
                # WebView accessibility nodes may expose the button label as a
                # text node rather than clickable=true. The exact label remains
                # bounded to the visible app UI, so tap its center without
                # trusting that flag.
                device.tap(device.find_label("Issue receipt", seconds=8))
                break
            except RuntimeError:
                if attempt == 4:
                    raise
                device.shell("input", "swipe", "540", "720", "540", "220", "500")
                device.shell("input", "keyevent", "93")  # PAGE_DOWN
    except RuntimeError:
        labels = []
        for node in device.ui():
            value = node.get("text", "") or node.get("content-desc", "")
            if value and value not in labels:
                labels.append(value)
        print("Team checkout wait: receipt control visible=" + str("Issue receipt" in labels))
        raise
    device.find_label("Receipt " + receipt_id)


def run_team(device, activity, ready):
    data, url = load_fixture(ready)
    before = owner_state(data, url)
    require(not before["invoices"] and next(p for p in before["products"] if p["sku"] == data["sku"])
            ["stock"] == data["startingStock"], "Team fixture must be unused.")
    device.launch(activity)
    device.find_label("Team server address")
    device.fill_empty(device.editors(1)[0], data["origin"])
    connect_trusted(device, ready, data, url, before)
    try:
        first, _ = device.editors(2, seconds=60)
    except RuntimeError:
        # Some WebView builds expose the heading before the lower password
        # field enters the accessibility viewport. Scroll once and retry the
        # same bounded query; do not guess coordinates or bypass the UI.
        device.shell("input", "swipe", "540", "720", "540", "260", "400")
        first, _ = device.editors(2, seconds=30)
    device.fill_empty(first, data["email"])
    # Refetch both fields: the native keyboard may reposition the second field.
    device.fill_empty(device.editors(2, seconds=60)[1], data["staffPassword"])
    device.tap(device.find_label("Sign in to ShopX", control=True))
    try:
        device.find_label("Point of sale", seconds=60)
    except RuntimeError:
        # WebView navigation can briefly leave the sign-in page visible after
        # the native tap. Retry only when the bounded sign-in control is still
        # present; never bypass TLS or inject credentials into the page.
        labels = []
        for node in device.ui():
            value = node.get("text", "") or node.get("content-desc", "")
            if value and value not in labels:
                labels.append(value)
        print("Team sign-in wait: sign-in visible=" + str(any(x.casefold() == "sign in to shopx" for x in labels)))
        if any(value.casefold() == "sign in to shopx" for value in labels):
            device.tap(device.find_label("Sign in to ShopX", control=True))
            device.find_label("Point of sale", seconds=60)
        else:
            raise
    checkout(device, data, "SX-00001")
    after = owner_state(data, url)
    require(len(after["invoices"]) == 1 and after["invoices"][0]["total"] == data["totalPaise"],
            "Owner did not see the exact cashier receipt.")
    require(next(p for p in after["products"] if p["sku"] == data["sku"])
            ["stock"] == data["startingStock"] - 1, "Owner did not see the expected shared stock change.")
    device.shell("am", "force-stop", device.package)
    device.launch(activity)
    device.find_label("Point of sale")
    print("PASS Team emulator: exact APK, TLS sign-in, cashier receipt, shared owner stock, restart.")


def run_team_host_switch(device, activity, ready, *, recovery=False):
    """Use the actual Server control between isolated initialized HTTPS origins."""
    first, first_url = load_fixture(ready)
    repo = Path(__file__).resolve().parents[3]
    before_first = owner_state(first, first_url)
    require(len(before_first["invoices"]) == 1, "Expected first host's prior synthetic sale.")
    device.find_label("Point of sale")
    def enter_host(current, target):
        device.tap(device.find_label("Server", control=True))
        device.find_label("Team server address")
        field = device.editors(1)[0]
        require(field.get("text") == current, "Server chooser did not display the current host.")
        device.tap(field)
        device.shell("input", "keyevent", "123") # MOVE_END
        device.shell("input", "keyevent", *["67"] * len(current))
        field = device.editors(1)[0]
        require(not field.get("text") or field.get("text") == "https://shop.example.com:8787",
                "Could not clear the old server address.")
        device.fill_empty(field, target)
        require(device.editors(1)[0].get("text") == target, "New server address did not match.")
        device.tap(device.find_label("Connect securely", control=True))
        device.find_label("Sign in to ShopX", seconds=60)
        require(not any(n.get("text") in ("Point of sale", "Receipt SX-00001") and centre(n)
                        for n in device.ui()), "Old workspace visible after switching.")
    def login(data):
        device.find_label("Sign in to ShopX")
        device.fill_empty(device.editors(2, seconds=60)[0], data["email"])
        device.fill_empty(device.editors(2, seconds=60)[1], data["staffPassword"])
        device.tap(device.find_label("Sign in to ShopX", control=True))
        device.find_label("Point of sale", seconds=60)
    with tempfile.TemporaryDirectory(prefix="shopx-trusted-switch-") as temp:
        marker, audit = Path(temp) / "ready.json", Path(temp) / "cookie-presence.txt"
        with socket.socket() as reserve:
            reserve.bind(("127.0.0.1", 0))
            port = reserve.getsockname()[1]
        # The second independently initialized host uses the existing designated
        # QA CA. Same hostname and distinct port deliberately test cookie scope.
        # Only exact, constant milestones are surfaced. Raw output and
        # credentials are never shown; stderr is discarded.
        progress = tempfile.TemporaryFile(mode="w+b", dir=temp)
        proc = subprocess.Popen(["node", str(repo / "scripts/release/android/team-fixture.mjs"),
                                 str(repo), str(Path(first["caPath"]).parent), str(port),
                                 str(marker), str(audit)] + ([str(ready.resolve())] if recovery else []),
                                stdout=progress, stderr=subprocess.DEVNULL)
        try:
            deadline = time.monotonic() + 30
            while not marker.is_file() and proc.poll() is None and time.monotonic() < deadline:
                time.sleep(.2)
            if not marker.is_file() or stat.S_IMODE(marker.stat().st_mode) != 0o600:
                allowed = {"entry", "server-import", "tls-read", "temp-directory", "create-server", "listen", "owner-setup", "invite", "join", "source-marker", "source-login", "source-read", "backup-import", "backup-seal", "backup-write", "target-read", "wrong-passphrase", "backup-unseal", "restore", "restored-read", "overwrite-denial", "backup-cleanup", "ready-write"}
                raw = os.pread(progress.fileno(), 16384, 0).decode("utf-8", errors="replace")
                reached = [line.removeprefix("QA fixture phase: ") for line in raw.splitlines()
                           if line.startswith("QA fixture phase: ") and
                           line.removeprefix("QA fixture phase: ") in allowed]
                print("Team fixture startup diagnostic: " + json.dumps({
                    "marker": "wrong-mode" if marker.is_file() else "missing",
                    "processExit": proc.poll(),
                    "phases": reached,
                }, sort_keys=True), flush=True)
                require(marker.is_file(), "Team fixture exited or timed out before creating ready marker.")
                require(stat.S_IMODE(marker.stat().st_mode) == 0o600, "Team fixture ready marker mode differs from 0600.")
            second, second_url = load_fixture(marker)
            require(second["origin"] != first["origin"] and
                    second["staffPassword"] != first["staffPassword"], "Hosts must differ.")
            before_second = owner_state(second, second_url)
            if recovery:
                require(second.get("recovered") is True and before_second["invoices"] == before_first["invoices"] and
                        before_second["products"] == before_first["products"] and
                        before_second["journal"] == before_first["journal"] and
                        before_second["stockLog"] == before_first["stockLog"],
                        "Recovered company must match original business records.")
                print("PASS encrypted file roundtrip into clean TLS host; wrong passphrase rejected, overwrite refused, exact original unchanged.")
            else:
                require(not before_second["invoices"], "Second host must not have receipts.")
            # Remove presence-only observations from the synthetic owner's setup/read.
            audit.write_text("")
            enter_host(first["origin"], second["origin"])
            observations = audit.read_text().splitlines()
            require(observations and all(x == "none" for x in observations),
                    "Second host received a cookie before its independent sign-in.")
            print("PASS Team native switch: second trusted origin received no previous cookie before sign-in.")
            login(second)
            require(owner_state(second, second_url) == before_second,
                    "Connecting to second company changed its books.")
            if recovery:
                device.find_label(second["productName"], contains=True)
                device.find_label(second["sku"] + " · 1 in stock", contains=True)
                checkout(device, second, "SX-00002")
                final = owner_state(second, second_url)
                require(len(final["invoices"]) == 2 and
                        any(i["id"] == "SX-00001" and i["total"] == second["totalPaise"] for i in final["invoices"]) and
                        any(i["id"] == "SX-00002" and i["total"] == second["totalPaise"] for i in final["invoices"]) and
                        next(p for p in final["products"] if p["sku"] == second["sku"])["stock"] == 0,
                        "Recovered host did not continue receipt sequence and inventory consistently.")
                device.shell("am", "force-stop", device.package)
                device.launch(activity)
                device.find_label("Point of sale", seconds=60)
                require(owner_state(second, second_url) == final, "Recovered host records changed on Android restart.")
                print("PASS native reconnect to restored company: recovered stock, next receipt, exact owner accounting readback and client restart.")
            enter_host(second["origin"], first["origin"])
            login(first)
            require(owner_state(first, first_url) == before_first,
                    "Switching hosts changed original company records.")
            print("PASS Team native switch: independent sign-in and return to unchanged original company." if recovery else
                  "PASS Team native switch: independent sign-in on second host and return to first, both companies unchanged.")
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=10)
            finally:
                progress.close()


def run_team_revocation(device, activity, ready):
    """Revoke only the already-authenticated synthetic cashier, while APK is open."""
    data, url = load_fixture(ready)
    device.find_label("Point of sale")
    before = owner_state(data, url)
    require(len(before["invoices"]) == 1, "Expected the prior synthetic sale.")
    require(owner_state(data, url, revoke=True) == before,
            "Revoking the fixture cashier changed company records.")
    # The active, idle native UI should refresh its authenticated workspace
    # without a restart; do not simulate logout or clear the package.
    device.find_label("Sign in to ShopX", seconds=75)
    require(not any(n.get("text") in ("Point of sale", data["productName"], "Receipt SX-00001")
                    and centre(n) for n in device.ui()),
            "Revoked cashier still sees the prior workspace.")
    device.shell("am", "force-stop", device.package)
    device.launch(activity)
    device.find_label("Sign in to ShopX")
    first, _ = device.editors(2, seconds=60)
    device.fill_empty(first, data["email"])
    device.fill_empty(device.editors(2, seconds=60)[1], data["staffPassword"])
    device.tap(device.find_label("Sign in to ShopX", control=True))
    device.find_label("Email or password is incorrect.", seconds=60)
    require(not any(n.get("text") in ("Point of sale", data["productName"], "Receipt SX-00001")
                    and centre(n) for n in device.ui()),
            "Revoked sign-in revealed company data.")
    require(owner_state(data, url) == before,
            "Revoked sign-in changed accounting records.")
    print("PASS Team native revocation: active cashier session expired in foreground, restart and revoked sign-in denied, owner records unchanged.")


def run_solo(device, activity):
    require(device.shell("settings", "get", "global", "airplane_mode_on") == "1",
            "Solo runtime gate requires a fresh AVD in airplane mode.")
    route = device.result("shell", "ip", "route", "get", "1.1.1.1", check=False)
    require(route.returncode != 0 and "network is unreachable" in (route.stdout+route.stderr).casefold(),
            "Solo runtime gate requires no usable external route (disable virtual Wi-Fi/data).")
    device.launch(activity)
    device.find_label("Working desk")
    device.shell("am", "force-stop", device.package)
    device.launch(activity)
    device.find_label("Working desk")
    print("PASS Solo emulator: exact APK opens and restarts with networking disabled.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("edition", choices=["solo", "team"])
    parser.add_argument("--serial", required=True)
    parser.add_argument("--package", required=True)
    parser.add_argument("--apk", required=True, type=Path)
    parser.add_argument("--sha256", required=True)
    parser.add_argument("--team-ready", type=Path)
    parser.add_argument("--upgrade-apk", type=Path)
    parser.add_argument("--upgrade-sha256")
    args = parser.parse_args()
    require(PACKAGE.fullmatch(args.package) and re.fullmatch(r"[a-f0-9]{64}", args.sha256),
            "Supply the expected app ID and exact APK SHA-256.")
    require((args.edition == "team") == bool(args.team_ready), "Only Team requires its local fixture ready file.")
    require(byte_digest(args.apk) == args.sha256, "APK checksum does not match the intended artifact.")
    require(bool(args.upgrade_apk) == bool(args.upgrade_sha256), "Supply both upgrade APK and digest.")
    activity = manifest(args.apk, args.package)
    if args.upgrade_apk:
        require(byte_digest(args.upgrade_apk) == args.upgrade_sha256, "Upgrade digest mismatch.")
        require(manifest(args.upgrade_apk, args.package) == activity, "Upgrade activity changed.")
    device = Emulator(args.serial, args.package)
    device.preflight()
    try:
        installed = device.adb("install", "--no-streaming", str(args.apk), timeout=90)
        require(installed.splitlines()[-1] == "Success", "Fresh installation failed.")
        if args.edition == "team":
            run_team_boundaries(device, activity, args.team_ready)
            # Independent positive trial with clean app state. Only this just-installed
            # synthetic QA package on the preflight-checked disposable AVD is removed.
            require(device.adb("uninstall", device.package, timeout=60).splitlines()[-1] == "Success",
                    "Could not remove the disposable negative-test package.")
            device.preflight()
            require(device.adb("install", "--no-streaming", str(args.apk), timeout=90).splitlines()[-1] == "Success",
                    "Fresh positive-test APK installation failed.")
            run_team(device, activity, args.team_ready)
        else:
            run_solo(device, activity)
        if args.upgrade_apk:
            data, url = load_fixture(args.team_ready) if args.edition == "team" else (None, None)
            before = owner_state(data, url) if data else None
            device.shell("am", "force-stop", device.package)
            upgraded = device.adb("install", "-r", "--no-streaming", str(args.upgrade_apk), timeout=90)
            require(upgraded.splitlines()[-1] == "Success", "Same-signer upgrade failed.")
            device.launch(activity)
            device.find_label("Point of sale" if data else "Working desk")
            if data:
                require(owner_state(data, url) == before, "Shared company changed during client upgrade.")
            print("PASS same-package, same-QA-signer upgrade and visible workspace; no application data deletion.")
        if args.edition == "team":
            run_team_host_switch(device, activity, args.team_ready)
            run_team_host_switch(device, activity, args.team_ready, recovery=True)
            run_team_revocation(device, activity, args.team_ready)
    finally:
        device.close()


if __name__ == "__main__":
    try:
        main()
    except (KeyError, OSError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        # Do not print commands with fixture passwords or UI hierarchy dumps.
        raise SystemExit(str(error) if isinstance(error, RuntimeError) else
                         f"Android runtime gate failed ({type(error).__name__}).") from None
