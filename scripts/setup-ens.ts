// Register the bazaar namespace on ENSv2 (Sepolia) and spawn the seller agents as a subtree.
//   npx tsx scripts/setup-ens.ts            # idempotent: re-running skips finished steps (state in data/ens-state.json)
//
// Steps
//  1. Mint MockUSDC (the Sepolia registrar's fee token) and approve the ETHRegistrar.
//  2. Deploy the namespace's PermissionedResolver and a UserRegistry (the agent subtree) via VerifiableFactory.
//  3. Commit, wait 60s, register <namespace> with the UserRegistry as its subregistry.
//  4. Per seller agent: deploy its own PermissionedResolver with its records set at init (ENSIP-26 agent-context and
//     agent-endpoint[...], addr, ENSIP-31 payment-preference), register <label>.<namespace> in the UserRegistry,
//     and delegate (Enhanced Access Control) the right to edit only `agent-status` and `agent-endpoint[web]` to the
//     agent's own key.
//  5. The agent registers itself in the ERC-8004 IdentityRegistry; the owner links it with ENSIP-25.
import "./env";
import fs from "node:fs";
import { encodeFunctionData, keccak256, parseEther, parseEventLogs, parseAbi, stringToBytes, zeroAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepoliaClient, sepoliaWallet, requireKey, txUrl } from "../lib/chains";
import { ENS_V2, ALL_ROLES, abis, dnsName, erc7930, predictProxy, agentRegistrationKey, ERC8004_IDENTITY_SEPOLIA } from "../lib/ens";
import { UNISWAP_SEPOLIA } from "../lib/uniswap";
import { NAMESPACE, SELLERS, TRADER, endpointFor, mcpEndpointFor, PUBLIC_BASE_URL } from "../lib/agents";
import { DEFAULT_POLICY } from "../lib/guardrails";

const STATE_FILE = "data/ens-state.json";
type State = Record<string, any>;
const state: State = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};
const save = () => {
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
};

const ownerKey = requireKey("OWNER_KEY");
const owner = sepoliaWallet(ownerKey);
const OWNER = owner.account.address;
const label = NAMESPACE.replace(/\.eth$/, "");
const DURATION = 365n * 86400n;
const ZERO32 = ("0x" + "0".repeat(64)) as Hex;

async function send(desc: string, p: Promise<Hex>): Promise<Hex> {
  const hash = await p;
  const r = await sepoliaClient.waitForTransactionReceipt({ hash });
  console.log(`${r.status === "success" ? "ok " : "ERR"} ${desc}: ${txUrl(hash)}`);
  if (r.status !== "success") throw new Error(`${desc} reverted`);
  return hash;
}

async function step(key: string, fn: () => Promise<any>) {
  if (state[key]) return state[key];
  const v = (await fn()) ?? true;
  state[key] = v;
  save();
  return v;
}

const erc8004Abi = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);

type SpawnOpts = {
  label: string;
  keyEnv: string;
  salt: bigint;
  description: string;
  context: Record<string, unknown>;
  extraInit: (name: string, agent: Address) => Hex[];
  delegatedKeys: string[];
  services: { name: string; endpoint: string }[];
};

