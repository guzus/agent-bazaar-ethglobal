import { quote, toUnits, fromUnits } from "../lib/uniswap";

const out = await quote("ETH", "USDC", toUnits("ETH", 0.001));
console.log("0.001 ETH ->", fromUnits("USDC", out), "USDC");
const back = await quote("USDC", "ETH", toUnits("USDC", 10));
console.log("10 USDC ->", fromUnits("ETH", back), "ETH");
