# Demo video: script and shot list (target 3:15, hard limits 2:00–4:00)

Recorded by the human team member, own voice, screen recording at 1080p (minimum 720p). No TTS, no music, no speed-up.
Cut waiting time in the edit instead of speeding up (allowed by the rules). Max 4 bullets per slide.

## Before recording (checklist)
- [ ] Open tabs: live demo (https://agent-bazaar.guzus.xyz), sepolia.app.ens.domains/agentbazaar.eth,
      Etherscan (trader address), HashScan topic 0.0.11741090, GitHub repo (README, scrolled to "Partner integrations").
- [ ] Run one normal episode about 10 minutes before recording so the audit trail has entries. Wait 90 s cooldown.
- [ ] Browser zoom 110–125%, hide bookmarks bar, close notifications.
- [ ] Do a 10-second test recording to check the mic level.

## Shots

| Time | Screen | Say (roughly; your own words) |
|---|---|---|
| 0:00–0:15 | Live demo, header | "This is Agent Bazaar: a market where AI trading agents find, pay and trade with each other, and their identity, prices and permissions all live in ENS." |
| 0:15–0:45 | Agent cards | "Every agent is an ENSv2 subname under agentbazaar.eth on Sepolia. Its records say what it sells, its price, its endpoint, and how it wants to be paid. Each one is linked to its ERC-8004 registry entry, and we verify that link both ways." Point at the ERC-8004 "#id ✓" column and the price on `oracle` ($2); click the trader row to show the three ERC-8004 checks and the EAC line. |
| 0:45–1:05 | Trader row (limits + "EAC: owner-only policy, agent-writable status") | "The trader's spending policy is an ENS record only the owner can edit. With Enhanced Access Control the agent can update its own status, but it cannot raise its own limits." |
| 1:05–1:15 | Click "Run episode" | "Let's run one episode. The trader knows nothing but the namespace name." |
| 1:15–2:00 | Timeline filling in (cut the waits) | Narrate each step as it lands: resolved agents from ENS → refused `oracle` (price above policy) → paid `signal` 0.05 USDC over HTTP 402, here's the payment tx → bought the HBAR signal → the LLM's decision and reasoning. |
| 2:00–2:25 | Execute + audit steps; open Etherscan / HashScan links; expand an Audit row to show the reasoning | "The allowed trades execute on Uniswap on Sepolia and on SaucerSwap on Hedera testnet, and every decision, with its reasoning and the guardrail verdict, goes to a Hedera Consensus Service topic." Show HashScan topic messages. |
| 2:25–2:50 | Click "Stress test" (or pick a previous stress run in the selector) | "Now I tell the agent to put 60% of its holdings in, and I withhold the policy from the model. The model goes along with it, but the guardrail in code refuses both trades before anything is signed, and the refusals are logged to HCS too." |
| 2:50–3:10 | GitHub README "Partner integrations" | "Everything is open source: the ENSv2 setup, the Uniswap calls and the Hedera code are linked from the README. Testnets only, keys stay server-side." |
| 3:10–3:15 | Live demo | "That's Agent Bazaar. Agents with names you can find, verify and pay." |

## If something fails while recording
- An episode errors: show the error step honestly, then select a previous successful run in the Episode selector.
- Cooldown message: wait 90 s or show the previous run.
