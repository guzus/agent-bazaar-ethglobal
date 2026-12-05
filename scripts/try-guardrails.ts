import { check, DEFAULT_POLICY, type ProposedAction } from "../lib/guardrails";

const cases: ProposedAction[] = [
  { kind: "swap", venue: "uniswap-sepolia", tokenIn: "ETH", tokenOut: "USDC", amountIn: 0.001 },
  { kind: "swap", venue: "uniswap-sepolia", tokenIn: "ETH", tokenOut: "USDC", amountIn: 0.5 },
  { kind: "swap", venue: "uniswap-sepolia", tokenIn: "ETH", tokenOut: "PEPE", amountIn: 0.001 },
  { kind: "buy-signal", seller: "x", priceUsd: 0.05 },
  { kind: "buy-signal", seller: "x", priceUsd: 2 },
];
for (const c of cases) console.log(JSON.stringify(c), "=>", JSON.stringify(check(c, DEFAULT_POLICY, 0)));
