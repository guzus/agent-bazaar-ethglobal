// Give the trader working capital in USDC (for x402 payments and the ETH/USDC book) by buying it on Uniswap.
//   npx tsx scripts/bootstrap-trader.ts [ethAmount=0.001]
import "./env";
import { erc20Abi, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { requireKey, sepoliaClient, txUrl } from "../lib/chains";
import { swap, UNISWAP_SEPOLIA } from "../lib/uniswap";
import { TRADER } from "../lib/agents";

const key = requireKey(TRADER.keyEnv);
const me = privateKeyToAccount(key).address;
const usdc = async () => Number(formatUnits(await sepoliaClient.readContract({ address: UNISWAP_SEPOLIA.USDC, abi: erc20Abi, functionName: "balanceOf", args: [me] }), 6));
console.log(`trader ${me}: ${Number(await sepoliaClient.getBalance({ address: me })) / 1e18} ETH, ${await usdc()} USDC`);
const amt = Number(process.argv[2] ?? "0.001");
const r = await swap(key, "ETH", "USDC", amt);
console.log(`swapped ${r.amountIn} -> ~${r.quotedOut}: ${txUrl(r.txHash)}`);
console.log(`now ${await usdc()} USDC`);
