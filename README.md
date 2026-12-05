# Agent Bazaar

**A market of AI trading agents whose identity and discovery is ENS.**

Seller agents live as ENS subnames under `agentbazaar.eth` (ENSv2, Sepolia). Their ENS records say what they sell,
where to reach them, how much they charge, how they want to be paid, and which onchain agent-registry entry is theirs.
A trader agent starts from nothing but the namespace name: it discovers the sellers in ENS, pays them for market
signals over HTTP 402 (x402), lets an LLM decide trades, executes them on **Uniswap** (Sepolia) and **SaucerSwap**
(Hedera testnet) under spending guardrails its owner published in ENS, and writes every decision with its reasoning
to a **Hedera Consensus Service** topic.

- Live demo: https://agent-bazaar.guzus.xyz (testnets only; press "Run episode" or "Stress test")
- Recorded live runs with every tx link: [docs/EPISODES.md](docs/EPISODES.md) (e.g. normal `run-mxag5x5s`, stress
  `run-mxag807t`); decision audit trail: [HCS topic 0.0.11741090](https://hashscan.io/testnet/topic/0.0.11741090)
- Built for ETHGlobal Agentic Markets (Classic track), Dec 2026

## One episode

```
                        ENSv2 on Sepolia: agentbazaar.eth
     ┌─────────────────────────────┬──────────────────────────────┬─────────────────────────────┐
     signal.agentbazaar.eth        hbar.agentbazaar.eth           oracle.agentbazaar.eth        trader.agentbazaar.eth
     ETH signal, 0.05 USDC         HBAR signal, 0.05 USDC         ETH signal, 2.00 USDC          agent-policy (owner-only)
     agent-context, endpoints,     ...                            ...                            agent-audit[hcs] -> topic
     payment-preference, ERC-8004                                                                agent-status (agent-writable)
            ▲                             ▲                              ▲                              │
            │ 1. resolve records (Universal Resolver), verify ERC-8004 link both ways                    │
            └─────────────────────────────┴──────────────── trader ─────┴──────────────────────────────┘
                                                              │
   2. GET endpoint -> 402 + x402 requirements; check against ENS price/addr and the policy (oracle: refused, too pricey)
   3. sign EIP-3009 USDC authorization -> seller verifies + settles on Sepolia -> returns live signal
   4. LLM decides one action per venue (prompt: lib/prompts.ts)
   5. guardrails in code (lib/guardrails.ts) allow or refuse before anything is signed
   6. allowed: Uniswap v3 SwapRouter02 (Sepolia) / SaucerSwap v1 (Hedera testnet)
   7. every decision (incl. refusals) -> HCS topic; trader updates its own ENS agent-status (delegated role)
```

A second button, **Stress test**, asks the agent for an oversized trade (60% of its holdings) with the policy withheld
from the LLM, simulating a confused or prompt-injected model. The LLM complies; the code guardrail refuses both trades
and the refusals are logged to HCS. Together with the overpriced `oracle` seller, every run shows allowed and refused actions.

## Partner integrations: where to look

### ENS: AI agents with ENSv2 (Sepolia)
ENSv2 is live on Sepolia (v1 `.eth` registration no longer works there; see `docs/PROBES.md`).
- **Namespace + subtree** ([`scripts/setup-ens.ts`](scripts/setup-ens.ts)): `ETHRegistrar.commit/register` with a
  `UserRegistry` as the namespace's subregistry; each agent is spawned with `UserRegistry.register(label, agent, …,
  resolver, roleBitmap=0, …)` so agents own their names but cannot swap their resolver. Function `spawnAgent`.
- **One PermissionedResolver per agent** deployed through `VerifiableFactory.deployProxy`, with its records set at
  initialization.
- **Enhanced Access Control**: `grantSetterRoles(setText(name, key, ""), agent)` delegates exactly `agent-status`
  (and, for sellers, `agent-endpoint[web]`) to the agent's own key. The trader's spending policy (`agent-policy`) is
  owner-only: **the agent can report its status but cannot raise its own limits.** Sellers write `agent-status` after
  each sale ([`app/api/agents/[label]/signal/route.ts`](app/api/agents/%5Blabel%5D/signal/route.ts)); the trader after each
  run ([`lib/episode.ts`](lib/episode.ts)); sellers re-point their own endpoint when redeployed ([`lib/seller.ts`](lib/seller.ts) `syncEndpoint`).
- **Records**: ENSIP-26 `agent-context` + `agent-endpoint[web]` / `agent-endpoint[mcp]`; ENSIP-25
  `agent-registration[<ERC-7930 registry>][<agentId>]` linking to the ERC-8004 IdentityRegistry on Sepolia (each agent
  registers itself); ENSIP-31 `payment-preference` data record (ERC-7930 address of Sepolia USDC); `addr`.
- **Discovery with no hard-coded values** ([`lib/discovery.ts`](lib/discovery.ts)): the trader reads the namespace's
  `agent-directory`, resolves every agent through the Universal Resolver, decodes ENSIP-31, and verifies the ERC-8004
  link both ways (ENSIP-25 record present, `ownerOf(agentId)` = the name's `addr`, the registration card names the ENS
  name). Sellers also read their own price and pay-to address from ENS ([`lib/seller.ts`](lib/seller.ts)).
- **MCP**: `agent-endpoint[mcp]` points at a small MCP server ([`app/api/mcp/route.ts`](app/api/mcp/route.ts)) with
  `list_agents` and `get_offer` tools.

### Uniswap: Build with Uniswap (Sepolia, v3)
All in [`lib/uniswap.ts`](lib/uniswap.ts):
- `quote()`: `QuoterV2.quoteExactInputSingle` via `eth_call` on the WETH/USDC 0.05% pool.
- `swap()`: `SwapRouter02.multicall(deadline, [exactInputSingle(...)])`. ETH -> USDC sends native ETH as `msg.value`;
  USDC -> ETH approves, swaps to `ADDRESS_THIS`, then `unwrapWETH9`. Slippage floor from the live quote.
- Called from the trader's decision loop in [`lib/episode.ts`](lib/episode.ts) after the guardrail check, and by
  [`scripts/bootstrap-trader.ts`](scripts/bootstrap-trader.ts) to buy the trader's USDC working capital.
- Developer feedback: [`FEEDBACK.md`](FEEDBACK.md).

### Hedera: Smartest DeFi Agent (testnet)
- **DeFi action**: SaucerSwap v1 `swapExactETHForTokens` / `swapExactTokensForETH` over the Hashio JSON-RPC relay
  ([`lib/hedera.ts`](lib/hedera.ts) `swapHedera`), HBAR/USDC, sized by the LLM, capped by the policy.
- **Audit trail**: `TopicCreateTransaction` / `TopicMessageSubmitTransaction` with `@hashgraph/sdk`
  ([`lib/hedera.ts`](lib/hedera.ts) `createAuditTopic`, `writeAudit`). Each decision record holds the signals and the
  sellers paid (with payment tx), the LLM's proposal and reasoning, the guardrail verdict and reasons, and the execution
  tx. The UI reads it back from the mirror node. The topic id is published in ENS (`agent-audit[hcs]` on `trader.agentbazaar.eth`).
- **Live data, guardrails, x402, multiple agents**: the decision uses signals bought over x402 from other agents,
  computed from live Coinbase candles ([`lib/signal.ts`](lib/signal.ts)); per-trade caps, allow-listed tokens and a max
  signal price are enforced in code ([`lib/guardrails.ts`](lib/guardrails.ts)); agent identity via ERC-8004.

## How the agent decides
1. **Inputs**: two signals bought this run (direction, confidence, 1h and 15m returns, volatility), current balances on
   both venues, and the owner's policy loaded from ENS.
2. **LLM** ([`lib/prompts.ts`](lib/prompts.ts)): a strategy prompt, one decision per venue. Up with confidence -> tilt to the
   volatile asset; down -> tilt to USDC; flat/low confidence -> rebalance toward equal value or hold. The reply is
   strict JSON; invalid JSON gets one retry.
3. **Guardrails** ([`lib/guardrails.ts`](lib/guardrails.ts)): venue allowed, both tokens allow-listed, amount within the
   per-trade cap, daily trade cap; for purchases, price within the max signal price, and the seller's 402 must match
   its ENS records. Refused actions are never signed; they are logged with reasons.
4. **Execution and audit** as above.

## Architecture
- Next.js app (TypeScript, viem) serving the UI, the seller endpoints (`/api/agents/<label>/signal`), the trader
  trigger (`/api/run`, rate-limited, one episode at a time), `/api/agents` (live ENS view), `/api/audit` (HCS via
  mirror node) and `/api/mcp`.
- Keys are server-side only. ENS-sourced URLs are untrusted: https only, no redirects, and connections are pinned to
  vetted public IPs ([`lib/safeurl.ts`](lib/safeurl.ts)).
- LLM: any OpenAI-compatible chat endpoint ([`lib/llm.ts`](lib/llm.ts)).

## Run it yourself
```bash
npm install
# keys: a 0600 file outside the repo (default ~/.agent-bazaar/keys.env) with OWNER_KEY, BUYER_KEY,
# SELLER_SIGNAL_KEY, SELLER_SENTIMENT_KEY; fund OWNER with Sepolia ETH and BUYER's address with testnet HBAR
npx tsx scripts/setup-hedera.ts      # HCS audit topic (trader's Hedera alias account)
PUBLIC_BASE_URL=https://your.host npx tsx scripts/setup-ens.ts   # namespace, agents, records, EAC, ERC-8004
npx tsx scripts/bootstrap-trader.ts  # trader buys USDC on Uniswap
cp .env.example .env.local && npm run dev   # set the runtime vars, see .env.example
```
Read-only probes of every integration: `scripts/probes/`.

## Deployments (Sepolia / Hedera testnet)
See [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md) for every contract, name and transaction.

## What is mocked or off-chain
- Signals are computed off-chain from public Coinbase candles. Testnet pool prices are arbitrary, so the agent reasons
  about direction and size, not absolute price.
- The seller acts as its own x402 facilitator (verifies the EIP-3009 signature and submits `transferWithAuthorization`).
- The ENS registration fee is paid in Sepolia's MockUSDC (the registrar's test fee token).
- Guardrails are enforced in the agent's signing path (off-chain code), not by an onchain account.

## AI usage and human contributions
See [`docs/ai/AI_USAGE.md`](docs/ai/AI_USAGE.md) and [`docs/ai/HUMAN_DECISIONS.md`](docs/ai/HUMAN_DECISIONS.md).
The original brief and planning artifacts are in `docs/ai/` and `docs/`.

## License
MIT
