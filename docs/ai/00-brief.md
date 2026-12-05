# Project brief (human-written, verbatim except redactions)

Written by the team member (operator) on 2026-12-05 and given to the AI coding assistant
(Claude Code, model Claude Opus) as the starting prompt. Private hosting details are redacted
as `[redacted: private hosting]`; everything else is as written.

---

Build and prepare our ETHGlobal Agentic Markets submission (async online hackathon). The operator is
accepted and staked. CLASSIC "from scratch" track: every line of project code is written from now on,
in this repo, with steady incremental commits (big single commits or missing history can disqualify).
Event rules and every partner prize, scraped today: ./event/info_details.md and ./event/prizes.md:
read both first; they are the source of truth.

HARD DEADLINE: submission closes Sun Dec 6 12:00 EST = Mon 12/7 02:00 KST. Plan backwards, in KST:
- by 12/5 17:00: critical-path probes done (below), go/cut decisions made and reported;
- 12/6 15:00: the one demo episode works end to end on testnets, deployed live;
- 12/6 18:00: FEATURE FREEZE; then only fixes, README, docs, recording prep;
- 12/6 19:00: the operator records the video (2-4 min, the operator's OWN voice, computer screen
  recording; no TTS, no speed-up, >=720p). You prepare the script, the shot list and a stable demo they can drive;
- 12/7 00:30: the operator submits. Have every form answer ready in ./SUBMISSION.md.

THE PROJECT (working name "Agent Bazaar"): a market of AI trading agents whose identity and discovery
is ENS. One demo episode:
1. Seller agents (e.g. a "signal" agent that sells a short-term market signal) are ENS subnames under
   one namespace on Sepolia. Their names resolve, and they publish ENSIP-26 agent text records (what
   they do, endpoint over MCP or HTTP, price), ENSIP-25 registry link if feasible, ENSIP-31 payment
   preferences. Agents are spawned and managed as a subtree of the namespace (bonus: ENSv2 Enhanced
   Access Control delegating record edits to the agent).
2. A buyer/trader agent discovers a seller by ENS (no hard-coded values), pays it for the signal
   (x402-style HTTP 402 flow, test tokens), then an LLM decides and executes a swap on Uniswap (Sepolia
   or Unichain Sepolia; Uniswap API or v3/v4 contracts) under spending guardrails (limits, allowed
   tokens; show one allowed and one refused action).
3. The same decision loop acts on Hedera testnet (a DeFi action, e.g. a swap on SaucerSwap testnet)
   and writes every decision with its reasoning to a Hedera Consensus Service topic as an audit trail
   (HashScan links).
4. A small live web UI shows the agents by ENS name, the purchases, decisions, tx links (Etherscan,
   HashScan), and lets a judge trigger a run. It must work without a video (ENS requires a working live demo).

Partner prizes to target (max 3): ENS "Best Integration of AI Agents with ENSv2"; Uniswap "Build with
Uniswap" ($3,000 Classic: public repo, FEEDBACK.md, Uniswap feedback form, README pointing to the
exact contract calls/lines); Hedera "Smartest DeFi Agent" (DeFi action on Hedera testnet, README on
setup/architecture/how decisions are made, HCS audit trail). Do NOT target continuity-only tracks.

FIRST, within ~2 h, probe the critical path with the real networks and report go/cut per piece:
(a) can we register and resolve subnames with text records on Sepolia today, and is ENSv2 (and
Enhanced Access Control) actually live on Sepolia or only v1; (b) a working Uniswap swap on
Sepolia/Unichain Sepolia with real pool liquidity for a token pair we can get; (c) SaucerSwap (or
another Hedera DEX) on testnet with a swappable pair, plus an HCS topic write; (d) faucets: which need
a human (captcha, social login). If one piece fails, cut it and say so; never fake an integration or
hard-code results. Prefer TypeScript/viem/Next.js or whatever the sponsor SDKs make easiest.

Constraints:
- Testnets only. Generate fresh throwaway keys stored outside the repo (0600), never committed, never
  printed. Real money: none. LLM: a cheap fast model through our LLM gateway.
- The repo goes public on GitHub when it is ready to show; until then private.
- Deploy the live demo publicly [redacted: private hosting]. Keep demo keys server-side and rate-limit the trigger.
- AI-use rules: document in README exactly where and how AI tools were used (which files/parts), and
  commit the specs, prompts and planning artifacts (./docs/ai/). The operator's own decisions (idea,
  scope, track choice, demo script) are human contributions: record them there.
- Items only the operator can do (faucet captchas, the video, the submission form, the Uniswap and any
  feedback forms, the dashboard): ask early, with exact steps and links, and keep building meanwhile.
- Report at each checkpoint above: what works live (with tx links), what is cut, and the next risk.