/** Spawn one agent as <label>.<namespace>: own resolver (records set at init), subname, EAC grants, ERC-8004 + ENSIP-25. */
async function spawnAgent(o: SpawnOpts) {
  const name = `${o.label}.${NAMESPACE}`;
  const agentKey = requireKey(o.keyEnv);
  const agent = privateKeyToAccount(agentKey).address;
  const resolver = await predictProxy(OWNER, o.salt);
  state[`resolver:${o.label}`] = resolver;
  const context = { name, ...o.context };
  const initCalls: Hex[] = [
    encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(name), "agent-context", JSON.stringify(context)] }),
    encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(name), "description", o.description] }),
    encodeFunctionData({ abi: abis.resolver, functionName: "setAddress", args: [dnsName(name), 60n, agent] }),
    ...o.extraInit(name, agent),
  ];
  await step(`deploy:resolver:${o.label}`, () =>
    send(`deploy resolver for ${name} ${resolver}`, owner.writeContract({
      address: ENS_V2.verifiableFactory, abi: abis.factory, functionName: "deployProxy",
      args: [ENS_V2.permissionedResolverImpl, o.salt, encodeFunctionData({ abi: abis.resolver, functionName: "initialize", args: [[{ account: OWNER, roleBitmap: ALL_ROLES }], initCalls] })],
    })));
  await step(`subname:${o.label}`, async () => {
    const block = await sepoliaClient.getBlock();
    return send(`spawn ${name} (owner ${agent})`, owner.writeContract({
      address: state.userRegistry, abi: abis.userRegistry, functionName: "register",
      args: [o.label, agent, zeroAddress, resolver, 0n, block.timestamp + DURATION - 3600n],
    }));
  });
  // Enhanced Access Control: the agent may edit only these keys of its own name.
  for (const key of o.delegatedKeys) {
    await step(`eac:${o.label}:${key}`, () =>
      send(`delegate ${key} of ${name} to the agent`, owner.writeContract({
        address: resolver, abi: abis.resolver, functionName: "grantSetterRoles",
        args: [encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(name), key, ""] }), agent],
      })));
  }
  // ERC-8004 identity, registered by the agent itself; linked both ways (ENSIP-25 record + agentId in agent-context).
  const agentId = await step(`erc8004:${o.label}`, async () => {
    const card = {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name,
      description: o.description,
      services: [{ name: "ENS", endpoint: name }, ...o.services],
      x402Support: true,
      active: true,
    };
    const uri = `data:application/json;base64,${Buffer.from(JSON.stringify(card)).toString("base64")}`;
    const h = await send(`ERC-8004 register ${name}`, sepoliaWallet(agentKey).writeContract({ address: ERC8004_IDENTITY_SEPOLIA, abi: erc8004Abi, functionName: "register", args: [uri] }));
    const receipt = await sepoliaClient.getTransactionReceipt({ hash: h });
    const ev = parseEventLogs({ abi: erc8004Abi, logs: receipt.logs, eventName: "Transfer" }).find((l) => l.address.toLowerCase() === ERC8004_IDENTITY_SEPOLIA.toLowerCase());
    if (!ev) throw new Error("no Transfer event from IdentityRegistry");
    return ev.args.tokenId.toString();
  });
  await step(`ensip25:${o.label}`, () =>
    send(`link ${name} <-> ERC-8004 #${agentId}`, owner.writeContract({
      address: resolver, abi: abis.resolver, functionName: "multicall",
      args: [[
        encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(name), agentRegistrationKey(BigInt(agentId)), "1"] }),
        encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(name), "agent-context", JSON.stringify({ ...context, erc8004: { registry: ERC8004_IDENTITY_SEPOLIA, chainId: 11155111, agentId } })] }),
      ]],
    })));
  return { name, resolver, agent, agentId };
}

