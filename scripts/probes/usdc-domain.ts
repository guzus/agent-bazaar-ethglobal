import { parseAbi } from "viem";
import { sepoliaClient } from "../../lib/chains";
const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const abi = parseAbi(["function name() view returns (string)","function version() view returns (string)","function DOMAIN_SEPARATOR() view returns (bytes32)","function TRANSFER_WITH_AUTHORIZATION_TYPEHASH() view returns (bytes32)"]);
for (const f of ["name","version","DOMAIN_SEPARATOR","TRANSFER_WITH_AUTHORIZATION_TYPEHASH"] as const) {
  try { console.log(f, await sepoliaClient.readContract({ address: USDC, abi, functionName: f })); } catch (e) { console.log(f, "ERR", (e as Error).message.slice(0,80)); }
}
