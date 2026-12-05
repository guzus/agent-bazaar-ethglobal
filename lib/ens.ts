// ENSv2 on Sepolia: names, records and Enhanced Access Control for the agent fleet.
// Addresses: docs.ens.domains/learn/deployments (Sepolia ENSv2), each verified with eth_getCode.
import {
  concat,
  decodeAbiParameters,
  encodeFunctionData,
  hexToString,
  keccak256,
  encodeAbiParameters,
  getContractAddress,
  parseAbi,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { namehash, packetToBytes } from "viem/ens";
import { sepoliaClient } from "./chains";

export const ENS_V2 = {
  ethRegistrar: "0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3" as Address,
  ethRegistry: "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4" as Address,
  rootRegistry: "0xb458d6a3a77919449d03e7a6903c26827c1ec43f" as Address,
  universalResolver: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" as Address,
  verifiableFactory: "0xda70306c98e97ece36f997a21368e53298572991" as Address,
  permissionedResolverImpl: "0x115eb53f0c60696633855f90b138178fb40b2b2c" as Address,
  userRegistryImpl: "0x0822d199699f0a9d378617817a1439663234a126" as Address,
  mockUSDC: "0x240b0316df57887dbbe58b586508b19e633a14aa" as Address, // registration fee token on Sepolia
};

// ERC-8004 Identity Registry on Sepolia (github.com/erc-8004/erc-8004-contracts)
export const ERC8004_IDENTITY_SEPOLIA = "0x8004A818BFB912233c491871b3d84c89A494BD9e" as Address;

export const ALL_ROLES = BigInt("0x" + "1".repeat(64));

export const abis = {
  erc20Mint: parseAbi([
    "function mint(address,uint256)",
    "function approve(address,uint256) returns (bool)",
    "function balanceOf(address) view returns (uint256)",
  ]),
  factory: parseAbi([
    "function deployProxy(address implementation, uint256 salt, bytes data) returns (address)",
    "function proxyLogic() view returns (address)",
  ]),
  resolver: parseAbi([
    "function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)",
    "function setText(bytes name, string key, string value)",
    "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
    "function setData(bytes name, string key, bytes value)",
    "function grantSetterRoles(bytes setter, address account) returns (bool)",
    "function multicall(bytes[] data) returns (bytes[])",
  ]),
  userRegistry: parseAbi([
    "function initialize((address account, uint256 roleBitmap)[] grants)",
    "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expires) returns (uint256)",
  ]),
  registry: parseAbi([
    "function getSubregistry(string label) view returns (address)",
    "function getResolver(string label) view returns (address)",
  ]),
  registrar: parseAbi([
    "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
    "function commit(bytes32)",
    "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)",
    "function isAvailable(string label) view returns (bool)",
  ]),
  universalResolver: parseAbi(["function resolve(bytes name, bytes data) view returns (bytes, address)"]),
  profile: parseAbi([
    "function text(bytes32,string) view returns (string)",
    "function addr(bytes32) view returns (address)",
    "function data(bytes32,string) view returns (bytes)",
  ]),
};

/** DNS wire-format name, which ENSv2 resolver setters take instead of a namehash. */
export const dnsName = (name: string): Hex => toHex(packetToBytes(name));

/** ERC-7930 interoperable address for an EVM chain: version 1, namespace eip155. */
export function erc7930(chainId: number, address?: Address): Hex {
  let ref = chainId.toString(16);
  if (ref.length % 2) ref = "0" + ref;
  const refLen = (ref.length / 2).toString(16).padStart(2, "0");
  const addr = address ? address.slice(2).toLowerCase() : "";
  const addrLen = (addr.length / 2).toString(16).padStart(2, "0");
  return `0x00010000${refLen}${ref}${addrLen}${addr}` as Hex;
}

/** Decode an ERC-7930 list (ENSIP-31 payment-preference is several of these concatenated). */
export function decodeErc7930List(hex: Hex): { chainId: number; address?: Address }[] {
  const b = hex.slice(2);
  const out: { chainId: number; address?: Address }[] = [];
  let i = 0;
  while (i + 10 <= b.length) {
    const refLen = parseInt(b.slice(i + 8, i + 10), 16);
    const chainId = parseInt(b.slice(i + 10, i + 10 + refLen * 2) || "0", 16);
    const p = i + 10 + refLen * 2;
    const addrLen = parseInt(b.slice(p, p + 2), 16);
    const addr = b.slice(p + 2, p + 2 + addrLen * 2);
    out.push({ chainId, address: addr ? (`0x${addr}` as Address) : undefined });
    i = p + 2 + addrLen * 2;
  }
  return out;
}

/** ENSIP-25 key linking a name to its ERC-8004 registry entry. */
export const agentRegistrationKey = (agentId: bigint | number) =>
  `agent-registration[${erc7930(11155111, ERC8004_IDENTITY_SEPOLIA)}][${agentId}]`;

/** CREATE2 address of a VerifiableFactory proxy, so a resolver can go into the commitment before it exists. */
export async function predictProxy(deployer: Address, salt: bigint): Promise<Address> {
  const proxyLogic = await sepoliaClient.readContract({ address: ENS_V2.verifiableFactory, abi: abis.factory, functionName: "proxyLogic" });
  const outer = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [deployer, salt]));
  return getContractAddress({
    bytecode: concat(["0x3d604d80600a3d3981f3363d3d373d3d3d363d73", proxyLogic, "0x5af43d82803e903d91602b57fd5bf3", outer]),
    from: ENS_V2.verifiableFactory,
    opcode: "CREATE2",
    salt: outer,
  });
}

// ---------- Reading (what the buyer agent does; everything goes through the Universal Resolver) ----------

async function urResolve(name: string, data: Hex): Promise<{ result: Hex; resolver: Address } | null> {
  try {
    const [result, resolver] = await sepoliaClient.readContract({
      address: ENS_V2.universalResolver,
      abi: abis.universalResolver,
      functionName: "resolve",
      args: [dnsName(name), data],
    });
    return { result, resolver };
  } catch {
    return null;
  }
}

export async function getText(name: string, key: string): Promise<string | null> {
  const r = await urResolve(name, encodeFunctionData({ abi: abis.profile, functionName: "text", args: [namehash(name), key] }));
  if (!r) return null;
  const [v] = decodeAbiParameters([{ type: "string" }], r.result);
  return v || null;
}

export async function getAddr(name: string): Promise<Address | null> {
  const r = await urResolve(name, encodeFunctionData({ abi: abis.profile, functionName: "addr", args: [namehash(name)] }));
  if (!r) return null;
  const [v] = decodeAbiParameters([{ type: "address" }], r.result);
  return v === "0x0000000000000000000000000000000000000000" ? null : v;
}

export async function getData(name: string, key: string): Promise<Hex | null> {
  const r = await urResolve(name, encodeFunctionData({ abi: abis.profile, functionName: "data", args: [namehash(name), key] }));
  if (!r) return null;
  const [v] = decodeAbiParameters([{ type: "bytes" }], r.result);
  return v === "0x" ? null : v;
}

export async function getResolverAddress(name: string): Promise<Address | null> {
  const r = await urResolve(name, encodeFunctionData({ abi: abis.profile, functionName: "addr", args: [namehash(name)] }));
  return r?.resolver ?? null;
}

export const textOrJson = (s: string | null) => {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};

export { hexToString };
