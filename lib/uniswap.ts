// Uniswap v3 on Ethereum Sepolia: quote with QuoterV2, swap with SwapRouter02.
// Addresses from developers.uniswap.org (v3 Ethereum deployments), verified on-chain with eth_getCode.
import { encodeFunctionData, erc20Abi, formatUnits, parseAbi, type Address, type Hex } from "viem";
import { sepoliaClient, sepoliaWallet } from "./chains";

export const UNISWAP_SEPOLIA = {
  swapRouter02: "0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E" as Address,
  quoterV2: "0xEd1f6473345F45b75F8179591dd5bA1888cf2FB3" as Address,
  factory: "0x0227628f3F023bb0B980b67D528571c95c6DaC1c" as Address,
  WETH: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14" as Address,
  USDC: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address, // Circle test USDC, 6 decimals
  fee: 500, // WETH/USDC 0.05% pool 0x3289680dD4d6C10bb19b899729cda5eEF58AEfF1
};

const DECIMALS: Record<string, number> = { ETH: 18, WETH: 18, USDC: 6 };
const ADDRESS: Record<string, Address> = { ETH: UNISWAP_SEPOLIA.WETH, WETH: UNISWAP_SEPOLIA.WETH, USDC: UNISWAP_SEPOLIA.USDC };
const ADDRESS_THIS = "0x0000000000000000000000000000000000000002" as Address; // SwapRouter02 sentinel: keep output in router

const quoterAbi = parseAbi([
  "function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut,uint160 sqrtPriceX96After,uint32 initializedTicksCrossed,uint256 gasEstimate)",
]);
const routerAbi = parseAbi([
  "function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96) params) payable returns (uint256 amountOut)",
  "function multicall(uint256 deadline, bytes[] data) payable returns (bytes[] results)",
  "function unwrapWETH9(uint256 amountMinimum, address recipient) payable",
]);

export function toUnits(symbol: string, amount: number): bigint {
  const d = DECIMALS[symbol];
  if (d === undefined) throw new Error(`unknown token ${symbol}`);
  return BigInt(Math.round(amount * 10 ** Math.min(d, 9))) * 10n ** BigInt(Math.max(d - 9, 0));
}
export const fromUnits = (symbol: string, v: bigint) => Number(formatUnits(v, DECIMALS[symbol]));

/** QuoterV2.quoteExactInputSingle via eth_call (it is not a view function). */
export async function quote(tokenIn: string, tokenOut: string, amountIn: bigint): Promise<bigint> {
  const { result } = await sepoliaClient.simulateContract({
    address: UNISWAP_SEPOLIA.quoterV2,
    abi: quoterAbi,
    functionName: "quoteExactInputSingle",
    args: [{ tokenIn: ADDRESS[tokenIn], tokenOut: ADDRESS[tokenOut], amountIn, fee: UNISWAP_SEPOLIA.fee, sqrtPriceLimitX96: 0n }],
  });
  return result[0];
}

export type SwapResult = { txHash: Hex; approveTxHash?: Hex; amountIn: string; quotedOut: string; minOut: string; tokenIn: string; tokenOut: string };

/**
 * Swap on SwapRouter02, wrapped in multicall(deadline, ...) because SwapRouter02's struct has no deadline.
 *  - ETH -> USDC: send native ETH as msg.value; the router wraps it to WETH.
 *  - USDC -> ETH: approve USDC, swap to WETH held by the router (ADDRESS_THIS), then unwrapWETH9 to the agent.
 */
export async function swap(privateKey: Hex, tokenIn: "ETH" | "USDC", tokenOut: "ETH" | "USDC", amount: number, slippageBps = 100): Promise<SwapResult> {
  const wallet = sepoliaWallet(privateKey);
  const me = wallet.account.address;
  const amountIn = toUnits(tokenIn, amount);
  const quotedOut = await quote(tokenIn, tokenOut, amountIn);
  const minOut = (quotedOut * BigInt(10_000 - slippageBps)) / 10_000n;
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  let approveTxHash: Hex | undefined;
  let calls: Hex[];
  let value = 0n;

  if (tokenIn === "ETH") {
    value = amountIn;
    calls = [
      encodeFunctionData({
        abi: routerAbi,
        functionName: "exactInputSingle",
        args: [{ tokenIn: UNISWAP_SEPOLIA.WETH, tokenOut: ADDRESS[tokenOut], fee: UNISWAP_SEPOLIA.fee, recipient: me, amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }],
      }),
    ];
  } else {
    const allowance = await sepoliaClient.readContract({ address: ADDRESS[tokenIn], abi: erc20Abi, functionName: "allowance", args: [me, UNISWAP_SEPOLIA.swapRouter02] });
    if (allowance < amountIn) {
      approveTxHash = await wallet.writeContract({ address: ADDRESS[tokenIn], abi: erc20Abi, functionName: "approve", args: [UNISWAP_SEPOLIA.swapRouter02, amountIn] });
      await sepoliaClient.waitForTransactionReceipt({ hash: approveTxHash });
    }
    calls = [
      encodeFunctionData({
        abi: routerAbi,
        functionName: "exactInputSingle",
        args: [{ tokenIn: ADDRESS[tokenIn], tokenOut: UNISWAP_SEPOLIA.WETH, fee: UNISWAP_SEPOLIA.fee, recipient: tokenOut === "ETH" ? ADDRESS_THIS : me, amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }],
      }),
      ...(tokenOut === "ETH" ? [encodeFunctionData({ abi: routerAbi, functionName: "unwrapWETH9", args: [minOut, me] })] : []),
    ];
  }

  const txHash = await wallet.writeContract({
    address: UNISWAP_SEPOLIA.swapRouter02,
    abi: routerAbi,
    functionName: "multicall",
    args: [deadline, calls],
    value,
  });
  const receipt = await sepoliaClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") throw new Error(`swap reverted: ${txHash}`);
  return {
    txHash,
    approveTxHash,
    tokenIn,
    tokenOut,
    amountIn: `${amount} ${tokenIn}`,
    quotedOut: `${fromUnits(tokenOut, quotedOut)} ${tokenOut}`,
    minOut: `${fromUnits(tokenOut, minOut)} ${tokenOut}`,
  };
}
