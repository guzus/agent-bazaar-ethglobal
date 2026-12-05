// Read-only: live SaucerSwap v1 quotes on Hedera testnet.
import { quoteHedera } from "../../lib/hedera";

console.log("1 HBAR ->", await quoteHedera("HBAR", "SAUCE", 1), "SAUCE");
console.log("5 HBAR ->", await quoteHedera("HBAR", "USDC", 5), "USDC");
console.log("100 SAUCE ->", await quoteHedera("SAUCE", "HBAR", 100), "HBAR");
