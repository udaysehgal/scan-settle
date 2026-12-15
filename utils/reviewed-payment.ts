import { type Transaction, VersionedTransaction } from '@solana/web3.js'

export function getReviewedPayment(requested: VersionedTransaction, signed: Transaction | VersionedTransaction) {
  // Wallet Adapter decodes a legacy message into Transaction even if the request used VersionedTransaction.
  const bytes = Uint8Array.from(signed.serialize())
  const normalized = VersionedTransaction.deserialize(bytes)
  const expected = requested.message.serialize()
  const received = normalized.message.serialize()
  if (received.length !== expected.length || !received.every((byte, index) => byte === expected[index])) {
    throw new Error('The wallet returned a different transaction.')
  }
  const signature = normalized.signatures[0]
  if (!signature?.some((byte) => byte !== 0)) throw new Error('The wallet did not sign the payment.')
  return { bytes, signature }
}
