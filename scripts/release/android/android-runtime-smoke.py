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

    def editors(self, count):
        def visible(nodes):
            fields = [n for n in nodes if n.get("class") == "android.widget.EditText" and centre(n)]
            fields.sort(key=lambda n: centre(n)[1])
            return fields if len(fields) == count else None
        return self.wait(visible, f"{count} visible editable field(s)")

    def tap(self, node):
        position = centre(node)
        require(position, "Requested control has no touch target.")
        self.shell("input", "tap", *(str(v) for v in position))

    def fill_empty(self, node, value):
        require(SAFE_INPUT.fullmatch(value), "Fixture value contains characters the ADB input gate does not permit.")
        self.tap(node)
        self.shell("input", "text", value)

    def viewport(self, nodes):
        # Use the native WebView bounds, clipped to the physical display.
        # A fixed y=720 swipe can land in the keyboard or a different layout.
        sizes = re.findall(r"(\d+)x(\d+)", self.shell("wm", "size"))
        require(sizes, "Unable to determine emulator display size.")
        width, height = map(int, sizes[-1])
        views = []
        for node in nodes:
            if node.get("package") == self.package and node.get("class") == "android.webkit.WebView":
                box = BOUNDS.fullmatch(node.get("bounds", ""))
                if box:
                    a,b,c,d = map(int, box.groups())
                    rect = (max(0,a), max(0,b), min(width,c), min(height,d))
                    if rect[2] > rect[0] and rect[3] > rect[1]:
                        views.append(rect)
        return max(views, key=lambda v:(v[2]-v[0])*(v[3]-v[1])) if views else (0,0,width,height)

    def receipt_target(self):
        """Bounded native scrolling only; do not submit until unique target found."""
        for attempt in range(9):
            nodes = self.ui()
            require(self.is_visible_app(nodes), "Expected Team app during checkout.")
            # Detect actual visible keyboard nodes, rather than stale IME service flags.
            if any("inputmethod" in n.get("package", "").casefold() and centre(n) for n in nodes):
                self.shell("input", "keyevent", "4")
                time.sleep(.5)
                nodes = self.ui()
                require(self.is_visible_app(nodes), "Team app disappeared after keyboard dismissal.")
                require(not any("inputmethod" in n.get("package", "").casefold() and centre(n) for n in nodes),
                        "Native keyboard still covers checkout; refusing to swipe or submit.")
            left, top, right, bottom = self.viewport(nodes)
            candidates = {}
            for n in nodes:
                if (n.get("package") == self.package and n.get("enabled") == "true" and
                    "issue receipt" in (n.get("text","").casefold(),n.get("content-desc","").casefold())):
                    pt = centre(n)
                    if pt and left+8 <= pt[0] <= right-8 and top+8 <= pt[1] <= bottom-8:
                        candidates[pt] = n
            if len(candidates) == 1:
                return next(iter(candidates.values()))
            require(not candidates, "Ambiguous visible receipt submit controls; refusing to tap.")
            if attempt == 8:
                bounds = [n.get("bounds", "") for n in nodes if n.get("package") == self.package and
                          "issue receipt" in (n.get("text","").casefold(),n.get("content-desc","").casefold())]
                print(f"Receipt target bounds={bounds}; native viewport={(left,top,right,bottom)}")
                break
            x = left+(right-left)//2
            y1 = top+int((bottom-top)*.84)
            y2 = top+int((bottom-top)*.22)
            require(y1-y2 >= 100, "Native viewport too small to scroll safely.")
            self.shell("input", "swipe", str(x), str(y1), str(x), str(y2), "400")
            time.sleep(.6)
        raise RuntimeError("Receipt submit not uniquely visible after bounded native scrolling.")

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


def owner_state(data, url):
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
        conn.request("GET", "/api/workspace", headers={"Cookie": cookie, "Host": url.netloc})
        res = conn.getresponse()
        require(res.status == 200, "Owner could not read the isolated fixture.")
        return json.loads(res.read())["workspace"]
    finally:
        conn.close()


def run_team(device, activity, ready):
    data, url = load_fixture(ready)
    before = owner_state(data, url)
    require(not before["invoices"] and next(p for p in before["products"] if p["sku"] == data["sku"])
            ["stock"] == data["startingStock"], "Team fixture must be unused.")
    device.launch(activity)
    device.find_label("Team server address")
    device.fill_empty(device.editors(1)[0], data["origin"])
    device.tap(device.find_label("Connect securely", control=True))
    device.find_label("Sign in to ShopX")
    first, _ = device.editors(2)
    device.fill_empty(first, data["email"])
    # Refetch both fields: the native keyboard may reposition the second field.
    device.fill_empty(device.editors(2)[1], data["staffPassword"])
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
        print("Team Android UI labels after sign-in wait: " + " | ".join(labels[:80]))
        if any(value.casefold() == "sign in to shopx" for value in labels):
            device.tap(device.find_label("Sign in to ShopX", control=True))
            device.find_label("Point of sale", seconds=60)
        else:
            raise
    device.tap(device.find_label(data["productName"], contains=True))
    # A native portrait WebView may expose offscreen labels with zero bounds.
    # Scroll the actual viewport, then submit exactly once.
    device.tap(device.receipt_target())
    device.find_label("Receipt SX-00001")
    after = owner_state(data, url)
    require(len(after["invoices"]) == 1 and after["invoices"][0]["total"] == data["totalPaise"],
            "Owner did not see the exact cashier receipt.")
    require(next(p for p in after["products"] if p["sku"] == data["sku"])
            ["stock"] == data["startingStock"] - 1, "Owner did not see the expected shared stock change.")
    device.shell("am", "force-stop", device.package)
    device.launch(activity)
    device.find_label("Point of sale")
    require(owner_state(data, url) == after, "Shared company changed after client restart.")
    print("PASS Team emulator: exact APK, TLS sign-in, cashier receipt, shared owner stock, restart.")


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
    finally:
        device.close()


if __name__ == "__main__":
    try:
        main()
    except (KeyError, OSError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        # Do not print commands with fixture passwords or UI hierarchy dumps.
        raise SystemExit(str(error) if isinstance(error, RuntimeError) else
                         f"Android runtime gate failed ({type(error).__name__}).") from None
