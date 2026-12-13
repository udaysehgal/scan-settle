# Scan & Settle

Scan a merchant's rupee invoice, review its SOL quote, and approve a test SOL payment through your Android wallet.

## Install and try

[Download the standalone devnet APK](https://github.com/udaysehgal/scan-settle/releases/download/long-tail-android/Scan-Settle-Devnet.apk). You can also use the Android workflow or build locally with a JDK and Android SDK.

```sh
npm install
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
```

The standalone APK is at `android/app/build/outputs/apk/release/app-release.apk`. Install it and a Mobile Wallet Adapter wallet such as Fake Wallet for an emulator. Connect on Solana devnet and fund the test wallet with test SOL. On the Checkout tab, scan the [sample invoice](https://scan-settle-quotes.vercel.app/) or tap **Try a ₹49 example**. Review the recipient and amount, tap **Review in wallet**, and approve. Follow the confirmed signature to Solana Explorer.

An invoice has this form.

```text
scan-settle://invoice?recipient=DEVNET_PUBLIC_KEY&inr=49.00
```

## How CoinGecko API is used

The separate quote service fetches a timestamped SOL/INR price from CoinGecko and returns a 90-second quote. The checkout converts invoice paise to exact integer lamports and labels the source. An expired quote must be refreshed before wallet approval. An optional CoinGecko subscription key belongs in the quote server's environment, outside the Android app.

## How Solana Mobile is used

The project began with `npx solana-mobile@latest create scan-settle --template expo-web3js-paper`. Expo Camera reads the invoice QR. The template's Mobile Wallet Adapter connects to devnet. The checkout then obtains a fresh blockhash, asks the connected wallet to sign and send, and checks confirmation. Only devnet payments are enabled.

## Build window

The native checkout, invoice parser, price service, devnet transfer flow and APK workflow were built during Long Tail.

The [Android emulator run](https://github.com/udaysehgal/scan-settle/actions/runs/49146403127) verified a clean install of the published APK, signed Fake Wallet login through Mobile Wallet Adapter, and the ₹49 example with a live SOL quote.

- [App launch on the emulator](docs/android-connect.png)
- [Fake Wallet authorization request](docs/android-wallet-handoff.png)
- [Live SOL quote in the installed app](docs/android-checkout.png)
