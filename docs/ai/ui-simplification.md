# UI simplification: acceptance criteria (human request, 2026-12-05)

The owner asked for a much simpler, more concise page: visible words under 25% of the 2026-12-05 version.

## How words are counted
Live page, desktop 1440x900, after data loads (about 9 s): `document.body.innerText` split on whitespace, counting
tokens containing a letter, digit or `$`. Closed `<details>` content is not counted.
Baseline: **509 words** (4 agent cards, 10 HCS audit entries, no episode selected). Target: **< 127** in the same state.

## Must keep (function and facts a judge needs)
- Run an episode / stress test buttons; cooldown and rate-limit messages.
- Each agent's ENS name (link to the ENS app), role, price, address link, ERC-8004 verified state, and for the trader
  its policy limits and the fact that the policy is owner-only while the agent can only edit its status (EAC).
- Episode timeline: every step's status, title and tx links (Etherscan / HashScan); details expandable; run selector.
- HCS audit trail entries with HashScan links and the topic link.
- Link to the source repo. Testnets-only note.
- Works on phone width (no horizontal scroll) and desktop.

## Can go
- Long explanatory paragraphs (move to README), the footer's protocol list, duplicate labels.

## Owner review of the Gemini-session draft (2026-12-05)
- Measured independently on local builds of main and the branch, with the same data: default state (4 agents,
  13 HCS entries, no episode) 609 -> 103 words (17%); episode selected 744 -> 230 (most of it is step titles from the API).
- Must-keep list: all present; no API, lib or behaviour change (diff touches app/page.tsx, app/globals.css, app/layout.tsx only).
- Desktop 1440x900 and phone 390x844: no horizontal scroll; expanded rows fine.
- Fix added: the expanded agent row lists the three ERC-8004 checks (the table shows only "#id ✓").
