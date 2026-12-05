// Hedera testnet: SaucerSwap v1 swaps over the JSON-RPC relay (viem), and the HCS decision audit trail (@hashgraph/sdk).
// SaucerSwap IDs from docs.saucerswap.finance/developerx/contract-deployments (testnet), verified via the mirror node.
import { createPublicClient, createWalletClient, http, parseAbi, parseEther, formatUnits, type Address, type Hex } from "viem";
import { hederaTestnet } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";

export const HEDERA_RPC = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const HASHSCAN = "https://hashscan.io/testnet";

export const SAUCERSWAP_TESTNET = {
  routerV1: "0x0000000000000000000000000000000000004b40" as Address, // 0.0.19264 SaucerSwapV1RouterV3
  factoryV1: "0x00000000000000000000000000000000000026e7" as Address, // 0.0.9959
  WHBAR: "0x0000000000000000000000000000000000003ad2" as Address, // 0.0.15058 WHBAR token (path[0]; not the 0.0.15057 contract)
  SAUCE: "0x0000000000000000000000000000000000120f46" as Address, // 0.0.1183558, 6 decimals
  USDC: "0x0000000000000000000000000000000000001549" as Address, // 0.0.5449, 6 decimals
};
const TOKENS: Record<string, { address: Address; decimals: number; id: string }> = {
  HBAR: { address: SAUCERSWAP_TESTNET.WHBAR, decimals: 8, id: "0.0.15058" },
  SAUCE: { address: SAUCERSWAP_TESTNET.SAUCE, decimals: 6, id: "0.0.1183558" },
  USDC: { address: SAUCERSWAP_TESTNET.USDC, decimals: 6, id: "0.0.5449" },
};

export const hederaClient = createPublicClient({ chain: hederaTestnet, transport: http(HEDERA_RPC, { timeout: 30_000, retryCount: 2 }) });
export const hederaWallet = (pk: Hex) => createWalletClient({ account: privateKeyToAccount(pk), chain: hederaTestnet, transport: http(HEDERA_RPC, { timeout: 30_000 }) });

const routerAbi = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)",
  "function swapExactETHForTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) payable returns (uint256[] amounts)",
  "function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[] amounts)",
]);
const erc20 = parseAbi(["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)"]);

const toAtomic = (sym: string, amt: number) => BigInt(Math.round(amt * 10 ** TOKENS[sym].decimals));
const fromAtomic = (sym: string, v: bigint) => Number(formatUnits(v, TOKENS[sym].decimals));

export async function quoteHedera(tokenIn: string, tokenOut: string, amountIn: number) {
  const amounts = await hederaClient.readContract({
    address: SAUCERSWAP_TESTNET.routerV1,
    abi: routerAbi,
    functionName: "getAmountsOut",
    args: [toAtomic(tokenIn, amountIn), [TOKENS[tokenIn].address, TOKENS[tokenOut].address]],
  });
  return fromAtomic(tokenOut, amounts[amounts.length - 1]);
}

// Hedera charges at least ~80% of the gas limit, so use an estimate plus a margin, never a fixed large limit.
async function gasFor(req: any): Promise<bigint> {
  const est = await hederaClient.estimateContractGas(req);
  return (est * 125n) / 100n;
}

export type HederaSwapResult = { txHash: Hex; hashscan: string; amountIn: string; quotedOut: string; minOut: string };

/** HBAR -> token via swapExactETHForTokens, or token -> HBAR via swapExactTokensForETH. */
export async function swapHedera(pk: Hex, tokenIn: "HBAR" | "SAUCE" | "USDC", tokenOut: "HBAR" | "SAUCE" | "USDC", amountIn: number, slippageBps = 300): Promise<HederaSwapResult> {
  const wallet = hederaWallet(pk);
  const me = wallet.account.address;
  const path = [TOKENS[tokenIn].address, TOKENS[tokenOut].address];
  const atomicIn = toAtomic(tokenIn, amountIn);
  const amounts = await hederaClient.readContract({ address: SAUCERSWAP_TESTNET.routerV1, abi: routerAbi, functionName: "getAmountsOut", args: [atomicIn, path] });
  const quoted = amounts[amounts.length - 1];
  const minOut = (quoted * BigInt(10_000 - slippageBps)) / 10_000n;
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  let txHash: Hex;
  if (tokenIn === "HBAR") {
    // The relay takes msg.value in weibar (18 decimals); the contract sees tinybar (8). Keep whole tinybars.
    const value = parseEther(amountIn.toFixed(8));
    const req = { account: wallet.account, address: SAUCERSWAP_TESTNET.routerV1, abi: routerAbi, functionName: "swapExactETHForTokens", args: [minOut, path, me, deadline], value } as const;
    txHash = await wallet.writeContract({ ...req, gas: await gasFor(req) });
  } else {
    const allowance = await hederaClient.readContract({ address: TOKENS[tokenIn].address, abi: erc20, functionName: "allowance", args: [me, SAUCERSWAP_TESTNET.routerV1] });
    if (allowance < atomicIn) {
      const areq = { account: wallet.account, address: TOKENS[tokenIn].address, abi: erc20, functionName: "approve", args: [SAUCERSWAP_TESTNET.routerV1, atomicIn] } as const;
      const h = await wallet.writeContract({ ...areq, gas: await gasFor(areq) });
      await hederaClient.waitForTransactionReceipt({ hash: h });
    }
    const req = { account: wallet.account, address: SAUCERSWAP_TESTNET.routerV1, abi: routerAbi, functionName: "swapExactTokensForETH", args: [atomicIn, minOut, path, me, deadline] } as const;
    txHash = await wallet.writeContract({ ...req, gas: await gasFor(req) });
  }
  const receipt = await hederaClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") throw new Error(`SaucerSwap swap reverted: ${txHash}`);
  return {
    txHash,
    hashscan: `${HASHSCAN}/transaction/${txHash}`,
    amountIn: `${amountIn} ${tokenIn}`,
    quotedOut: `${fromAtomic(tokenOut, quoted)} ${tokenOut}`,
    minOut: `${fromAtomic(tokenOut, minOut)} ${tokenOut}`,
  };
}

