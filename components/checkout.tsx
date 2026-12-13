import { useEffect, useRef, useState } from 'react'
import { Linking, ScrollView, StyleSheet } from 'react-native'
import { Button, Card, Text } from 'react-native-paper'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useCluster } from '@/components/cluster/cluster-provider'
import { ClusterNetwork } from '@/components/cluster/cluster-network'
import { formatSol, type Invoice, lamportsFor, parseInvoice, type Quote, SAMPLE_INVOICE } from '@/utils/invoice'

const origin = process.env.EXPO_PUBLIC_QUOTE_ORIGIN || 'https://scan-settle-quotes.vercel.app'
const priceSource = 'https://www.coingecko.com/en/coins/solana/inr'

export default function Checkout() {
  const { account, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedCluster } = useCluster()
  const [permission, requestPermission] = useCameraPermissions()
  const [scanning, setScanning] = useState(false)
  const scanLock = useRef(false)
  const paymentLock = useRef(false)
  const [invoice, setInvoice] = useState<Invoice>()
  const [quote, setQuote] = useState<Quote>()
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const [signature, setSignature] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [now, setNow] = useState(Date.now)
  const expiry = quote ? Math.max(0, Math.ceil((quote.expiresAt - now) / 1000)) : 0
  const lamports = invoice && quote ? lamportsFor(invoice.paise, quote.paisePerSol) : null

  useEffect(() => {
    if (!quote) return
    const interval = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(interval)
  }, [quote])

  async function refresh() {
    setQuote(undefined)
    setMessage('')
    setPending(true)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 9000)
    try {
      const response = await fetch(`${origin}/api/quote`, { signal: controller.signal })
      const result: Quote = await response.json()
      if (!response.ok || !Number.isSafeInteger(result.paisePerSol) || result.paisePerSol <= 0
          || !Number.isFinite(result.observedAt) || !Number.isFinite(result.expiresAt)
          || result.expiresAt <= Date.now() || result.source !== 'CoinGecko API') throw new Error('Bad quote')
      setNow(Date.now())
      setQuote(result)
    } catch {
      setMessage('A current CoinGecko quote is unavailable. Try again.')
    } finally {
      clearTimeout(timeout)
      setPending(false)
    }
  }

  function accept(data: string) {
    if (scanLock.current || pending) return
    scanLock.current = true
    setScanning(false)
    setSignature('')
    setConfirmed(false)
    try {
      setInvoice(parseInvoice(data))
      void refresh()
    } catch {
      setInvoice(undefined)
      setQuote(undefined)
      setMessage('Use a valid Scan & Settle invoice for ₹0.01–₹1,000.')
    }
  }

  async function startScan() {
    const access = permission?.granted ? permission : await requestPermission()
    if (!access.granted) return setMessage('Allow camera access to scan the invoice QR.')
    scanLock.current = false
    setMessage('')
    setScanning(true)
  }

  async function pay() {
    if (paymentLock.current || !account || !invoice || !quote || !lamports || signature) return
    if (selectedCluster.network !== ClusterNetwork.Devnet) return setMessage('Connect to devnet to pay.')
    if (quote.expiresAt <= Date.now()) return setMessage('Refresh the expired quote before paying.')
    paymentLock.current = true
    setPending(true)
    setMessage('')
    let sent = ''
    try {
      const { context, value } = await connection.getLatestBlockhashAndContext('confirmed')
      if (quote.expiresAt <= Date.now()) throw new Error('The quote expired. Refresh it before paying.')
      const transaction = new VersionedTransaction(new TransactionMessage({
        payerKey: account.address,
        recentBlockhash: value.blockhash,
        instructions: [SystemProgram.transfer({ fromPubkey: account.address, toPubkey: invoice.recipient, lamports })],
      }).compileToLegacyMessage())
      sent = await signAndSendTransactions(transaction, context.slot)
      setSignature(sent)
      const result = await connection.confirmTransaction({ ...value, signature: sent }, 'confirmed')
      if (result.value.err) throw new Error('The transfer failed on-chain.')
      setConfirmed(true)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Wallet payment did not complete.'
      setMessage(sent ? `${reason} Check the signature before paying this invoice again.` : reason)
    } finally {
      paymentLock.current = false
      setPending(false)
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text variant="headlineLarge">Scan &amp; Settle</Text>
      <Text>Scan a rupee invoice and review the SOL amount before approving in your wallet.</Text>
      <Text variant="labelLarge">Solana devnet · test SOL</Text>
      {scanning ? (
        <>
          <CameraView style={styles.camera} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => accept(data)} />
          <Button onPress={() => setScanning(false)}>Cancel scanner</Button>
        </>
      ) : (
        <>
          <Button mode="contained" disabled={pending} onPress={() => void startScan()}>Scan invoice QR</Button>
          <Button disabled={pending} onPress={() => { scanLock.current = false; accept(SAMPLE_INVOICE) }}>Try a ₹49 example</Button>
        </>
      )}
      {invoice && (
        <Card mode="outlined">
          <Card.Content style={styles.invoice}>
            <Text variant="labelLarge">Invoice amount</Text>
            <Text variant="displaySmall">₹{(invoice.paise / 100).toFixed(2)}</Text>
            <Text variant="labelLarge">Recipient on devnet</Text>
            <Text selectable>{invoice.recipient.toBase58()}</Text>
            {quote && lamports !== null && (
              <>
                <Text variant="headlineSmall">{formatSol(lamports)} SOL</Text>
                <Text>₹{(quote.paisePerSol / 100).toFixed(2)} per SOL · {expiry ? `expires in ${expiry}s` : 'Quote expired'}</Text>
                <Text onPress={() => void Linking.openURL(priceSource)} accessibilityRole="link">Price data by CoinGecko ↗</Text>
              </>
            )}
            {!signature && (
              <>
                {(!quote || !expiry) && <Button disabled={pending} onPress={() => void refresh()}>Refresh quote</Button>}
                <Button mode="contained" loading={pending} disabled={pending || !quote || !expiry}
                  onPress={() => void pay()}>Review in wallet</Button>
              </>
            )}
            {signature && (
              <>
                <Text variant="titleMedium">{confirmed ? 'Transfer confirmed' : 'Transfer submitted'}</Text>
                <Button onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${signature}?cluster=devnet`)}>
                  Check on Solana Explorer ↗
                </Button>
              </>
            )}
          </Card.Content>
        </Card>
      )}
      {!!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 14 },
  camera: { height: 280, borderRadius: 14, overflow: 'hidden' },
  invoice: { gap: 12 },
})
