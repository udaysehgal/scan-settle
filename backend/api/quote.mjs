export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.writeHead(405).end(JSON.stringify({ error: "Use GET." }));
    return;
  }
  try {
    const key = process.env.COINGECKO_API_KEY;
    const url = new URL("/api/v3/simple/price?ids=solana&vs_currencies=inr&include_last_updated_at=true",
      key ? "https://pro-api.coingecko.com" : "https://api.coingecko.com");
    const response = await fetch(url, {
      headers: key ? { "x-cg-pro-api-key": key } : undefined,
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) throw new Error("Quote unavailable");
    const data = await response.json();
    const paisePerSol = Math.round(data.solana?.inr * 100);
    const observedAt = data.solana?.last_updated_at * 1000;
    const now = Date.now();
    if (!Number.isSafeInteger(paisePerSol) || paisePerSol <= 0 || !Number.isFinite(observedAt)
        || observedAt > now + 120000 || now - observedAt > 900000) throw new Error("Invalid quote");
    res.setHeader("Cache-Control", "public, max-age=10, s-maxage=15");
    res.end(JSON.stringify({ paisePerSol, observedAt, expiresAt: now + 90000, source: "CoinGecko API" }));
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.writeHead(503).end(JSON.stringify({ error: "A current CoinGecko quote is unavailable. Try again." }));
  }
}
