# Uniswap developer feedback

From building Agent Bazaar at ETHGlobal Agentic Markets (Dec 2026). Our trader agent swaps ETH/USDC on Uniswap v3
on Ethereum Sepolia through SwapRouter02, sized by an LLM and checked by code guardrails before signing.
Integration code: [`lib/uniswap.ts`](lib/uniswap.ts).

## What worked well
- **Sepolia liquidity is real.** The WETH/USDC 0.05% pool (`0x3289680dD4d6C10bb19b899729cda5eEF58AEfF1`) holds about
  101 WETH and 54M USDC, so an agent can trade both directions without us seeding a pool. Every fee tier exists.
- **Deployment tables are complete.** v3 and v4 addresses for Sepolia and Unichain Sepolia were all listed, and every
  one we checked with `eth_getCode` had code.
- **SwapRouter02 wraps native ETH for you.** Sending `msg.value` with `tokenIn = WETH` saves the agent a wrap and an
  approve, which matters when each step is a separate decision an agent has to get right.
- **Quoter before swap** is a natural fit for an agent: quote, apply slippage from the live quote, then execute.

## Friction we hit
1. **SwapRouter02 has no `deadline` in its params struct**, unlike the original SwapRouter that most tutorials and
   LLM training data show. Agents (and coding assistants) write the old struct first. You have to know to wrap the call
   in `multicall(uint256 deadline, bytes[] data)`. A one-line callout on the SwapRouter02 page would save time.
2. **QuoterV2 is not `view`.** `readContract` fails; you must `eth_call`/`simulateContract` it. Easy once known, but the
   ABI name "quoter" suggests a view function. Worth a note in the quoting guide.
3. **Selling back to native ETH needs a two-call recipe**: swap to `ADDRESS_THIS` (`0x…0002`) and then
   `unwrapWETH9`. The sentinel address is hard to discover from the docs.
4. **Trading API on testnets needs a key with no sandbox.** Unauthenticated `/v1/quote` returns 401 for Sepolia and
   Unichain Sepolia. For a hackathon agent that only touches testnets, a keyless, rate-limited testnet tier (or a
   documented demo key) would let us use the API instead of hand-encoding router calls.
5. **Testnet prices are arbitrary and differ wildly between pools** (Sepolia v3 ~46.7k USDC/ETH, Unichain Sepolia v4
   ~3.9k). Fine, but a note in the docs would stop people from setting slippage from a real-world price, which reverts.
6. **Docs moved** (docs.uniswap.org now redirects to developers.uniswap.org). Some deep links in third-party guides and
   in LLM answers point at old paths.

## Ideas
- An official "agent quickstart": one page with a viem snippet for quote -> exactInputSingle -> sell back to ETH,
  including the multicall deadline and the ADDRESS_THIS sentinel.
- Machine-readable deployments (JSON per chain) so agents can resolve router/quoter addresses at runtime.
