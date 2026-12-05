# Critical-path probes (2026-12-05, KST afternoon)

Read-only probes against live testnets (eth_call, eth_simulateV1, mirror node). Tags: **chain** = read
on-chain, **sim** = passed a dry run on real chain state, **docs** = documentation only.
Probe scripts live in `scripts/probes/`.

## Verdicts

| Piece | Verdict | Evidence |
|---|---|---|
| ENS v1 subnames on Sepolia | **cut** | chain: the v1 ETHRegistrarController is no longer an authorized controller on the BaseRegistrar; new v1 `.eth` registrations revert |
| ENSv2 on Sepolia | **go** | chain: Universal Resolver `0xeEeE…EeEe` reports `isENSv2() = true`; root registry `0xb458…c43f` -> `.eth` registry `0xd4eb…a8b4`. sim: register 2LD, UserRegistry subtree, per-agent PermissionedResolver, text/addr/data records, resolve via Universal Resolver |
| ENSv2 Enhanced Access Control | **go** | sim: owner grants an agent the setter role for one text key (`grantSetterRoles`); the agent's write to that key succeeds, its write to `agent-context` reverts. Roles are per resolver instance, so each agent gets its own resolver |
| ERC-8004 registry link (ENSIP-25) | **go** | chain: IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e` on Sepolia (v2.0.0) |
| Uniswap swap on Sepolia | **go** | chain: v3 WETH/USDC 0.05% pool `0x3289…EfF1` (~101 WETH / 54M USDC); live QuoterV2 quote 0.001 ETH -> 46.75 USDC; sim: SwapRouter02 buy and sell-back |
| Uniswap Trading API | optional | needs an API key from developers.uniswap.org (human sign-in); direct contracts used instead |
| SaucerSwap on Hedera testnet | **go** | chain: v1 WHBAR/SAUCE pair `0xfE7C…bfb3` (~76k WHBAR / 4.25M SAUCE); `getAmountsOut` 1 HBAR -> 55.59 SAUCE; sim: `swapExactETHForTokens` via hashio |
| HCS audit topic | **go** (docs + chain precedent) | HCS only through the SDK (no EVM system contract); an ECDSA alias account can pay for topic create/submit |
| x402 payment asset | **go** | chain: Circle Sepolia USDC supports EIP-3009 (`name` "USDC", `version` "2") |

## Faucets

| Need | Source | Human? |
|---|---|---|
| Sepolia ETH | ethglobal.com/faucet, Google Cloud faucet, pk910 PoW, Alchemy, QuickNode | **yes**: all need login, captcha or mainnet balance |
| Sepolia USDC (x402 payments) | Uniswap swap ETH -> USDC | no (the agent buys it) |
| ENS registration fee | Sepolia MockUSDC `0x240b…14aa` has a public `mint` | no |
| Hedera testnet HBAR | portal.hedera.com/faucet (EVM address, 100 HBAR / 24h) | yes (no login per docs; likely captcha) |

## Gotchas recorded
- ENSv2 resolver setters take the DNS-encoded name, not a namehash; reads go through the Universal Resolver.
- ENSIP-31 `payment-preference` and ENSIP-28 are *data* records (bytes), read with `data(bytes32,string)`.
- SwapRouter02's struct has no deadline: wrap in `multicall(deadline, ...)`. QuoterV2 is not `view`.
- Testnet prices are arbitrary; slippage limits come from the live quote, never a real-world price.
- Hedera JSON-RPC: `msg.value` is in weibar (18 decimals), contracts see tinybar (8). Use the WHBAR *token*
  `0x…3ad2` in the path, not the WHBAR contract `0x…3ad1`. Hedera charges ~80% of the gas limit.

## Live results (testnet transactions)
- 15:35 KST: HCS audit topic created by the trader's alias account 0.0.11741077: topic
  [0.0.11741090](https://hashscan.io/testnet/topic/0.0.11741090), message #1 written.
- 15:37 KST: SaucerSwap v1 swap, 1 HBAR -> ~2.48 USDC (0.0.5449):
  [0xba02f9ce…c113](https://hashscan.io/testnet/transaction/0xba02f9cec03c58903d8ee83b7121604f5eb30d24591f52e81e0ec4425599c113).
  Gas ~1.6 HBAR (first token auto-association); policy per-trade caps sized to the 10 HBAR faucet drip.
- 15:41 KST: Uniswap v3 swap on Sepolia (SwapRouter02 multicall + exactInputSingle), trader buys working capital:
  0.001 ETH -> 46.77 USDC,
  [0x9e8b3ae5…efe82](https://sepolia.etherscan.io/tx/0x9e8b3ae53b3b3977fac768c0c008317f3b8ab72c1e17bbc70d456594b99efe82).
- 15:40 KST onward: ENSv2 setup of agentbazaar.eth on Sepolia (see docs/DEPLOYMENTS.md).
