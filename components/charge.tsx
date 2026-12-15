import { useEffect, useRef, useState } from 'react'
import { Linking, ScrollView, StyleSheet, View } from 'react-native'
import { Button, Card, Text, TextInput } from 'react-native-paper'
import QRCode from 'react-native-qrcode-svg'
import { Keypair, SystemProgram } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useCluster } from '@/components/cluster/cluster-provider'
import { ClusterNetwork } from '@/components/cluster/cluster-network'
import { fetchQuote } from '@/utils/quote'
import { formatSol, type Invoice, invoiceUrl, paiseFor, paiseFromInput } from '@/utils/invoice'

// A payment counts when its rupee value at a fresh CoinGecko quote is within 1% of the invoice,
// which allows for the price moving between the payer's quote and the merchant's check.
const TOLERANCE = 0.99

type Payment = { signature: string; payer: string; lamports: bigint; paise: number; paisePerSol: number; enough: boolean }

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function Charge() {
  const { account, connection } = useMobileWallet()
  const { selectedCluster } = useCluster()
  const [amount, setAmount] = useState('')
  const [invoice, setInvoice] = useState<Invoice>()
  const [payment, setPayment] = useState<Payment>()
  const [message, setMessage] = useState('')
  const [watching, setWatching] = useState(false)
  const seen = useRef(new Set<string>())

  const paise = paiseFromInput(amount)

  function create() {
    if (!account) return setMessage('Connect your wallet first. Payments go to its address.')
    if (selectedCluster.network !== ClusterNetwork.Devnet) return setMessage('Switch to devnet in Settings to charge.')
    if (!paise) return setMessage('Enter an amount from ₹0.01 to ₹1,000.')
    seen.current = new Set()
    setMessage('')
    setPayment(undefined)
    setInvoice({ recipient: account.address, paise, reference: Keypair.generate().publicKey })
    setWatching(true)
  }

  // Watch devnet for a transaction that carries this invoice's reference key.
  useEffect(() => {
    if (!invoice?.reference || !watching) return
    let stopped = false
    let polling = false
    const reference = invoice.reference
    async function poll() {
      if (polling || stopped) return
      polling = true
      try {
        const signatures = await connection.getSignaturesForAddress(reference, { limit: 5 }, 'confirmed')
        for (const entry of signatures) {
          if (stopped || entry.err || seen.current.has(entry.signature)) continue
          const tx = await connection.getParsedTransaction(entry.signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 1 })
          if (!tx) continue
          const keys = tx?.transaction.message.accountKeys.map((k) => k.pubkey.toBase58()) || []
          if (!tx.meta || tx.meta.err || !keys.includes(reference.toBase58())) {
            seen.current.add(entry.signature)
            continue
          }
          let lamports = 0n
          let payer = ''
          for (const ix of tx.transaction.message.instructions) {
            if (!('parsed' in ix) || !ix.programId.equals(SystemProgram.programId) || ix.parsed?.type !== 'transfer') continue
            const info = ix.parsed.info as { source: string; destination: string; lamports: number }
            if (info.destination !== invoice!.recipient.toBase58()) continue
            lamports += BigInt(info.lamports)
            payer = info.source
          }
          if (lamports === 0n) {
            seen.current.add(entry.signature)
            continue
          }
          const quote = await fetchQuote()
          if (stopped) return
          seen.current.add(entry.signature)
          const value = paiseFor(lamports, quote.paisePerSol)
          setPayment({ signature: entry.signature, payer, lamports, paise: value, paisePerSol: quote.paisePerSol, enough: value >= invoice!.paise * TOLERANCE })
          setWatching(false)
          return
        }
      } catch {
        // Devnet RPC hiccups are retried on the next poll.
      } finally {
        polling = false
      }
    }
    void poll()
    const interval = setInterval(() => void poll(), 2500)
    return () => { stopped = true; clearInterval(interval) }
  }, [invoice, watching, connection])

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text variant="headlineLarge">Charge</Text>
      <Text>Enter a rupee amount and show the QR. The customer scans it in Scan &amp; Settle and pays in SOL from their wallet. This phone confirms the payment on-chain.</Text>
      {!invoice || payment ? (
        <>
          <TextInput mode="outlined" label="Amount in ₹" keyboardType="decimal-pad" value={amount}
            onChangeText={setAmount} left={<TextInput.Affix text="₹" />} />
          <Button mode="contained" disabled={!paise} onPress={create}>Show payment QR</Button>
          {!account && <Text>Connect a wallet from the Account tab. Payments are sent to its address.</Text>}
        </>
      ) : null}
      {invoice && !payment && (
        <Card mode="outlined">
          <Card.Content style={styles.qrCard}>
            <Text variant="displaySmall">{rupees(invoice.paise)}</Text>
            <Text variant="titleMedium">{watching ? 'Waiting for payment on devnet…' : 'Stopped watching'}</Text>
            <View style={styles.qr}>
              <QRCode value={invoiceUrl(invoice)} size={240} backgroundColor="#ffffff" />
            </View>
            <Text variant="bodySmall" selectable>To {invoice.recipient.toBase58()}</Text>
            <Button onPress={() => { setInvoice(undefined); setWatching(false) }}>Cancel</Button>
          </Card.Content>
        </Card>
      )}
      {invoice && payment && (
        <Card mode="outlined" style={payment.enough ? styles.paid : styles.short}>
          <Card.Content style={styles.qrCard}>
            <Text variant="headlineMedium">{payment.enough ? `Paid ${rupees(invoice.paise)}` : 'Payment is short'}</Text>
            <Text variant="titleMedium">{formatSol(payment.lamports)} SOL received</Text>
            <Text>Worth {rupees(payment.paise)} at ₹{(payment.paisePerSol / 100).toFixed(2)} per SOL (CoinGecko, now). Invoice {rupees(invoice.paise)}.</Text>
            <Text variant="bodySmall" selectable>From {payment.payer}</Text>
            <Button onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${payment.signature}?cluster=devnet`)}>Check on Solana Explorer ↗</Button>
            <Button mode="contained" onPress={() => { setInvoice(undefined); setPayment(undefined); setAmount('') }}>New charge</Button>
          </Card.Content>
        </Card>
      )}
      {!!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 14 },
  qrCard: { gap: 10, alignItems: 'center' },
  qr: { padding: 14, backgroundColor: '#ffffff', borderRadius: 12 },
  paid: { borderColor: '#2e7d32', borderWidth: 2 },
  short: { borderColor: '#c62828', borderWidth: 2 },
})