async function main() {
  console.log(`owner ${OWNER}, namespace ${NAMESPACE}, endpoints at ${PUBLIC_BASE_URL}`);
  const bal = await sepoliaClient.getBalance({ address: OWNER });
  console.log(`owner balance ${Number(bal) / 1e18} ETH`);

  // 0. Gas money for the seller agents (they sign their ERC-8004 registration, settle x402 payments, edit their records).
  const sellerKeys = [...new Set([...SELLERS.map((s) => s.keyEnv), TRADER.keyEnv])];
  for (const k of sellerKeys) {
    const addr = privateKeyToAccount(requireKey(k)).address;
    await step(`fund:${addr}`, async () => {
      const amount = parseEther(k === TRADER.keyEnv ? process.env.FUND_TRADER_ETH || "0.015" : process.env.FUND_SELLER_ETH || "0.004");
      if ((await sepoliaClient.getBalance({ address: addr })) >= amount / 2n) return "already funded";
      return send(`fund ${k} ${addr}`, owner.sendTransaction({ to: addr, value: amount }));
    });
  }

  // 1. Fee token
  await step("mint", () => send("MockUSDC.mint", owner.writeContract({ address: ENS_V2.mockUSDC, abi: abis.erc20Mint, functionName: "mint", args: [OWNER, 100_000_000n] })));
  await step("approve", () => send("MockUSDC.approve(ETHRegistrar)", owner.writeContract({ address: ENS_V2.mockUSDC, abi: abis.erc20Mint, functionName: "approve", args: [ENS_V2.ethRegistrar, 100_000_000n] })));

  // 2. Namespace resolver + UserRegistry (salts are stable so addresses are predictable)
  const rootResolver = await predictProxy(OWNER, 1n);
  const userRegistry = await predictProxy(OWNER, 2n);
  state.rootResolver = rootResolver;
  state.userRegistry = userRegistry;
  await step("deploy:rootResolver", () =>
    send(`deploy namespace resolver ${rootResolver}`, owner.writeContract({
      address: ENS_V2.verifiableFactory, abi: abis.factory, functionName: "deployProxy",
      args: [ENS_V2.permissionedResolverImpl, 1n, encodeFunctionData({ abi: abis.resolver, functionName: "initialize", args: [[{ account: OWNER, roleBitmap: ALL_ROLES }], []] })],
    })));
  await step("deploy:userRegistry", () =>
    send(`deploy agent subtree registry ${userRegistry}`, owner.writeContract({
      address: ENS_V2.verifiableFactory, abi: abis.factory, functionName: "deployProxy",
      args: [ENS_V2.userRegistryImpl, 2n, encodeFunctionData({ abi: abis.userRegistry, functionName: "initialize", args: [[{ account: OWNER, roleBitmap: ALL_ROLES }]] })],
    })));

  // 3. Commit / reveal
  const secret = keccak256(stringToBytes(`agent-bazaar:${label}:${OWNER}`));
  await step("commit", async () => {
    const available = await sepoliaClient.readContract({ address: ENS_V2.ethRegistrar, abi: abis.registrar, functionName: "isAvailable", args: [label] });
    if (!available) throw new Error(`${label}.eth is not available`);
    const commitment = await sepoliaClient.readContract({ address: ENS_V2.ethRegistrar, abi: abis.registrar, functionName: "makeCommitment", args: [label, OWNER, secret, userRegistry, rootResolver, DURATION, ZERO32] });
    const h = await send("commit", owner.writeContract({ address: ENS_V2.ethRegistrar, abi: abis.registrar, functionName: "commit", args: [commitment] }));
    state.commitAt = Date.now();
    return h;
  });
  await step("register", async () => {
    const wait = 70_000 - (Date.now() - (state.commitAt ?? 0));
    if (wait > 0) {
      console.log(`waiting ${Math.ceil(wait / 1000)}s for the commitment to mature`);
      await new Promise((r) => setTimeout(r, wait));
    }
    return send(`register ${NAMESPACE}`, owner.writeContract({ address: ENS_V2.ethRegistrar, abi: abis.registrar, functionName: "register", args: [label, OWNER, secret, userRegistry, rootResolver, DURATION, ENS_V2.mockUSDC, ZERO32] }));
  });

  // Namespace records
  await step("records:namespace", () =>
    send("namespace records", owner.writeContract({
      address: rootResolver, abi: abis.resolver, functionName: "multicall",
      args: [[
        encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(NAMESPACE), "description", "Agent Bazaar: a market of AI trading agents. Each subname is an agent you can find, verify and pay."] }),
        encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(NAMESPACE), "url", PUBLIC_BASE_URL] }),
        encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(NAMESPACE), "agent-directory", JSON.stringify([...SELLERS.map((s) => s.label), TRADER.label])] }),
        encodeFunctionData({ abi: abis.resolver, functionName: "setAddress", args: [dnsName(NAMESPACE), 60n, OWNER] }),
      ]],
    })));

  // 4. Spawn the agents: sellers first, then the trader.
  const spawned: Record<string, unknown> = {};
  for (const [i, s] of SELLERS.entries()) {
    spawned[s.label] = await spawnAgent({
      label: s.label,
      keyEnv: s.keyEnv,
      salt: 100n + BigInt(i),
      description: s.description,
      context: {
        role: "seller",
        service: s.title,
        description: s.description,
        product: s.product,
        price: { amount: s.priceUsdc, asset: "USDC", chainId: 11155111, token: UNISWAP_SEPOLIA.USDC },
        payment: { protocol: "x402", scheme: "exact", network: "sepolia" },
        endpoints: { web: endpointFor(s.label), mcp: mcpEndpointFor() },
      },
      extraInit: (name, agent) => [
        encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(name), "agent-endpoint[web]", endpointFor(s.label)] }),
        encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(name), "agent-endpoint[mcp]", mcpEndpointFor()] }),
        encodeFunctionData({ abi: abis.resolver, functionName: "setData", args: [dnsName(name), "payment-preference", erc7930(11155111, UNISWAP_SEPOLIA.USDC)] }),
      ],
      delegatedKeys: ["agent-status", "agent-endpoint[web]"],
      services: [{ name: "web", endpoint: endpointFor(s.label) }, { name: "MCP", endpoint: mcpEndpointFor() }],
    });
  }
  spawned[TRADER.label] = await spawnAgent({
    label: TRADER.label,
    keyEnv: TRADER.keyEnv,
    salt: 200n,
    description: TRADER.description,
    context: {
      role: "trader",
      description: TRADER.description,
      venues: ["uniswap-v3 sepolia (SwapRouter02)", "saucerswap-v1 hedera-testnet"],
      policyRecord: "agent-policy (owner-only; the agent cannot edit it)",
      audit: "Hedera Consensus Service topic in text record agent-audit[hcs]",
    },
    extraInit: (name) => [
      encodeFunctionData({ abi: abis.resolver, functionName: "setText", args: [dnsName(name), "agent-policy", JSON.stringify(DEFAULT_POLICY)] }),
    ],
    delegatedKeys: ["agent-status"],
    services: [{ name: "web", endpoint: PUBLIC_BASE_URL }],
  });
  if (state.hcsTopic) {
    const name = `${TRADER.label}.${NAMESPACE}`;
    await step(`hcs-record:${state.hcsTopic}`, () =>
      send(`record HCS audit topic ${state.hcsTopic} on ${name}`, owner.writeContract({
        address: state[`resolver:${TRADER.label}`], abi: abis.resolver, functionName: "setText",
        args: [dnsName(name), "agent-audit[hcs]", `hedera:testnet:${state.hcsTopic}`],
      })));
  }
  console.log(JSON.stringify(spawned, null, 2));
  console.log("done", JSON.stringify({ rootResolver, userRegistry }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

export type { Address };
