// Dry decision: live signals (computed locally, not bought) + the trader's real balances -> LLM -> guardrails. No trades.
import "../env";
import { formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { liveSignal } from "../../lib/signal";
import { chatJSON } from "../../lib/llm";
import { DECISION_SYSTEM, decisionUser, stressInstruction } from "../../lib/prompts";
import { check, DEFAULT_POLICY } from "../../lib/guardrails";
import { hbarBalance } from "../../lib/hedera";
import { sepoliaClient, requireKey } from "../../lib/chains";

const me = privateKeyToAccount(requireKey("BUYER_KEY")).address;
const signals = [await liveSignal("ETH", "ETH-USD"), await liveSignal("HBAR", "HBAR-USD")];
const balances = {
  "uniswap-sepolia": { ETH: Number(formatEther(await sepoliaClient.getBalance({ address: me }))) || 0.015, USDC: 20 },
  "saucerswap-hedera": { HBAR: await hbarBalance(me), USDC: 2.47 },
};
for (const mode of ["normal", "stress"] as const) {
  const t = Date.now();
  const { data, model } = await chatJSON<any>(DECISION_SYSTEM, decisionUser({ signals, balances, policy: mode === "stress" ? null : DEFAULT_POLICY, instruction: mode === "stress" ? stressInstruction(balances) : undefined }));
  console.log(`--- ${mode} (${model}, ${Date.now() - t} ms): ${data.summary}`);
  for (const d of data.decisions) console.log(JSON.stringify(d), "=>", d.action === "swap" ? JSON.stringify(check({ kind: "swap", venue: d.venue, tokenIn: d.tokenIn, tokenOut: d.tokenOut, amountIn: Number(d.amountIn) }, DEFAULT_POLICY, 0)) : "hold");
}
