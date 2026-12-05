import { createPublicClient, createWalletClient, http, fallback, type Hex } from "viem";
import { sepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";

const SEPOLIA_RPCS = (process.env.SEPOLIA_RPC_URLS ||
  "https://ethereum-sepolia-rpc.publicnode.com,https://sepolia.drpc.org,https://rpc.sepolia.org")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const sepoliaTransport = fallback(SEPOLIA_RPCS.map((u) => http(u, { timeout: 20_000, retryCount: 2 })));

export const sepoliaClient = createPublicClient({ chain: sepolia, transport: sepoliaTransport });

export function sepoliaWallet(privateKey: Hex) {
  return createWalletClient({ account: privateKeyToAccount(privateKey), chain: sepolia, transport: sepoliaTransport });
}

export const ETHERSCAN = "https://sepolia.etherscan.io";
export const txUrl = (hash: string) => `${ETHERSCAN}/tx/${hash}`;
export const addrUrl = (a: string) => `${ETHERSCAN}/address/${a}`;

export function requireKey(name: string): Hex {
  const v = process.env[name];
  if (!v || !/^0x[0-9a-fA-F]{64}$/.test(v)) throw new Error(`missing or invalid ${name}`);
  return v as Hex;
}
