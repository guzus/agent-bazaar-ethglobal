// Seller agent runtime. A seller learns its own price and pay-to address from its ENS records (the single
// source of truth), gates its product behind x402, and keeps its delegated ENS records current.
import { encodeFunctionData, parseUnits, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { NAMESPACE, PUBLIC_BASE_URL, endpointFor, sellerByLabel, type SellerSpec } from "./agents";
import { abis, dnsName, getAddr, getResolverAddress, getText } from "./ens";
import { sepoliaClient, sepoliaWallet, requireKey } from "./chains";
import { liveSignal, type Signal } from "./signal";
import { withLock } from "./mutex";

export type SellerProfile = { spec: SellerSpec; name: string; payTo: Address; priceAtomic: bigint; priceUsdc: string; context: any; resolver: Address | null };

const cache = new Map<string, { at: number; p: SellerProfile }>();

export async function sellerProfile(label: string): Promise<SellerProfile | null> {
  const spec = sellerByLabel(label);
  if (!spec) return null;
  const hit = cache.get(label);
  if (hit && Date.now() - hit.at < 60_000) return hit.p;
  const name = `${label}.${NAMESPACE}`;
  const [payTo, ctxRaw, resolver] = await Promise.all([getAddr(name), getText(name, "agent-context"), getResolverAddress(name)]);
  if (!payTo || !ctxRaw) return null; // not spawned in ENS (yet)
  const context = JSON.parse(ctxRaw);
  const priceUsdc = String(context?.price?.amount ?? "");
  if (!priceUsdc) return null;
  const p = { spec, name, payTo, priceAtomic: parseUnits(priceUsdc, 6), priceUsdc, context, resolver };
  cache.set(label, { at: Date.now(), p });
  return p;
}

export function sellerKey(spec: SellerSpec): Hex {
  return requireKey(spec.keyEnv);
}

export async function produce(spec: SellerSpec): Promise<Signal> {
  return liveSignal(spec.product.asset, spec.product.source);
}

/** Write a text record the owner delegated to this agent (Enhanced Access Control). */
export async function setDelegatedText(spec: SellerSpec, resolver: Address, key: string, value: string): Promise<Hex> {
  const pk = sellerKey(spec);
  return withLock(pk, async () => {
    const wallet = sepoliaWallet(pk);
    const hash = await wallet.writeContract({
      address: resolver,
      abi: abis.resolver,
      functionName: "setText",
      args: [dnsName(`${spec.label}.${NAMESPACE}`), key, value],
    });
    await sepoliaClient.waitForTransactionReceipt({ hash });
    return hash;
  });
}

/** If this deployment's URL differs from the ENS endpoint record, the agent updates its own record. */
export async function syncEndpoint(label: string): Promise<{ changed: boolean; tx?: Hex; endpoint: string }> {
  const spec = sellerByLabel(label);
  if (!spec) throw new Error("unknown seller");
  const name = `${label}.${NAMESPACE}`;
  const want = endpointFor(label);
  const have = await getText(name, "agent-endpoint[web]");
  if (have === want) return { changed: false, endpoint: want };
  const resolver = await getResolverAddress(name);
  if (!resolver) throw new Error(`${name} has no resolver`);
  const tx = await setDelegatedText(spec, resolver, "agent-endpoint[web]", want);
  cache.delete(label);
  return { changed: true, tx, endpoint: want };
}

export const sellerAddress = (spec: SellerSpec) => privateKeyToAccount(sellerKey(spec)).address;
export { PUBLIC_BASE_URL, encodeFunctionData };
