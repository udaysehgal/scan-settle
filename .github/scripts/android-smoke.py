import re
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
    raise RuntimeError(f"Timed out waiting for {expected}")


def visible_label(label):
    adb("shell", "uiautomator", "dump", "/sdcard/scan-settle.xml")
    tree = ElementTree.fromstring(adb("shell", "cat", "/sdcard/scan-settle.xml"))
    for element in tree.iter("node"):
        if (element.get("text") or element.get("content-desc", "")).strip() == label:
            bounds = [int(value) for value in re.findall(r"\d+", element.get("bounds", ""))]
            if len(bounds) == 4:
                return str((bounds[0] + bounds[2]) // 2), str((bounds[1] + bounds[3]) // 2)
    return None


def resumed(wallet_packages):
    activities = adb("shell", "dumpsys", "activity", "activities").decode()
    for line in activities.splitlines():
        if "ResumedActivity" in line and any(f"{package}/" in line for package in wallet_packages):
            return line.strip()
    return None


apks = list(Path("apk").rglob("*.apk"))
if len(apks) != 1:
    raise RuntimeError(f"Expected one standalone APK, found {len(apks)}")
adb("install", str(apks[0]), timeout=120)
adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
point = wait_for(lambda: visible_label("Connect"), "the native Connect button")
Path("android-connect.png").write_bytes(adb("exec-out", "screencap", "-p"))
wallets = [
    line.removeprefix("package:").strip()
    for line in adb("shell", "pm", "list", "packages").decode().splitlines()
    if "fakewallet" in line.lower()
]
if not wallets:
    raise RuntimeError("The official testing wallet did not install.")
adb("shell", "input", "tap", *point)
print(wait_for(lambda: resumed(wallets), "Mobile Wallet Adapter to open Fake Wallet"))
Path("android-wallet-handoff.png").write_bytes(adb("exec-out", "screencap", "-p"))
sign_in = wait_for(lambda: visible_label("SIGN IN"), "Fake Wallet sign-in approval")
adb("shell", "input", "tap", *sign_in)
example = wait_for(lambda: visible_label("Try a ₹49 example"), "the native checkout after signed wallet login")
adb("shell", "input", "tap", *example)
# The quote updates a countdown every second, so UiAutomator cannot reach an
# idle window. Capture the foreground checkout for visual verification.
time.sleep(5)
wait_for(lambda: resumed([APP]), "the native app after loading the quote")
Path("android-checkout.png").write_bytes(adb("exec-out", "screencap", "-p"))
print("The installed app completed Fake Wallet sign-in and opened the ₹49 example.")
