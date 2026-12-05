// Owner publishes the trader's spending policy (lib/guardrails.ts DEFAULT_POLICY) to its owner-only ENS record.
// Then proves Enhanced Access Control: simulates the trader trying to write the same record (must revert).
import "./env";
import { privateKeyToAccount } from "viem/accounts";
import { sepoliaClient, sepoliaWallet, requireKey, txUrl } from "../lib/chains";
import { abis, dnsName, getResolverAddress, getText } from "../lib/ens";
import { DEFAULT_POLICY } from "../lib/guardrails";
import { NAMESPACE, TRADER } from "../lib/agents";

const name = `${TRADER.label}.${NAMESPACE}`;
const resolver = (await getResolverAddress(name))!;
const value = JSON.stringify(DEFAULT_POLICY);
if ((await getText(name, "agent-policy")) !== value) {
  const h = await sepoliaWallet(requireKey("OWNER_KEY")).writeContract({ address: resolver, abi: abis.resolver, functionName: "setText", args: [dnsName(name), "agent-policy", value] });
  await sepoliaClient.waitForTransactionReceipt({ hash: h });
  console.log(`owner updated agent-policy: ${txUrl(h)}`);
} else console.log("agent-policy already current");
const trader = privateKeyToAccount(requireKey(TRADER.keyEnv));
for (const key of ["agent-policy", "agent-status"]) {
  try {
    await sepoliaClient.simulateContract({ account: trader, address: resolver, abi: abis.resolver, functionName: "setText", args: [dnsName(name), key, "{}"] });
    console.log(`trader writing ${key}: ALLOWED`);
  } catch (e: any) {
    console.log(`trader writing ${key}: REVERTS (${(e?.shortMessage ?? e?.message ?? "").split("\n")[0].slice(0, 120)})`);
  }
}
