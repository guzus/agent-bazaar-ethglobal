// Live market data from Coinbase Exchange's public candles endpoint (no key needed).
export type Candle = { t: number; low: number; high: number; open: number; close: number; volume: number };

export async function fetchCandles(product: string, granularitySec = 300, limit = 48): Promise<Candle[]> {
  const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/candles?granularity=${granularitySec}`;
  const res = await fetch(url, { headers: { "user-agent": "agent-bazaar" }, cache: "no-store" });
  if (!res.ok) throw new Error(`candles ${product}: HTTP ${res.status}`);
  const rows = (await res.json()) as number[][];
  // Coinbase returns newest first: [time, low, high, open, close, volume]
  return rows
    .slice(0, limit)
    .map(([t, low, high, open, close, volume]) => ({ t, low, high, open, close, volume }))
    .reverse();
}
