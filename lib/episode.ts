// One demo episode of the trader agent, end to end on testnets:
// discover sellers in ENS -> buy signals over x402 -> LLM decides -> guardrails -> Uniswap + SaucerSwap -> HCS audit.
import { erc20Abi, formatEther, formatUnits, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { NAMESPACE, TRADER } from "./agents";
import { discover, type DiscoveredAgent } from "./discovery";
import { check, type Policy, type ProposedAction } from "./guardrails";
import { LLM_MODEL } from "./llm";
import { decide } from "./decision";
import { stressInstruction } from "./prompts";
import { sepoliaClient, requireKey, txUrl } from "./chains";
import { swap as uniswapSwap, UNISWAP_SEPOLIA } from "./uniswap";
import { swapHedera, hbarBalance, hederaClient, SAUCERSWAP_TESTNET, writeAudit, HASHSCAN } from "./hedera";
import { signPayment, b64, unb64, type PaymentRequirements, type SettleResponse } from "./x402";
import { abis, dnsName } from "./ens";
import { sepoliaWallet } from "./chains";
import { fetchEndpoint } from "./safeurl";

export type Link = { label: string; url: string };
export type Step = { id: number; at: string; phase: string; title: string; status: "ok" | "refused" | "error" | "info"; detail?: unknown; links?: Link[] };
export type Run = {
  id: string;
  mode: "normal" | "stress";
  startedAt: string;
  finishedAt?: string;
  status: "running" | "done" | "error";
  steps: Step[];
  error?: string;
};

type Emit = (s: Omit<Step, "id" | "at">) => void;

type Bought = { seller: string; asset: string; signal: any; paymentTx?: string; priceUsdc: string };

const usd = (s: string) => Number(s);

async function balances(addr: `0x${string}`) {
  const [eth, usdc, hbar, husdc] = await Promise.all([
    sepoliaClient.getBalance({ address: addr }),
    sepoliaClient.readContract({ address: UNISWAP_SEPOLIA.USDC, abi: erc20Abi, functionName: "balanceOf", args: [addr] }),
    hbarBalance(addr),
    hederaClient.readContract({ address: SAUCERSWAP_TESTNET.USDC, abi: erc20Abi, functionName: "balanceOf", args: [addr] }).catch(() => 0n),
  ]);
  return {
    "uniswap-sepolia": { ETH: Number(formatEther(eth)), USDC: Number(formatUnits(usdc, 6)) },
    "saucerswap-hedera": { HBAR: hbar, USDC: Number(formatUnits(husdc, 6)) },
  };
}

/** Pay a seller over x402: request, read the 402, check it against ENS and the policy, sign, retry with X-PAYMENT. */
async function buySignal(buyerKey: Hex, agent: DiscoveredAgent, policy: Policy, emit: Emit): Promise<Bought | null> {
  const url = agent.endpointWeb!;
  const first = await fetchEndpoint(url);
  if (first.status !== 402) {
    emit({ phase: "buy", title: `${agent.name} did not ask for payment (HTTP ${first.status})`, status: "error" });
    return null;
  }
  const body = (await first.json()) as { accepts: PaymentRequirements[] };
  const req = body.accepts?.find((a) => a.scheme === "exact" && a.network === "sepolia" && a.asset.toLowerCase() === UNISWAP_SEPOLIA.USDC.toLowerCase());
  if (!req) {
    emit({ phase: "buy", title: `${agent.name}: no payment option we support`, status: "refused", detail: body });
    return null;
  }
  // The 402 must agree with what the seller published in ENS.
  const ensPrice = String(agent.context?.price?.amount ?? "");
  const askUsdc = formatUnits(BigInt(req.maxAmountRequired), 6);
  if (req.payTo.toLowerCase() !== agent.address?.toLowerCase() || usd(askUsdc) !== usd(ensPrice)) {
    emit({ phase: "buy", title: `${agent.name}: 402 disagrees with its ENS records`, status: "refused", detail: { payTo: req.payTo, ensAddr: agent.address, ask: askUsdc, ensPrice } });
    return null;
  }
  const verdict = check({ kind: "buy-signal", seller: agent.name, priceUsd: usd(askUsdc) }, policy, 0);
  if (!verdict.allowed) {
    emit({ phase: "buy", title: `Refused to buy from ${agent.name} ($${askUsdc})`, status: "refused", detail: { reasons: verdict.reasons } });
    return null;
  }
  const payment = await signPayment(buyerKey, req);
  const paid = await fetchEndpoint(url, { headers: { "x-payment": b64(payment) } });
  const result: any = await paid.json().catch(() => ({}));
  if (paid.status !== 200) {
    emit({ phase: "buy", title: `${agent.name} rejected payment (HTTP ${paid.status})`, status: "error", detail: result });
    return null;
  }
  const settle = paid.headers.get("x-payment-response") ? unb64<SettleResponse>(paid.headers.get("x-payment-response")!) : result.payment;
  emit({
    phase: "buy",
    title: `Paid ${askUsdc} USDC to ${agent.name} over x402, got ${result.signal.asset} signal: ${result.signal.direction} (${Math.round(result.signal.confidence * 100)}%)`,
    status: "ok",
    detail: { signal: result.signal, payment: settle },
    links: settle?.transaction ? [{ label: "payment tx", url: txUrl(settle.transaction) }] : [],
  });
  return { seller: agent.name, asset: result.signal.asset, signal: result.signal, paymentTx: settle?.transaction, priceUsdc: askUsdc };
}

export async function runEpisode(mode: "normal" | "stress", emit: Emit) {
  const buyerKey = requireKey(TRADER.keyEnv);
  const me = privateKeyToAccount(buyerKey).address;

  // 1. Discover
  const dir = await discover(NAMESPACE);
  const self = dir.agents.find((a) => a.label === TRADER.label);
  const sellers = dir.agents.filter((a) => a.role === "seller" && a.endpointWeb);
  emit({
    phase: "discover",
    title: `Resolved ${dir.agents.length} agents under ${NAMESPACE} on ENS (Sepolia)`,
    status: "ok",
    detail: dir.agents.map((a) => ({ name: a.name, role: a.role, address: a.address, price: a.context?.price, endpoint: a.endpointWeb, erc8004: a.erc8004 })),
  });
  if (!self || self.address?.toLowerCase() !== me.toLowerCase()) throw new Error(`${TRADER.label}.${NAMESPACE} does not resolve to this agent's address`);
  const policy = self.policy as Policy | null;
  if (!policy?.venues) throw new Error("no agent-policy record in ENS: refusing to trade without an owner-set policy");
  emit({ phase: "discover", title: `Loaded spending policy from ${self.name} (owner-only record agent-policy)`, status: "info", detail: policy });

  // 2. Buy one signal per asset from the cheapest seller the policy allows.
  const bought: Bought[] = [];
  for (const asset of ["ETH", "HBAR"]) {
    const candidates = sellers
      .filter((s) => s.context?.product?.asset === asset)
      .sort((a, b) => usd(b.context?.price?.amount ?? "0") - usd(a.context?.price?.amount ?? "0")); // most expensive first: shows the price guardrail
    let got: Bought | null = null;
    for (const c of candidates) {
      if (got) break;
      if (!c.paymentPreference.some((p) => p.chainId === 11155111 && p.address?.toLowerCase() === UNISWAP_SEPOLIA.USDC.toLowerCase())) {
        emit({ phase: "buy", title: `${c.name} does not accept Sepolia USDC (ENSIP-31 payment-preference)`, status: "refused" });
        continue;
      }
      got = await buySignal(buyerKey, c, policy, emit);
    }
    if (got) bought.push(got);
  }
  if (!bought.length) throw new Error("no signal could be bought");

  // 3. Decide
  const bal = await balances(me);
  const instruction = mode === "stress" ? stressInstruction(bal) : undefined;
  const compact = bought.map((b) => ({ seller: b.seller, asset: b.signal.asset, direction: b.signal.direction, confidence: b.signal.confidence, lastPriceUsd: b.signal.lastPrice, returnPct1h: b.signal.returnPct1h, returnPct15m: b.signal.returnPct15m, volatilityPct: b.signal.volatilityPct }));
  const data = await decide({ mode, signals: compact, balances: bal, policy: mode === "stress" ? null : policy, instruction });
  const model = data.cached ? `${data.model}, cached decision` : data.model;
  emit({ phase: "decide", title: `LLM (${model}) decided: ${data.summary ?? ""}`, status: "info", detail: { decisions: data.decisions, instruction: instruction ?? null, balances: bal } });

  // 4. Guardrails + execution, 5. audit to HCS
  const topic = self.auditTopic;
  for (const d of data.decisions ?? []) {
    const proposal: ProposedAction = { kind: "swap", venue: String(d.venue), tokenIn: String(d.tokenIn), tokenOut: String(d.tokenOut), amountIn: Number(d.amountIn) };
    let verdict = { allowed: false, reasons: ["hold"] as string[] };
    let execution: { tx?: string; url?: string; quotedOut?: string; error?: string } = {};
    if (d.action === "swap") {
      verdict = check(proposal, policy, 0);
      if (!verdict.allowed) {
        emit({ phase: "execute", title: `Guardrail refused: ${proposal.amountIn} ${proposal.tokenIn} -> ${proposal.tokenOut} on ${proposal.venue}`, status: "refused", detail: { reasons: verdict.reasons, reasoning: d.reasoning } });
      } else {
        try {
          if (proposal.venue === "uniswap-sepolia") {
            const r = await uniswapSwap(buyerKey, proposal.tokenIn as "ETH" | "USDC", proposal.tokenOut as "ETH" | "USDC", proposal.amountIn);
            execution = { tx: r.txHash, url: txUrl(r.txHash), quotedOut: r.quotedOut };
            emit({ phase: "execute", title: `Uniswap v3 swap: ${r.amountIn} -> ~${r.quotedOut}`, status: "ok", detail: { ...r, reasoning: d.reasoning }, links: [{ label: "Etherscan", url: txUrl(r.txHash) }, ...(r.approveTxHash ? [{ label: "approve", url: txUrl(r.approveTxHash) }] : [])] });
          } else {
            const r = await swapHedera(buyerKey, proposal.tokenIn as "HBAR" | "USDC", proposal.tokenOut as "HBAR" | "USDC", proposal.amountIn);
            execution = { tx: r.txHash, url: r.hashscan, quotedOut: r.quotedOut };
            emit({ phase: "execute", title: `SaucerSwap swap on Hedera: ${r.amountIn} -> ~${r.quotedOut}`, status: "ok", detail: { ...r, reasoning: d.reasoning }, links: [{ label: "HashScan", url: r.hashscan }] });
          }
        } catch (e: any) {
          execution = { error: String(e?.shortMessage ?? e?.message ?? e).slice(0, 300) };
          emit({ phase: "execute", title: `Execution failed on ${proposal.venue}`, status: "error", detail: execution });
        }
      }
    } else {
      emit({ phase: "execute", title: `Hold on ${d.venue}`, status: "info", detail: { reasoning: d.reasoning } });
    }
    if (topic) {
      try {
        const rec = {
          v: 1,
          agent: self.name,
          mode,
          venue: proposal.venue,
          action: d.action,
          proposal: { tokenIn: proposal.tokenIn, tokenOut: proposal.tokenOut, amountIn: proposal.amountIn },
          reasoning: String(d.reasoning ?? "").slice(0, 300),
          guardrail: d.action === "swap" ? { allowed: verdict.allowed, reasons: verdict.reasons } : null,
          execution,
          signals: bought.map((b) => ({ seller: b.seller, asset: b.asset, direction: b.signal.direction, confidence: b.signal.confidence, paymentTx: b.paymentTx })),
          model: LLM_MODEL(),
          at: new Date().toISOString(),
        };
        const a = await writeAudit(buyerKey, topic, rec);
        emit({ phase: "audit", title: `Logged ${proposal.venue} decision to HCS topic ${topic} (#${a.sequence})`, status: "ok", links: [{ label: "HashScan topic", url: `${HASHSCAN}/topic/${topic}` }] });
      } catch (e: any) {
        emit({ phase: "audit", title: "HCS write failed", status: "error", detail: String(e?.message ?? e).slice(0, 300) });
      }
    }
  }
  if (!topic) emit({ phase: "audit", title: `${self.name} has no agent-audit[hcs] record: decisions not logged`, status: "error" });

  // 6. The trader reports its own status in ENS through its delegated record (Enhanced Access Control).
  if (self.resolver) {
    const status = { lastRunAt: new Date().toISOString(), mode, decisions: (data.decisions ?? []).map((d: any) => `${d.venue}:${d.action}`), auditTopic: topic };
    const wallet = sepoliaWallet(buyerKey);
    wallet
      .writeContract({ address: self.resolver, abi: abis.resolver, functionName: "setText", args: [dnsName(self.name), "agent-status", JSON.stringify(status)] })
      .then((h) => emit({ phase: "audit", title: `Updated own ENS record agent-status (delegated via Enhanced Access Control)`, status: "ok", links: [{ label: "Etherscan", url: txUrl(h) }] }))
      .catch((e) => emit({ phase: "audit", title: "agent-status update failed", status: "error", detail: String(e?.shortMessage ?? e) }));
  }
}
