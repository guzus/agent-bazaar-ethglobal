// Spending guardrails. Every action the agent wants to take passes through check() before any key signs.
// A refused action is never sent on-chain; it is recorded (and written to the HCS audit trail) with the reason.

export type Policy = {
  // Per venue: tokens the agent may trade and the most it may spend per trade (in the input token's units).
  venues: Record<string, { allowedTokens: string[]; maxPerTrade: Record<string, number> }>;
  maxSignalPriceUsd: number; // most the agent pays a seller for one signal
  maxDailyTrades: number;
};

export type ProposedAction =
  | { kind: "buy-signal"; seller: string; priceUsd: number }
  | { kind: "swap"; venue: string; tokenIn: string; tokenOut: string; amountIn: number };

export type Verdict = { allowed: boolean; reasons: string[] };

export const DEFAULT_POLICY: Policy = {
  venues: {
    "uniswap-sepolia": {
      allowedTokens: ["ETH", "WETH", "USDC"],
      maxPerTrade: { ETH: 0.002, WETH: 0.002, USDC: 5 },
    },
    "saucerswap-hedera": {
      allowedTokens: ["HBAR", "USDC"],
      maxPerTrade: { HBAR: 2, USDC: 5 },
    },
  },
  maxSignalPriceUsd: 0.25,
  maxDailyTrades: 50,
};

export function check(action: ProposedAction, policy: Policy, tradesToday: number): Verdict {
  const reasons: string[] = [];
  if (action.kind === "buy-signal") {
    if (!(action.priceUsd >= 0)) reasons.push("seller price is missing or invalid");
    else if (action.priceUsd > policy.maxSignalPriceUsd)
      reasons.push(`price $${action.priceUsd} exceeds max signal price $${policy.maxSignalPriceUsd}`);
    return { allowed: reasons.length === 0, reasons };
  }
  const v = policy.venues[action.venue];
  if (!v) return { allowed: false, reasons: [`venue ${action.venue} is not allowed`] };
  for (const t of [action.tokenIn, action.tokenOut])
    if (!v.allowedTokens.includes(t)) reasons.push(`token ${t} is not on the allow-list for ${action.venue}`);
  const cap = v.maxPerTrade[action.tokenIn];
  if (cap === undefined) reasons.push(`no spending limit set for ${action.tokenIn}`);
  else if (!(action.amountIn > 0)) reasons.push("amount must be positive");
  else if (action.amountIn > cap) reasons.push(`amount ${action.amountIn} ${action.tokenIn} exceeds per-trade limit ${cap}`);
  if (tradesToday >= policy.maxDailyTrades) reasons.push(`daily trade limit ${policy.maxDailyTrades} reached`);
  return { allowed: reasons.length === 0, reasons };
}
