// Create the trader's HCS audit topic on Hedera testnet (paid by the trader's own alias account).
//   npx tsx scripts/setup-hedera.ts     # then re-run setup-ens.ts to publish it as agent-audit[hcs] in ENS
import "./env";
import fs from "node:fs";
import { privateKeyToAccount } from "viem/accounts";
import { requireKey } from "../lib/chains";
import { createAuditTopic, hederaAccountId, hbarBalance, writeAudit, HASHSCAN } from "../lib/hedera";
import { NAMESPACE, TRADER } from "../lib/agents";

const STATE_FILE = "data/ens-state.json";
const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};

const key = requireKey(TRADER.keyEnv);
const addr = privateKeyToAccount(key).address;
const id = await hederaAccountId(addr);
console.log(`trader ${addr} -> Hedera account ${id ?? "(none: fund it from the faucet)"}, ${await hbarBalance(addr)} HBAR`);
if (!id) process.exit(1);

if (!state.hcsTopic) {
  state.hcsTopic = await createAuditTopic(key, `Agent Bazaar decision audit trail for ${TRADER.label}.${NAMESPACE}`);
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  const r = await writeAudit(key, state.hcsTopic, { v: 1, agent: `${TRADER.label}.${NAMESPACE}`, event: "topic-created", at: new Date().toISOString() });
  console.log(`created topic ${state.hcsTopic}, first message #${r.sequence}`);
}
console.log(`topic ${state.hcsTopic}: ${HASHSCAN}/topic/${state.hcsTopic}`);
process.exit(0);
