import { PublicKey } from '@solana/web3.js'

export type Invoice = { recipient: PublicKey; paise: number }
export type Quote = { paisePerSol: number; observedAt: number; expiresAt: number; source: 'CoinGecko API' }

export const SAMPLE_INVOICE =
  'scan-settle://invoice?recipient=9xqDhDPqMJXQwKDuKfPo1UYiMRE2pFYnMS7LFU7KSQ1Z&inr=49.00'

export function parseInvoice(input: string): Invoice {
  const match = /^scan-settle:\/\/invoice\?recipient=([1-9A-HJ-NP-Za-km-z]{32,44})&inr=(\d{1,4})(?:\.(\d{1,2}))?$/.exec(input)
  if (!match) throw new Error('Invalid invoice QR.')
  const [, address, rupees, decimal = ''] = match
  const paise = Number(rupees) * 100 + Number(decimal.padEnd(2, '0'))
  if (paise <= 0 || paise > 100000) throw new Error('Invoice amount is outside the devnet demo limits.')
  return { recipient: new PublicKey(address), paise }
}

export function lamportsFor(paise: number, paisePerSol: number) {
  const rate = BigInt(paisePerSol)
  return (BigInt(paise) * 1000000000n + rate - 1n) / rate
}

export function formatSol(lamports: bigint) {
  const digits = lamports.toString().padStart(10, '0')
  const decimal = digits.slice(-9).replace(/0+$/, '')
  return digits.slice(0, -9) + (decimal ? '.' + decimal : '')
}
