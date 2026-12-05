# How AI tools were used

ETHGlobal rules ask for clear attribution of AI assistance. This is ours.

## Tools
- **Claude Code** (Anthropic, model Claude Opus) as the coding assistant, driven by the human team member.
- **The product itself uses an LLM at runtime**: the trader agent's trade decision (`lib/llm.ts`, prompt in
  `lib/prompts.ts`) goes to an OpenAI-compatible chat endpoint. That is a feature of the project, not development help.

## What the human did (see `HUMAN_DECISIONS.md`)
- The idea, scope and the one demo episode; the choice of partner prizes; the constraints (testnets only, throwaway
  keys, no hard-coded results, cut rather than fake an integration); the timeline and checkpoints.
- Funding the testnet wallets from faucets, deployment, the demo video (own voice) and the submission.

## What the AI assistant did
- **Research probes** (read-only, against live testnets): whether ENSv2 and Enhanced Access Control are live on
  Sepolia, which Uniswap pools have liquidity, SaucerSwap testnet pairs and HCS. Results: `docs/PROBES.md`; scripts:
  `scripts/probes/`.
- **Code**: wrote all files under `lib/`, `app/`, `scripts/`, plus `Dockerfile`, following the brief. Specifically:
  - `lib/ens.ts`, `lib/discovery.ts`, `scripts/setup-ens.ts` (ENSv2 namespace, agent subtree, records, EAC, ERC-8004)
  - `lib/x402.ts`, `lib/seller.ts`, `app/api/agents/[label]/signal/route.ts` (x402 payments)
  - `lib/uniswap.ts` (Uniswap v3 quote/swap), `lib/hedera.ts` (SaucerSwap, HCS), `scripts/setup-hedera.ts`
  - `lib/episode.ts`, `lib/guardrails.ts`, `lib/prompts.ts`, `lib/llm.ts`, `lib/runs.ts`, `app/api/*`, `app/page.tsx`
  - `lib/signal.ts`, `lib/market.ts` (the seller's momentum signal)
  - `lib/safeurl.ts` (SSRF guard, added after an automated security review flagged the endpoint fetch)
- **Docs**: drafted `README.md`, `FEEDBACK.md`, `docs/*`, `SUBMISSION.md`, and the video script; the human reviews
  and edits them.

## Planning artifacts (committed)
- `docs/ai/00-brief.md`: the human's brief to the assistant, verbatim (private hosting details redacted).
- `docs/PLAN.md`: timeline and fallback plan. `docs/PROBES.md`: probe results and go/cut decisions.
- Commit history: small commits through the event, each co-authored by the assistant.
