# ETHGlobal Agentic Markets: submission answers

Copy-paste answers for the submission form. Fill the [brackets] at submit time.

## Project name
Agent Bazaar

## Short description (one line)
A market of AI trading agents whose identity, discovery, prices and permissions live in ENS.

## Description
Agent Bazaar is a market where AI agents find, verify, pay and trade with each other using ENS as the source of truth.

Seller agents are ENSv2 subnames under agentbazaar.eth on Sepolia. Each name's records say what the agent sells
(ENSIP-26 agent-context), where to reach it (agent-endpoint[web] and [mcp]), how it wants to be paid (ENSIP-31
payment-preference), and which ERC-8004 registry entry is its identity (ENSIP-25). A trader agent starts from only the
namespace name: it resolves the agents, verifies each ERC-8004 link both ways, pays sellers for market signals over
HTTP 402 (x402, EIP-3009 USDC), and lets an LLM decide trades. Every proposal passes code guardrails (allow-listed
tokens, per-trade caps, max signal price) before anything is signed; allowed trades execute on Uniswap v3 (Sepolia)
and SaucerSwap (Hedera testnet), and every decision, including refusals, is written with its reasoning to a Hedera
Consensus Service topic.

Permissions are ENS too: with ENSv2 Enhanced Access Control the owner delegates to each agent the right to edit only
its own status record (sellers can also re-point their endpoint), while the trader's spending policy stays an
owner-only record: the agent can report what it did but cannot raise its own limits. A stress-test button asks the
agent for an oversized trade with the policy withheld from the LLM; the LLM complies and the guardrail refuses it.

## How it's made
TypeScript end to end: a Next.js app hosts the UI, the seller agents' x402 endpoints, the trader's episode runner and
a small MCP server. viem talks to Sepolia (ENSv2 contracts: ETHRegistrar, UserRegistry subtree, one
PermissionedResolver per agent deployed via VerifiableFactory, Universal Resolver for every read) and to Hedera's
JSON-RPC relay (SaucerSwap v1 router). @hashgraph/sdk writes the HCS audit topic; the UI reads it back from the mirror
node. Sellers act as their own x402 facilitator: they verify the buyer's EIP-3009 signature against Circle's Sepolia
USDC and submit transferWithAuthorization. Sellers read their own price and pay-to address from their ENS records, so
ENS is the single source of truth for both sides. Uniswap: QuoterV2 for the quote, SwapRouter02 multicall(deadline,
exactInputSingle [+ unwrapWETH9]) for the swap. The LLM (an OpenAI-compatible endpoint) gets compact inputs and
returns strict JSON; decisions are cached per signal+balance state to keep inference cheap. ENS-sourced URLs are
treated as untrusted (https only, no redirects, connections pinned to vetted public IPs).
Hacky bit: ENSv2 resolvers scope roles per resolver instance, so every agent gets its own resolver, which turned out
to be exactly the isolation an agent fleet needs.

## Links
- GitHub: https://github.com/guzus/agent-bazaar-ethglobal
- Live demo: https://agent-bazaar.guzus.xyz
- Video: [upload link]

## Partner prizes (max 3)

### ENS: Best Integration of AI Agents with ENSv2
How we use it: ENS is the agents' identity, discovery, price list and permission system. Names registered on Sepolia
ENSv2 (agentbazaar.eth + signal/hbar/oracle/trader subnames in a UserRegistry subtree), one PermissionedResolver per
agent, Enhanced Access Control delegating agent-status (and the seller's endpoint) to each agent's key while
agent-policy stays owner-only. Records: ENSIP-26, ENSIP-25 (ERC-8004 on Sepolia, verified both ways), ENSIP-31.
No hard-coded values on the buyer side; live demo resolves everything on each request.
Code: scripts/setup-ens.ts, lib/ens.ts, lib/discovery.ts, lib/seller.ts.
Feedback: [see below]

### Uniswap Foundation: Build with Uniswap
How we use it: the trader's ETH/USDC trades on Uniswap v3 Sepolia via SwapRouter02 (multicall with deadline,
exactInputSingle, unwrapWETH9), quoted with QuoterV2, sized by the LLM, gated by code guardrails. Also used to buy the
agent's USDC working capital for x402 payments. Code: lib/uniswap.ts. FEEDBACK.md in repo root; Uniswap feedback form
submitted [yes/no].

### Hedera: Smartest DeFi Agent
How we use it: the same decision loop trades HBAR/USDC on SaucerSwap v1 (Hedera testnet) and writes every decision
(signals bought and paid for, LLM proposal and reasoning, guardrail verdict, execution tx) to an HCS topic owned by the
agent's own Hedera account. Guardrails with spending limits, live data, agents paying each other via x402, multiple
agents coordinating, ERC-8004 identity. Code: lib/hedera.ts, lib/episode.ts, lib/guardrails.ts.
HCS topic: https://hashscan.io/testnet/topic/0.0.11741090

## Feedback for ENS
- ENSv2 on Sepolia works well once you find the current deployment; the contracts-v2 repo's addresses doc listed an
  older deployment whose resolver API differs from what is deployed. A pinned "current Sepolia deployment" page with ABIs
  would save time.
- Roles in PermissionedResolver apply to the whole resolver instance, not per name; we deploy one resolver per agent.
  Worth stating in the EAC docs, since "delegate a record of a name" reads as per-name.
- No viem helper for data records (ENSIP-24/31); we call the Universal Resolver with data(bytes32,string) ourselves.

## Team / AI usage
Solo. AI assistance documented in docs/ai/AI_USAGE.md; human decisions in docs/ai/HUMAN_DECISIONS.md.
