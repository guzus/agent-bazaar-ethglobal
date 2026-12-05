// x402 "exact" scheme on Ethereum Sepolia with Circle test USDC (EIP-3009 transferWithAuthorization).
// The seller acts as its own facilitator: it verifies the buyer's signed authorization and submits it on-chain.
// Wire format follows x402 v1: 402 + { x402Version, accepts: [PaymentRequirements] }, X-PAYMENT and
// X-PAYMENT-RESPONSE headers carrying base64 JSON.
import { erc20Abi, parseAbi, parseSignature, verifyTypedData, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepoliaClient, sepoliaWallet } from "./chains";
import { UNISWAP_SEPOLIA } from "./uniswap";

export const X402_NETWORK = "sepolia";
export const USDC = UNISWAP_SEPOLIA.USDC;
const DOMAIN = { name: "USDC", version: "2", chainId: 11155111, verifyingContract: USDC } as const;
const TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;
const usdcAbi = parseAbi([
  "function transferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce,uint8 v,bytes32 r,bytes32 s)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
]);

export type PaymentRequirements = {
  scheme: "exact";
  network: string;
  maxAmountRequired: string; // atomic units (6 decimals)
  resource: string;
  description: string;
  mimeType: string;
  payTo: Address;
  maxTimeoutSeconds: number;
  asset: Address;
  extra: { name: string; version: string };
};

export type Authorization = { from: Address; to: Address; value: string; validAfter: string; validBefore: string; nonce: Hex };
export type PaymentPayload = { x402Version: 1; scheme: "exact"; network: string; payload: { signature: Hex; authorization: Authorization } };
export type SettleResponse = { success: boolean; transaction?: Hex; network: string; payer?: Address; errorReason?: string };

export const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
export const unb64 = <T>(s: string) => JSON.parse(Buffer.from(s, "base64").toString("utf8")) as T;

export function requirements(opts: { amountAtomic: bigint; payTo: Address; resource: string; description: string }): PaymentRequirements {
  return {
    scheme: "exact",
    network: X402_NETWORK,
    maxAmountRequired: opts.amountAtomic.toString(),
    resource: opts.resource,
    description: opts.description,
    mimeType: "application/json",
    payTo: opts.payTo,
    maxTimeoutSeconds: 300,
    asset: USDC,
    extra: { name: DOMAIN.name, version: DOMAIN.version },
  };
}

// ---------------- buyer side ----------------

export async function signPayment(buyerKey: Hex, req: PaymentRequirements): Promise<PaymentPayload> {
  const account = privateKeyToAccount(buyerKey);
  const now = Math.floor(Date.now() / 1000);
  const nonceBytes = new Uint8Array(32);
  crypto.getRandomValues(nonceBytes);
  const authorization: Authorization = {
    from: account.address,
    to: req.payTo,
    value: req.maxAmountRequired,
    validAfter: String(now - 60),
    validBefore: String(now + req.maxTimeoutSeconds),
    nonce: toHex(nonceBytes),
  };
  const signature = await account.signTypedData({
    domain: DOMAIN,
    types: TYPES,
    primaryType: "TransferWithAuthorization",
    message: { ...authorization, value: BigInt(authorization.value), validAfter: BigInt(authorization.validAfter), validBefore: BigInt(authorization.validBefore) },
  });
  return { x402Version: 1, scheme: "exact", network: req.network, payload: { signature, authorization } };
}

// ---------------- seller (self-facilitator) side ----------------

export async function verifyPayment(p: PaymentPayload, req: PaymentRequirements): Promise<string | null> {
  if (p.scheme !== "exact" || p.network !== req.network) return "unsupported scheme or network";
  const a = p.payload.authorization;
  if (a.to.toLowerCase() !== req.payTo.toLowerCase()) return "payTo mismatch";
  if (BigInt(a.value) < BigInt(req.maxAmountRequired)) return "amount too low";
  const now = Math.floor(Date.now() / 1000);
  if (BigInt(a.validBefore) < BigInt(now + 10)) return "authorization expired";
  if (BigInt(a.validAfter) > BigInt(now)) return "authorization not yet valid";
  const ok = await verifyTypedData({
    address: a.from,
    domain: DOMAIN,
    types: TYPES,
    primaryType: "TransferWithAuthorization",
    message: { ...a, value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore) },
    signature: p.payload.signature,
  });
  if (!ok) return "invalid signature";
  const used = await sepoliaClient.readContract({ address: USDC, abi: usdcAbi, functionName: "authorizationState", args: [a.from, a.nonce] });
  if (used) return "nonce already used";
  const bal = await sepoliaClient.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a.from] });
  if (bal < BigInt(a.value)) return "insufficient USDC balance";
  return null;
}

export async function settlePayment(sellerKey: Hex, p: PaymentPayload): Promise<SettleResponse> {
  const a = p.payload.authorization;
  const { v, r, s, yParity } = parseSignature(p.payload.signature);
  const wallet = sepoliaWallet(sellerKey);
  const hash = await wallet.writeContract({
    address: USDC,
    abi: usdcAbi,
    functionName: "transferWithAuthorization",
    args: [a.from, a.to, BigInt(a.value), BigInt(a.validAfter), BigInt(a.validBefore), a.nonce, Number(v ?? BigInt(yParity + 27)), r, s],
  });
  const receipt = await sepoliaClient.waitForTransactionReceipt({ hash });
  return { success: receipt.status === "success", transaction: hash, network: X402_NETWORK, payer: a.from, errorReason: receipt.status === "success" ? undefined : "reverted" };
}
