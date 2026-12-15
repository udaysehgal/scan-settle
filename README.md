# Scan & Settle

Charge in rupees, get paid in SOL, phone to phone. The merchant enters ₹49 and shows a QR. The customer scans it, sees a live CoinGecko quote, and approves the SOL payment in their wallet through Mobile Wallet Adapter. The merchant's phone confirms the payment on-chain and checks it was worth ₹49.

- **Charge tab (merchant).** Enter an amount and tap **Show payment QR**. The invoice names the connected wallet as recipient and carries a one-time reference key. The phone watches devnet for a transaction with that reference, then values the SOL received at a fresh CoinGecko quote. It shows **Paid ₹49.00** when the value is within 1% of the invoice, or **Payment is short** otherwise.
- **Checkout tab (customer).** Scan the QR or tap **Try a ₹49 example**. The app shows the rupee amount, the recipient and the SOL amount from a 90-second CoinGecko quote. **Review in wallet** sends a transfer that includes the invoice's reference.

## Install and try

[Download the standalone devnet APK](https://github.com/udaysehgal/scan-settle/releases/download/long-tail-merchant/Scan-Settle-Merchant.apk). You can also use the Android workflow or build locally with a JDK and Android SDK.

**New wallet with no test SOL?** Connect in the app, copy your address from **Account → Receive**, and paste it at [scan-settle-quotes.vercel.app/test-sol](https://scan-settle-quotes.vercel.app/test-sol). It sends 0.02 devnet SOL, enough for the ₹49 checkout, from the project's own devnet wallet, so it doesn't depend on the rate-limited public faucet.

```sh
npm install
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
```

The standalone APK is at `android/app/build/outputs/apk/release/app-release.apk`. Install it with a Mobile Wallet Adapter wallet. Use Solflare or Phantom set to devnet on a phone, or Fake Wallet on an emulator (`npx solana-mobile@latest device install fakewallet`). Connect on Solana devnet and fund the test wallet with test SOL. You can request it from the [Solana faucet](https://faucet.solana.com/).

On the Checkout tab, scan the [sample invoice](https://scan-settle-quotes.vercel.app/) or tap **Try a ₹49 example**. The live quote shows the SOL amount before you pay. Review the recipient and amount, tap **Review in wallet**, and approve. Follow the confirmed signature to Solana Explorer. For a two-device test, open **Charge** on one device and **Checkout** on the other.

An invoice has this form.

```text
scan-settle://invoice?recipient=DEVNET_PUBLIC_KEY&inr=49.00
```

## How CoinGecko API is used

The separate quote service fetches a timestamped SOL/INR price from CoinGecko and returns a 90-second quote. The checkout converts invoice paise to exact integer lamports and labels the source. An expired quote must be refreshed before wallet approval. The merchant's phone fetches its own fresh quote to value the SOL it received, so both sides of the counter price the payment with CoinGecko. An optional CoinGecko subscription key belongs in the quote server's environment, outside the Android app.

## How Solana Mobile is used

- **Mobile Wallet Adapter.** The customer signs in with the wallet (SIWS), then approves the transfer in it. The app never holds a key.
- **On-chain confirmation for the merchant.** The customer's transfer instruction carries the invoice's reference key as a read-only account, the same pattern as Solana Pay. The merchant's phone finds the payment with `getSignaturesForAddress(reference)` and reads the received lamports from the parsed transaction.
- **Native camera.** Expo Camera scans the QR. Wrapped web apps can't do this as cleanly, and the flow only makes sense with two phones at a counter.


The project began with `npx solana-mobile@latest create scan-settle --template expo-web3js-paper`. Expo Camera reads the invoice QR. The template's Mobile Wallet Adapter connects to devnet. The checkout then obtains a fresh blockhash, asks the connected wallet to sign and send, and checks confirmation. Only devnet payments are enabled.

## Build window

The native checkout, merchant Charge screen with on-chain confirmation, invoice format, price service, devnet transfer flow and APK workflow were built during Long Tail.

The [merchant APK emulator run](https://github.com/udaysehgal/scan-settle/actions/runs/49377960323) verified a clean install, Fake Wallet login through Mobile Wallet Adapter, and an installed Charge screen that generates a ₹49 payment QR and watches devnet.

The [funded checkout emulator run](https://github.com/udaysehgal/scan-settle/actions/runs/49622836384) installed the published APK, signed a ₹49 checkout in Fake Wallet through Mobile Wallet Adapter, and showed "Transfer confirmed" for a [finalized devnet payment](https://explorer.solana.com/tx/57S29oMy5wZcJFoFpsfUhoefBwqTM3qFfYJTCNPRpzuF9oWg4S1xnXDdbmiiCGNCDwonoQWXbc83gMj7QDDtVqay?cluster=devnet). [Demo video](https://youtu.be/w_PCXIK0ZOE)

- [App launch on the emulator](docs/android-connect.png)
- [Fake Wallet authorization request](docs/android-wallet-handoff.png)
- [Live SOL quote in the installed app](docs/android-checkout.png)
- [Merchant invoice and devnet watcher](docs/android-merchant-qr.png)
