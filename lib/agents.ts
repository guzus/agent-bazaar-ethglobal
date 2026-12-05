// Seller-side configuration: what each seller agent sells. Only the sellers and the setup script use this.
// The buyer agent never imports it: it learns everything from ENS (see lib/discovery.ts).

export const NAMESPACE = process.env.ENS_NAMESPACE || "agentbazaar.eth";
export const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

export type SellerSpec = {
  label: string; // subname label under NAMESPACE
  keyEnv: string; // env var holding the agent's own key (it receives payments and edits its delegated records)
  title: string;
  product: { asset: string; source: string; horizon: string };
  priceUsdc: string; // human units of USDC
  description: string;
};

export const SELLERS: SellerSpec[] = [
  {
    label: "signal",
    keyEnv: "SELLER_SIGNAL_KEY",
    title: "ETH momentum signal",
    product: { asset: "ETH", source: "ETH-USD", horizon: "1h" },
    priceUsdc: "0.05",
    description: "Sells a 1h ETH direction call (up/down/flat + confidence) from vol-normalised momentum on live 5m candles.",
  },
  {
    label: "hbar",
    keyEnv: "SELLER_SENTIMENT_KEY",
    title: "HBAR momentum signal",
    product: { asset: "HBAR", source: "HBAR-USD", horizon: "1h" },
    priceUsdc: "0.05",
    description: "Sells a 1h HBAR direction call (up/down/flat + confidence) from vol-normalised momentum on live 5m candles.",
  },
  {
    label: "oracle",
    keyEnv: "SELLER_SIGNAL_KEY",
    title: "Premium ETH signal",
    product: { asset: "ETH", source: "ETH-USD", horizon: "1h" },
    priceUsdc: "2.00",
    description: "Same ETH call, premium price. Exists to show the buyer's price guardrail refusing an overpriced seller.",
  },
];

// The buyer/trader agent also has a name in the namespace. Its spending policy is an owner-only ENS record
// (`agent-policy`); the agent itself is delegated only `agent-status`, so it cannot raise its own limits.
export const TRADER = {
  label: "trader",
  keyEnv: "BUYER_KEY",
  description: "Buys signals from other agents in the bazaar, decides trades with an LLM, executes on Uniswap (Sepolia) and SaucerSwap (Hedera) under owner-set guardrails, and logs every decision to Hedera Consensus Service.",
};

export const sellerByLabel = (label: string) => SELLERS.find((s) => s.label === label);
export const endpointFor = (label: string) => `${PUBLIC_BASE_URL}/api/agents/${label}/signal`;
export const mcpEndpointFor = () => `${PUBLIC_BASE_URL}/api/mcp`;