export async function hederaAccountId(evmAddress: string): Promise<string | null> {
  const r = await fetch(`${MIRROR}/api/v1/accounts/${evmAddress}`, { cache: "no-store" });
  if (!r.ok) return null;
  const j = await r.json();
  return j.account ?? null;
}

export async function hbarBalance(evmAddress: string): Promise<number> {
  const r = await fetch(`${MIRROR}/api/v1/accounts/${evmAddress}`, { cache: "no-store" });
  if (!r.ok) return 0;
  const j = await r.json();
  return (j.balance?.balance ?? 0) / 1e8;
}

// ---------------- HCS audit trail ----------------

async function sdkClient(pk: Hex) {
  const { Client, PrivateKey } = await import("@hashgraph/sdk");
  const addr = privateKeyToAccount(pk).address;
  const id = await hederaAccountId(addr);
  if (!id) throw new Error(`no Hedera account for ${addr} (fund it from the faucet first)`);
  const key = PrivateKey.fromStringECDSA(pk.slice(2));
  const client = Client.forTestnet().setOperator(id, key);
  return { client, key };
}

export async function createAuditTopic(pk: Hex, memo: string): Promise<string> {
  const { TopicCreateTransaction } = await import("@hashgraph/sdk");
  const { client, key } = await sdkClient(pk);
  try {
    const tx = await new TopicCreateTransaction().setTopicMemo(memo).setSubmitKey(key.publicKey).execute(client);
    const receipt = await tx.getReceipt(client);
    return receipt.topicId!.toString();
  } finally {
    client.close();
  }
}

export type AuditReceipt = { topicId: string; sequence: number; txId: string; hashscan: string };

export async function writeAudit(pk: Hex, topicId: string, record: unknown): Promise<AuditReceipt> {
  const { TopicMessageSubmitTransaction } = await import("@hashgraph/sdk");
  const { client } = await sdkClient(pk);
  try {
    const msg = JSON.stringify(record);
    const tx = await new TopicMessageSubmitTransaction().setTopicId(topicId).setMessage(msg).execute(client);
    const receipt = await tx.getReceipt(client);
    const txId = tx.transactionId.toString();
    return { topicId, sequence: Number(receipt.topicSequenceNumber), txId, hashscan: `${HASHSCAN}/topic/${topicId}` };
  } finally {
    client.close();
  }
}

export async function readAudit(topicId: string, limit = 25) {
  const r = await fetch(`${MIRROR}/api/v1/topics/${topicId}/messages?order=desc&limit=${limit}`, { cache: "no-store" });
  if (!r.ok) return [];
  const j = await r.json();
  // Messages over 1 KB are split into chunks that share chunk_info.initial_transaction_id; join them back together.
  // A group cut off by the page limit is dropped rather than shown half-parsed.
  const groups = new Map<string, any[]>();
  for (const m of j.messages ?? []) {
    const id = m.chunk_info?.initial_transaction_id;
    const key = id && m.chunk_info.total > 1 ? `${id.account_id}@${id.transaction_valid_start}` : `seq:${m.sequence_number}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const out = [];
  for (const parts of groups.values()) {
    const total = parts[0].chunk_info?.total ?? 1;
    if (parts.length < total) continue;
    parts.sort((a, b) => a.sequence_number - b.sequence_number);
    const text = Buffer.concat(parts.map((p) => Buffer.from(p.message, "base64"))).toString("utf8");
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {}
    const first = parts[0];
    out.push({ sequence: first.sequence_number, consensusTimestamp: first.consensus_timestamp, body, hashscan: `${HASHSCAN}/transaction/${first.consensus_timestamp}` });
  }
  return out.sort((a, b) => b.sequence - a.sequence);
}
