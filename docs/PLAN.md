# Plan (all times KST)

Submission closes Sun Dec 6 12:00 EST = Mon Dec 7 02:00 KST.

| When | Milestone |
|---|---|
| 12/5 14:20 | Start: repo, keys (outside repo), critical-path probes |
| 12/5 17:00 | Probes done; go/cut per piece (ENS, Uniswap, Hedera, faucets) |
| 12/5 night | Seller agents + ENS records; buyer discovery + x402 pay; Uniswap swap with guardrails |
| 12/6 morning | Hedera action + HCS audit; web UI; deploy |
| 12/6 15:00 | One demo episode works end to end on testnets, live |
| 12/6 18:00 | Feature freeze: fixes, README, FEEDBACK.md, docs, recording prep |
| 12/6 19:00 | Human records the 2-4 min video (own voice) |
| 12/7 00:30 | Human submits (answers ready in SUBMISSION.md) |

## Critical-path probes
- (a) ENS: register a Sepolia .eth name, create subnames, set text records, resolve. ENSv2 / Enhanced Access Control live on Sepolia?
- (b) Uniswap: a pool with real liquidity on Sepolia or Unichain Sepolia for a pair we can get; one real swap.
- (c) Hedera: a swappable pair on a testnet DEX (SaucerSwap); one HCS topic message.
- (d) Faucets: which need a human.

## Narrow fallback (if a sponsor piece fails)
- ENSv2/EAC not live: use ENS v1 on Sepolia (NameWrapper subnames + PublicResolver text records); say so in README.
- Uniswap pool dry: create our own v3/v4 pool of two test tokens with our own liquidity (still a real Uniswap swap).
- SaucerSwap dry: another real Hedera DeFi action; else cut the Hedera DeFi prize and keep only HCS audit.
