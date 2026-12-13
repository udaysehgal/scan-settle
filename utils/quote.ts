import type { Quote } from '@/utils/invoice'

export const QUOTE_ORIGIN = process.env.EXPO_PUBLIC_QUOTE_ORIGIN || 'https://scan-settle-quotes.vercel.app'

// A fresh SOL/INR quote from the Scan & Settle quote service, which reads CoinGecko.
export async function fetchQuote(): Promise<Quote> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 9000)
  try {
    const response = await fetch(`${QUOTE_ORIGIN}/api/quote`, { signal: controller.signal })
    const result: Quote = await response.json()
    if (!response.ok || !Number.isSafeInteger(result.paisePerSol) || result.paisePerSol <= 0
        || !Number.isFinite(result.observedAt) || !Number.isFinite(result.expiresAt)
        || result.expiresAt <= Date.now() || result.source !== 'CoinGecko API') throw new Error('Bad quote')
    return result
  } finally {
    clearTimeout(timeout)
  }
}
