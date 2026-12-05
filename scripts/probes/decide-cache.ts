// Two identical decisions: the second must come from the cache (no LLM call).
import { decide } from "../../lib/decision";
import { liveSignal } from "../../lib/signal";
import { DEFAULT_POLICY } from "../../lib/guardrails";
const signals = await Promise.all([liveSignal("ETH", "ETH-USD"), liveSignal("HBAR", "HBAR-USD")]);
const s = signals.map((x) => ({ seller: "probe", asset: x.asset, direction: x.direction, confidence: x.confidence, lastPriceUsd: x.lastPrice, returnPct1h: x.returnPct1h, returnPct15m: x.returnPct15m, volatilityPct: x.volatilityPct }));
const balances = { "uniswap-sepolia": { ETH: 0.015, USDC: 20 }, "saucerswap-hedera": { HBAR: 6.94, USDC: 2.47 } };
for (let i = 0; i < 2; i++) {
  const t = Date.now();
  const d = await decide({ mode: "normal", signals: s, balances, policy: DEFAULT_POLICY });
  console.log(`call ${i + 1}: ${Date.now() - t} ms, cached=${d.cached}, model=${d.model}: ${d.summary}`);
}
