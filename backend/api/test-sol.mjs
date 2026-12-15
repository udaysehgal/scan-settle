// Sends judges and testers enough devnet SOL for one ₹49 checkout.
// The dispenser is a devnet-only wallet; this endpoint never touches mainnet.
// No dependencies: Node's ed25519 signing and a hand-built SystemProgram transfer.
import { createPrivateKey, sign } from "node:crypto";

const RPC = process.env.DEVNET_RPC_URL || "https://api.devnet.solana.com";
const GRANT = 20_000_000n; // 0.02 SOL
const ENOUGH = 12_000_000; // 0.012 SOL covers a ₹49 payment and fees
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function decode58(text) {
  let n = 0n;
  for (const c of text) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error("bad base58");
    n = n * 58n + BigInt(i);
  }
  const bytes = [];
  while (n > 0n) { bytes.unshift(Number(n % 256n)); n /= 256n; }
  for (const c of text) { if (c !== "1") break; bytes.unshift(0); }
  return Buffer.from(bytes);
}

function encode58(bytes) {
  let n = BigInt("0x" + (Buffer.from(bytes).toString("hex") || "0"));
  let out = "";
  while (n > 0n) { out = ALPHABET[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; out = "1" + out; }
  return out;
}

async function rpc(method, params) {
  const response = await fetch(RPC, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8000),
  });
  const body = await response.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

function transferTransaction(secret, to, lamports, blockhash) {
  const from = secret.subarray(32, 64);
  const data = Buffer.alloc(12);
  data.writeUInt32LE(2, 0); // SystemProgram::Transfer
  data.writeBigUInt64LE(lamports, 4);
  const message = Buffer.concat([
    Buffer.from([1, 0, 1]), // one signer, system program read-only
    Buffer.from([3]), from, to, Buffer.alloc(32),
    decode58(blockhash),
    Buffer.from([1, 2, 2, 0, 1, data.length]), data,
  ]);
  const key = createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), secret.subarray(0, 32)]),
    format: "der", type: "pkcs8",
  });
  const signature = sign(null, message, key);
  return { signature: encode58(signature), wire: Buffer.concat([Buffer.from([1]), signature, message]).toString("base64") };
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  const send = (status, body) => res.writeHead(status).end(JSON.stringify(body));
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(405, { error: "Use POST with a devnet wallet address." });
  }
  let address, to;
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    address = String(body?.address ?? "").trim();
    to = decode58(address);
    if (to.length !== 32) throw new Error();
  } catch {
    return send(400, { error: "That is not a Solana wallet address." });
  }
  try {
    const { value: balance } = await rpc("getBalance", [address, { commitment: "confirmed" }]);
    if (balance >= ENOUGH) return send(200, { status: "already-funded", balance: balance / 1e9 });
    const secret = Buffer.from(JSON.parse(process.env.DISPENSER_SECRET_KEY));
    const { value: { blockhash } } = await rpc("getLatestBlockhash", [{ commitment: "confirmed" }]);
    const tx = transferTransaction(secret, to, GRANT, blockhash);
    await rpc("sendTransaction", [tx.wire, { encoding: "base64", preflightCommitment: "confirmed" }]);
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const { value: [status] } = await rpc("getSignatureStatuses", [[tx.signature]]);
      if (status?.err) throw new Error("transfer failed");
      if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
        return send(200, { status: "funded", sol: Number(GRANT) / 1e9, signature: tx.signature });
      }
    }
    return send(202, { status: "sent", sol: Number(GRANT) / 1e9, signature: tx.signature });
  } catch {
    return send(503, { error: "Devnet is busy. Wait a few seconds and try again." });
  }
}
