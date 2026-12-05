// Read-only probe: resolve a known ENSv2 Sepolia test name through the Universal Resolver, check availability.
import { getAddr, getText, erc7930, decodeErc7930List, ENS_V2, abis, agentRegistrationKey } from "../../lib/ens";
import { sepoliaClient } from "../../lib/chains";

console.log("ur.integration-tests.eth addr:", await getAddr("ur.integration-tests.eth"));
console.log("ur.integration-tests.eth description:", await getText("ur.integration-tests.eth", "description"));
const avail = await sepoliaClient.readContract({ address: ENS_V2.ethRegistrar, abi: abis.registrar, functionName: "isAvailable", args: ["agentbazaar"] }).catch((e) => "ERR " + (e as Error).message.slice(0, 80));
console.log("agentbazaar available:", avail);
const pp = erc7930(11155111, "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
console.log("erc7930 usdc:", pp, decodeErc7930List(pp));
console.log("ENSIP-25 key:", agentRegistrationKey(42));
