import { PublicKey } from '@solana/web3.js'

// reference: a one-time public key the payer adds to the transfer as a read-only account,
// so the merchant can find this exact payment on-chain (the Solana Pay reference pattern).
export type Invoice = { recipient: PublicKey; paise: number; reference?: PublicKey }
export type Quote = { paisePerSol: number; observedAt: number; expiresAt: number; source: 'CoinGecko API' }

export const SAMPLE_INVOICE =
  'scan-settle://invoice?recipient=9xqDhDPqMJXQwKDuKfPo1UYiMRE2pFYnMS7LFU7KSQ1Z&inr=49.00'

const KEY = '[1-9A-HJ-NP-Za-km-z]{32,44}'
const INVOICE = new RegExp(`^scan-settle://invoice\\?recipient=(${KEY})&inr=(\\d{1,4})(?:\\.(\\d{1,2}))?(?:&ref=(${KEY}))?$`)

export function parseInvoice(input: string): Invoice {
  const match = INVOICE.exec(input)
  if (!match) throw new Error('Invalid invoice QR.')
  const [, address, rupees, decimal = '', ref] = match
  const paise = Number(rupees) * 100 + Number(decimal.padEnd(2, '0'))
  if (paise <= 0 || paise > 100000) throw new Error('Invoice amount is outside the devnet demo limits.')
  const recipient = new PublicKey(address)
  const reference = ref ? new PublicKey(ref) : undefined
  if (reference?.equals(recipient)) throw new Error('Invalid invoice reference.')
  return { recipient, paise, reference }
}

export function invoiceUrl({ recipient, paise, reference }: Invoice) {
  const inr = `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`
  return `scan-settle://invoice?recipient=${recipient.toBase58()}&inr=${inr}${reference ? `&ref=${reference.toBase58()}` : ''}`
}

// Rupee input like "49", "49.5" or "1,000.00" to paise; null when invalid or out of the demo range.
export function paiseFromInput(text: string): number | null {
  const match = /^(\d{1,4})(?:\.(\d{0,2}))?$/.exec(text.replace(/,/g, '').trim())
  if (!match) return null
  const paise = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'))
  return paise > 0 && paise <= 100000 ? paise : null
}

export function lamportsFor(paise: number, paisePerSol: number) {
  const rate = BigInt(paisePerSol)
  return (BigInt(paise) * 1000000000n + rate - 1n) / rate
}

// Rupee value of a lamport amount at a quote, in paise (rounded down).
export function paiseFor(lamports: bigint, paisePerSol: number) {
  return Number((lamports * BigInt(paisePerSol)) / 1000000000n)
}

export function formatSol(lamports: bigint) {
  const digits = lamports.toString().padStart(10, '0')
  const decimal = digits.slice(-9).replace(/0+$/, '')
  return digits.slice(0, -9) + (decimal ? '.' + decimal : '')
}
