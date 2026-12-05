// Buyer-side discovery: everything the trader knows about other agents comes from ENS (Sepolia, ENSv2).
// Starting point is only the namespace name. No addresses, prices or URLs are configured on the buyer side.
import { parseAbi, type Address, type Hex } from "viem";
import { getAddr, getText, getData, getResolverAddress, decodeErc7930List, agentRegistrationKey, ERC8004_IDENTITY_SEPOLIA } from "./ens";
import { sepoliaClient } from "./chains";

export type DiscoveredAgent = {
  name: string;
  label: string;
  address: Address | null;
  resolver: Address | null;
  context: any;
  role: string;
  endpointWeb: string | null;
  endpointMcp: string | null;
  status: any;
  policy: any;
  auditTopic: string | null;
  paymentPreference: { chainId: number; address?: Address }[];
  erc8004: { agentId: string; ensip25: boolean; ownerMatches: boolean; cardNamesEns: boolean } | null;
};

const erc8004Abi = parseAbi(["function ownerOf(uint256) view returns (address)", "function tokenURI(uint256) view returns (string)"]);

const parse = (s: string | null) => {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};

async function verify8004(name: string, address: Address | null, context: any) {
  const agentId = context?.erc8004?.agentId;
  if (!agentId) return null;
  const [ensip25, owner, uri] = await Promise.all([
    getText(name, agentRegistrationKey(BigInt(agentId))),
    sepoliaClient.readContract({ address: ERC8004_IDENTITY_SEPOLIA, abi: erc8004Abi, functionName: "ownerOf", args: [BigInt(agentId)] }).catch(() => null),
    sepoliaClient.readContract({ address: ERC8004_IDENTITY_SEPOLIA, abi: erc8004Abi, functionName: "tokenURI", args: [BigInt(agentId)] }).catch(() => null),
  ]);
  let cardNamesEns = false;
  if (uri?.startsWith("data:application/json;base64,")) {
    try {
      const card = JSON.parse(Buffer.from(uri.split(",")[1], "base64").toString("utf8"));
      cardNamesEns = (card.services ?? card.endpoints ?? []).some((s: any) => s.name === "ENS" && s.endpoint === name);
    } catch {}
  }
  return { agentId: String(agentId), ensip25: !!ensip25, ownerMatches: !!owner && !!address && owner.toLowerCase() === address.toLowerCase(), cardNamesEns };
}

export async function resolveAgent(namespace: string, label: string): Promise<DiscoveredAgent> {
  const name = `${label}.${namespace}`;
  const [address, resolver, ctx, web, mcp, status, policy, audit, pref] = await Promise.all([
    getAddr(name),
    getResolverAddress(name),
    getText(name, "agent-context"),
    getText(name, "agent-endpoint[web]"),
    getText(name, "agent-endpoint[mcp]"),
    getText(name, "agent-status"),
    getText(name, "agent-policy"),
    getText(name, "agent-audit[hcs]"),
    getData(name, "payment-preference"),
  ]);
  const context = parse(ctx);
  return {
    name,
    label,
    address,
    resolver,
    context,
    role: context?.role ?? "unknown",
    endpointWeb: web,
    endpointMcp: mcp,
    status: parse(status),
    policy: parse(policy),
    auditTopic: audit ? audit.split(":").pop() ?? null : null,
    paymentPreference: pref ? decodeErc7930List(pref as Hex) : [],
    erc8004: await verify8004(name, address, context),
  };
}

/** List the namespace's agents from its `agent-directory` record, then resolve each one's records. */
export async function discover(namespace: string): Promise<{ namespace: string; owner: Address | null; agents: DiscoveredAgent[] }> {
  const [dir, owner] = await Promise.all([getText(namespace, "agent-directory"), getAddr(namespace)]);
  const labels: string[] = Array.isArray(parse(dir)) ? parse(dir) : [];
  const agents = await Promise.all(labels.map((l) => resolveAgent(namespace, l)));
  return { namespace, owner, agents: agents.filter((a) => a.address) };
}
