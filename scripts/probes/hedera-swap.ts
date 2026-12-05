// Live: swap a small amount of HBAR for USDC on SaucerSwap v1 (Hedera testnet) with the trader's key.
import "../env";
import { requireKey } from "../../lib/chains";
import { swapHedera, hbarBalance } from "../../lib/hedera";
import { privateKeyToAccount } from "viem/accounts";
const key = requireKey("BUYER_KEY");
const me = privateKeyToAccount(key).address;
console.log("before", await hbarBalance(me), "HBAR");
const r = await swapHedera(key, "HBAR", "USDC", Number(process.argv[2] ?? "1"));
console.log(r);
console.log("after", await hbarBalance(me), "HBAR");
