# Merchant mode on the emulator: sign in with Fake Wallet, open Charge, enter ₹49 and show the QR.
import re
import sys
import subprocess
import time
from pathlib import Path
from xml.etree import ElementTree

APP = "com.udaysehgal.scansettle"


def adb(*args, timeout=30):
    return subprocess.run(["adb", *args], check=True, timeout=timeout, stdout=subprocess.PIPE).stdout


def wait_for(operation, expected, timeout=70):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            result = operation()
            if result:
                return result
        except (subprocess.SubprocessError, ElementTree.ParseError):
            pass
        time.sleep(2)
    Path("android-charge-timeout.png").write_bytes(adb("exec-out", "screencap", "-p"))
    raise RuntimeError(f"Timed out waiting for {expected}")


def find(*labels):
    adb("shell", "uiautomator", "dump", "/sdcard/charge.xml")
    tree = ElementTree.fromstring(adb("shell", "cat", "/sdcard/charge.xml"))
    wanted = [label.casefold() for label in labels]
    for element in tree.iter("node"):
        text = (element.get("text") or element.get("content-desc", "")).strip().casefold()
        if text in wanted or any(text.startswith(w) for w in wanted if w.endswith("…")):
            bounds = [int(v) for v in re.findall(r"\d+", element.get("bounds", ""))]
            if len(bounds) == 4:
                return str((bounds[0] + bounds[2]) // 2), str((bounds[1] + bounds[3]) // 2)
    return None


def tap(*labels, timeout=70):
    adb("shell", "input", "tap", *wait_for(lambda: find(*labels), " or ".join(labels), timeout))


if len(sys.argv) > 1 and sys.argv[1] == "verify":
    wait_for(lambda: find("Paid ₹49.00"), "the merchant paid receipt", timeout=480)
    Path("android-merchant-paid.png").write_bytes(adb("exec-out", "screencap", "-p"))
    print("The installed Android app confirmed the associated ₹49 devnet payment.")
    raise SystemExit(0)

apk = next(Path("apk").rglob("*.apk"))
adb("install", "-r", str(apk), timeout=120)
recording = subprocess.Popen(["adb", "shell", "screenrecord", "--time-limit", "150", "/sdcard/charge.mp4"])
try:
    adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
    tap("Connect")
    tap("SIGN IN")
    tap("Charge")
    tap("Amount in ₹")
    adb("shell", "input", "text", "49")
    adb("shell", "input", "keyevent", "111")  # hide the keyboard
    tap("Show payment QR")
    wait_for(lambda: find("Waiting for payment on devnet…"), "the payment QR and devnet watcher")
    Path("android-charge-qr.png").write_bytes(adb("exec-out", "screencap", "-p"))
    print("Charge screen shows a ₹49 payment QR and is watching devnet.")
    time.sleep(4)
finally:
    adb("shell", "pkill", "-INT", "screenrecord")
    recording.wait(timeout=12)
    adb("pull", "/sdcard/charge.mp4", "android-charge.mp4")
