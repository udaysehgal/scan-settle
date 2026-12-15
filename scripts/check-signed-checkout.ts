import assert from 'node:assert/strict'
import { Keypair, SystemProgram, Transaction, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { getReviewedPayment } from '../utils/reviewed-payment'

const payer = Keypair.generate()
const recipient = Keypair.generate().publicKey
const recentBlockhash = Keypair.generate().publicKey.toBase58()

function makePayment(lamports: number) {
  const message = new TransactionMessage({
    payerKey: payer.publicKey,
    recentBlockhash,
    instructions: [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: recipient, lamports })],
  })
  return new VersionedTransaction(message.compileToLegacyMessage())
}

const requested = makePayment(9_500_000)
const signed = makePayment(9_500_000)
signed.sign([payer])
const legacyWalletResponse = Transaction.from(signed.serialize())
assert.equal('message' in legacyWalletResponse, false)
const reviewed = getReviewedPayment(requested, legacyWalletResponse)
assert.deepEqual(Buffer.from(reviewed.bytes), Buffer.from(signed.serialize()))
assert.deepEqual(reviewed.signature, signed.signatures[0])

const changed = makePayment(10_000_000)
changed.sign([payer])
assert.throws(() => getReviewedPayment(requested, Transaction.from(changed.serialize())), /different transaction/)
assert.throws(() => getReviewedPayment(requested, requested), /did not sign/)
console.log('Legacy Wallet Adapter response and signed-wire verification passed.')
