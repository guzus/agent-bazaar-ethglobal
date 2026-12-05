// The "signal" seller agent's product: a short-term momentum/volatility read computed from live candles.
import { fetchCandles, type Candle } from "./market";

export type Signal = {
  asset: string;
  product: string;
  horizon: string;
  direction: "up" | "down" | "flat";
  confidence: number; // 0..1
  lastPrice: number;
  returnPct1h: number;
  returnPct15m: number;
  volatilityPct: number; // stdev of 5m returns over the window, in %
  computedAt: string;
  method: string;
};

function pct(a: number, b: number) {
  return ((b - a) / a) * 100;
}

export function computeSignal(asset: string, product: string, candles: Candle[]): Signal {
  if (candles.length < 13) throw new Error("not enough candles");
  const closes = candles.map((c) => c.close);
  const last = closes[closes.length - 1];
  const r1h = pct(closes[closes.length - 13], last);
  const r15m = pct(closes[closes.length - 4], last);
  const rets = closes.slice(1).map((c, i) => pct(closes[i], c));
  const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
  const vol = Math.sqrt(rets.reduce((s, x) => s + (x - mean) ** 2, 0) / rets.length);
  // Momentum score: blend of 1h and 15m returns, normalised by volatility.
  const score = (0.6 * r1h + 0.4 * r15m) / Math.max(vol * Math.sqrt(6), 1e-9);
  const direction = score > 0.35 ? "up" : score < -0.35 ? "down" : "flat";
  const confidence = Math.min(0.95, Math.max(0.05, Math.abs(score) / 2));
  return {
    asset,
    product,
    horizon: "1h",
    direction,
    confidence: Number(confidence.toFixed(2)),
    lastPrice: last,
    returnPct1h: Number(r1h.toFixed(3)),
    returnPct15m: Number(r15m.toFixed(3)),
    volatilityPct: Number(vol.toFixed(3)),
    computedAt: new Date().toISOString(),
    method: "vol-normalised momentum over 5m Coinbase candles (60/40 blend of 1h and 15m returns)",
  };
}

export async function liveSignal(asset: string, product: string): Promise<Signal> {
  return computeSignal(asset, product, await fetchCandles(product));
}
