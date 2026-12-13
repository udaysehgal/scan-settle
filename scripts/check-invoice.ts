import assert from 'node:assert/strict'
import { Keypair } from '@solana/web3.js'
import { invoiceUrl, parseInvoice, paiseFromInput, lamportsFor, paiseFor, SAMPLE_INVOICE } from '../utils/invoice'
const recipient = Keypair.generate().publicKey, reference = Keypair.generate().publicKey
const url = invoiceUrl({ recipient, paise: 4905, reference })
assert.match(url, /inr=49\.05&ref=/)
const back = parseInvoice(url)
assert.equal(back.paise, 4905); assert.ok(back.reference!.equals(reference)); assert.ok(back.recipient.equals(recipient))
assert.equal(parseInvoice(SAMPLE_INVOICE).reference, undefined)
assert.equal(paiseFromInput('1,000'), 100000); assert.equal(paiseFromInput('49.5'), 4950); assert.equal(paiseFromInput('0'), null); assert.equal(paiseFromInput('1000.01'), null)
const l = lamportsFor(4900, 1250000); assert.ok(paiseFor(l, 1250000) >= 4900)
assert.throws(() => parseInvoice(invoiceUrl({ recipient, paise: 100, reference: recipient })))
console.log('invoice ok')
