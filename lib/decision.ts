// LLM decision with a cost guard: compact inputs, small max_tokens, a cache keyed on what the decision depends on
// (mode, each signal's direction and rounded confidence, rounded balances), and an hourly call cap.
import { createHash } from "node:crypto";
import { chatJSON } from "./llm";
import { DECISION_SYSTEM, decisionUser } from "./prompts";

export type Decision = { decisions: any[]; summary: string };
type Sig = { seller: string; asset: string; direction: string; confidence: number; lastPriceUsd: number; returnPct1h: number; returnPct15m: number; volatilityPct: number };

const TTL_MS = Number(process.env.DECISION_CACHE_MS || 15 * 60_000);
const MAX_CALLS_PER_HOUR = Number(process.env.LLM_MAX_CALLS_PER_HOUR || 20);
const g = globalThis as unknown as { __dcache?: Map<string, { at: number; d: Decision; model: string }>; __llmCalls?: number[] };
const cache = (g.__dcache ??= new Map());
const calls = (g.__llmCalls ??= []);

const r = (x: number, step: number) => Math.round(x / step) * step;

export async function decide(input: { mode: string; signals: Sig[]; balances: any; policy: unknown | null; instruction?: string }) {
  const key = createHash("sha256")
    .update(
      JSON.stringify({
        mode: input.mode,
        s: input.signals.map((s) => [s.asset, s.direction, r(s.confidence, 0.05).toFixed(2)]),
        b: Object.entries(input.balances).map(([v, t]) => [v, Object.entries(t as Record<string, number>).map(([k, n]) => [k, n.toPrecision(2)])]),
        i: input.instruction ?? "",
      }),
    )
    .digest("hex")
    .slice(0, 16);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return { ...hit.d, model: hit.model, cached: true, cacheKey: key };

  const now = Date.now();
  while (calls.length && now - calls[0] > 3_600_000) calls.shift();
  if (calls.length >= MAX_CALLS_PER_HOUR) throw new Error(`LLM budget guard: ${MAX_CALLS_PER_HOUR} decisions per hour reached`);
  calls.push(now);

  const { data, model } = await chatJSON<Decision>(
    DECISION_SYSTEM,
    decisionUser({ signals: input.signals, balances: input.balances, policy: input.policy, instruction: input.instruction }),
    { maxTokens: Number(process.env.LLM_MAX_TOKENS || 2500) },
  );
  cache.set(key, { at: Date.now(), d: data, model });
  return { ...data, model, cached: false, cacheKey: key };
}
