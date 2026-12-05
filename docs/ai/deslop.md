# Website De-Slop Pass

AI attribution: this pass was drafted by a separate AI coding session running a Gemini model, at the human owner's direction (2026-12-05).

## Method

Rendered the live site (`https://agent-bazaar.guzus.xyz`) and local production build (`npm run build && npm start`) in headless Chromium at desktop (`1440x900`) and phone (`390x844`) widths after client-side fetches (`/api/agents`, `/api/audit`, `/api/run`) completed.

Visible word count formula (matching `docs/ai/ui-simplification.md`):
- Take `document.body.innerText` (closed `<details>` content is excluded)
- Split on whitespace and count tokens matching `/[A-Za-z0-9$]/`

States measured:
1. **Default loaded** — 4 live ENS agents (`signal`, `hbar`, `oracle`, `trader`), 13 live HCS audit entries on topic `0.0.11741090`, no episode selected.
2. **Empty** — no agents, no audit messages, no runs.
3. **Episode selected** — live agents + live HCS audit + an 11-step completed stress-test episode (modeled on `run-mxa5vti9` in `docs/EPISODES.md`), plus 429 cooldown alert check.

## Before vs After (2026-12-05)

Live and local `before` builds produced identical counts.

| State | Before | After | % of before | Reduction |
|---|---:|---:|---:|---:|
| **Default loaded (desktop, 1440×900)** | **665** | **103** | **15.5%** | -84.5% |
| Default loaded (phone, 390×844) | 665 | 97 | 14.6% | -85.4% |
| Empty (no data) | 132 | 23 | 17.4% | -82.6% |
| Episode selected (11-step stress run) | 790 | 216 | 27.3% | -72.7% |
| Episode + 429 cooldown alert | 797 | 221 | 27.7% | -72.3% |

*Note on the earlier baseline*: `docs/ai/ui-simplification.md` recorded **509 words** earlier on 2026-12-05 when the HCS topic had 10 entries (target `< 127`). Against that earlier baseline, the new default desktop count of **103 words** is **20.2%** (also well under `< 25%`). In the episode-selected state, 110 of the 216 words are verbatim backend step titles and tx link labels from `/api/runs/[id]`, left untouched to preserve API and episode behavior.

### Section breakdown (Default loaded, desktop)

| Section | Before | After |
|---|---:|---:|
| Header | 78 | 12 |
| Agents | 190 | 49 |
| Episode + Audit | 364 (Audit list: 349) | 39 (Audit list: 30) |
| Footer | 33 | 3 |
| **Total** | **665** | **103** |

## What was cut or collapsed

- **Header prose**: removed the 4-line marketing lede, protocol eyebrow, and duplicate rate-limit disclaimer; replaced with a one-line subtitle (`ENS trading agents · agentbazaar.eth`), two concise buttons (`Run episode`, `Stress test`), and `Testnets only`.
- **Agent card bloat**: replaced 4 tall cards repeating `price`, `addr`, `endpoint`, `pays in`, `ERC-8004`, `verified both ways`, raw JSON `status` dumps, trader summary prose, and 4 copies of the EAC sentence with one aligned table/list. Secondary ENS records (endpoint, ENSIP-31 pays-in, formatted last status with Etherscan payment tx link, and full EAC record names) expand on click (`<details>`). Fixed mid-word ENS name wrapping (`signal.agentbazaar.et / h`).
- **Audit trail wall of text**: replaced 13 fully expanded multi-sentence LLM reasoning blocks (and an empty `#1 ·` row for `topic-created`) with compact scannable `<details>` rows showing sequence, venue, status chip (`SWAP`, `HOLD`, `REFUSED`), pair/amount, direct swap `tx ↗`, and HashScan `↗`. Refused trades surface the exact guardrail refusal reason right on the row; clicking any row expands full LLM reasoning, purchased x402 signals with Etherscan payment tx links, quote, model, and timestamp. Latest 4 entries show by default; older entries stay one click away in `N older`.
- **Episode clutter**: hid the empty run `<select>` when there are no runs, grouped consecutive steps sharing a phase so phase labels do not repeat, and replaced repeated `details` toggle text with `{ }`.
- **Footer protocol list**: replaced the 33-word protocol summary with `Sepolia · Hedera · Source ↗` (full protocol details live in `README.md`).

## Kept intact

- All APIs, polling, ENS resolution, x402 payment logic, guardrails, Uniswap/SaucerSwap execution, and HCS audit reads unchanged.
- `Run episode` and `Stress test` buttons, disabled states, and 429 cooldown/rate-limit messages.
- Every agent's ENS link, role, x402 price, Etherscan address link, ERC-8004 verification state (`#id ✓`), trader policy limits, and EAC rule (`EAC: owner-only policy, agent-writable status`).
- Episode timeline steps, statuses, tx links (Etherscan / HashScan), expandable JSON details, and run selector.
- HCS topic link, per-entry HashScan links, swap tx links, refusal reasons, and expandable decision reasoning + signal purchases.
- `Testnets only` label and GitHub source link.

## Verification

- `npm run typecheck && npm run build` succeeded with zero errors.
- Checked `npm start` in headless Chromium at desktop (`1440x900`) and phone (`390x844`) across default, expanded `<details>`, empty, episode-selected, and 429 cooldown states: `0` console errors, no horizontal overflow (`scrollWidth <= innerWidth` at both widths).
