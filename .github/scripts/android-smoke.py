import re
import csv
import io
import json
import os
import struct
import subprocess
import time
from urllib.request import Request, urlopen
from pathlib import Path
from xml.etree import ElementTree

APP = "com.udaysehgal.scansettle"
MERCHANT = "9xqDhDPqMJXQwKDuKfPo1UYiMRE2pFYnMS7LFU7KSQ1Z"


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


def visible_elements():
    adb("shell", "uiautomator", "dump", "/sdcard/scan-settle.xml")
    tree = ElementTree.fromstring(adb("shell", "cat", "/sdcard/scan-settle.xml"))
    return list(tree.iter("node"))


def visible_label(*labels):
    for element in visible_elements():
        if (element.get("text") or element.get("content-desc", "")).strip().casefold() in [item.casefold() for item in labels]:
            bounds = [int(value) for value in re.findall(r"\d+", element.get("bounds", ""))]
            if len(bounds) == 4:
                return str((bounds[0] + bounds[2]) // 2), str((bounds[1] + bounds[3]) // 2)
    return None


def tap(*labels):
    point = wait_for(lambda: visible_label(*labels), " or ".join(labels))
    adb("shell", "input", "tap", *point)


def read_wallet_address():
    for element in visible_elements():
        value = (element.get("text") or element.get("content-desc", "")).strip()
        if re.fullmatch(r"[1-9A-HJ-NP-Za-km-z]{32,44}", value):
            return value
    return None


def rpc(method, *params):
    payload = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    request = Request("https://api.devnet.solana.com", data=payload, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=12) as response:
        result = json.load(response)
    if "error" in result:
        raise RuntimeError(f"Devnet {method}: {result['error'].get('message')}")
    return result["result"]


def screenshot_button(words):
    frame = adb("exec-out", "screencap", "-p")
    data = subprocess.run(["tesseract", "stdin", "stdout", "--psm", "11", "tsv"], input=frame,
                          check=True, capture_output=True).stdout.decode()
    lines = {}
    for row in csv.DictReader(io.StringIO(data), delimiter="\t"):
        if row["text"].strip():
            key = tuple(row[field] for field in ("block_num", "par_num", "line_num"))
            lines.setdefault(key, []).append(row)
    for line in lines.values():
        text = " ".join(row["text"] for row in line)
        if re.search(words, text, re.I):
            x = min(int(row["left"]) for row in line)
            right = max(int(row["left"]) + int(row["width"]) for row in line)
            y = int(line[0]["top"]) + int(line[0]["height"]) // 2
            return str((x + right) // 2), str(y)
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
wait_for(lambda: visible_label("Try a ₹49 example"), "the native checkout after signed wallet login")
tap("Account")
tap("Receive")
address = wait_for(read_wallet_address, "the emulator Fake Wallet public receiving address")
assert address != MERCHANT
print(f"Ephemeral devnet test wallet: {address}", flush=True)
starting = rpc("getBalance", address, {"commitment": "confirmed"})["value"]
faucet_error = None
if starting < 50_000_000:
    for attempt in range(3):
        try:
            rpc("requestAirdrop", address, 100_000_000, {"commitment": "confirmed"})
            wait_for(lambda: rpc("getBalance", address, {"commitment": "confirmed"})["value"] >= 50_000_000,
                     "the devnet faucet confirmation", timeout=45)
            faucet_error = None
            break
        except Exception as error:
            faucet_error = error
            if attempt < 2:
                time.sleep(5)

tap("Checkout")
tap("Try a ₹49 example")
# The quote updates a countdown every second, so UiAutomator cannot reach an
# idle window. Capture the foreground checkout for visual verification.
time.sleep(5)
wait_for(lambda: resumed([APP]), "the native app after loading the quote")
Path("android-checkout.png").write_bytes(adb("exec-out", "screencap", "-p"))
print("The installed app completed Fake Wallet sign-in and opened the ₹49 example.")
if faucet_error:
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        summary.write(f"Funded transfer blocked by the public Solana devnet faucet: {faucet_error}\n")
    raise RuntimeError("Devnet test faucet could not fund the emulator wallet") from faucet_error

frame = adb("exec-out", "screencap", "-p")
width, height = struct.unpack(">II", frame[16:24])
adb("shell", "input", "swipe", str(width // 2), str(height * 4 // 5), str(width // 2), str(height // 3), "420")
review = wait_for(lambda: screenshot_button(r"review in wallet"), "the payment review button")
adb("shell", "input", "tap", *review)
wait_for(lambda: resumed(wallets), "Fake Wallet transaction approval")
Path("android-transaction-review.png").write_bytes(adb("exec-out", "screencap", "-p"))
tap("SIGN AND SEND", "SIGN & SEND", "SIGN AND SEND TRANSACTIONS", "APPROVE", "SIGN")


def confirmed_payment():
    entries = rpc("getSignaturesForAddress", address, {"commitment": "confirmed", "limit": 5})
    for entry in entries:
        if entry["err"] is not None:
            continue
        entry_signature = entry["signature"]
        tx = rpc("getTransaction", entry_signature,
                 {"commitment": "confirmed", "encoding": "jsonParsed", "maxSupportedTransactionVersion": 1})
        if not tx or tx["meta"]["err"] is not None:
            continue
        for instruction in tx["transaction"]["message"]["instructions"]:
            data = instruction.get("parsed", {})
            info = data.get("info", {}) if isinstance(data, dict) else {}
            if info.get("source") == address and info.get("destination") == MERCHANT and info.get("lamports", 0) > 0:
                return entry_signature, info["lamports"]
    return None


signature, lamports = wait_for(confirmed_payment, "a confirmed devnet payment", timeout=95)
frame = adb("exec-out", "screencap", "-p")
Path("android-payment.png").write_bytes(frame)
receipt = {"signature": signature, "lamports": lamports, "payer": address, "recipient": MERCHANT, "cluster": "devnet"}
Path("android-payment.json").write_text(json.dumps(receipt, indent=2) + "\n")
print(f"Confirmed {lamports} devnet lamports: https://explorer.solana.com/tx/{signature}?cluster=devnet")
