// A seller agent's paid endpoint. Unpaid request -> HTTP 402 with x402 payment requirements.
// Paid request (X-PAYMENT) -> verify the EIP-3009 authorization, settle it on Sepolia, return the live signal.
import { NextResponse, after } from "next/server";
import { sellerProfile, sellerKey, produce, setDelegatedText } from "@/lib/seller";
import { requirements, verifyPayment, settlePayment, unb64, b64, type PaymentPayload, type SettleResponse } from "@/lib/x402";
import { withLock } from "@/lib/mutex";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ label: string }> }) {
  const { label } = await ctx.params;
  const profile = await sellerProfile(label).catch(() => null);
  if (!profile) return NextResponse.json({ error: `no agent ${label} in ENS` }, { status: 404 });

  const reqs = requirements({
    amountAtomic: profile.priceAtomic,
    payTo: profile.payTo,
    resource: new URL(req.url).pathname,
    description: `${profile.spec.title} from ${profile.name}`,
  });

  const header = req.headers.get("x-payment");
  if (!header) {
    return NextResponse.json({ x402Version: 1, error: "X-PAYMENT header is required", accepts: [reqs] }, { status: 402 });
  }

  let payment: PaymentPayload;
  try {
    payment = unb64<PaymentPayload>(header);
  } catch {
    return NextResponse.json({ x402Version: 1, error: "malformed X-PAYMENT", accepts: [reqs] }, { status: 402 });
  }
  const invalid = await verifyPayment(payment, reqs);
  if (invalid) return NextResponse.json({ x402Version: 1, error: invalid, accepts: [reqs] }, { status: 402 });

  const key = sellerKey(profile.spec);
  const settle: SettleResponse = await withLock(key, () => settlePayment(key, payment)).catch((e): SettleResponse => ({ success: false, network: reqs.network, errorReason: String(e?.shortMessage ?? e?.message ?? e) }));
  if (!settle.success) return NextResponse.json({ x402Version: 1, error: `settlement failed: ${settle.errorReason}`, accepts: [reqs] }, { status: 402 });

  const signal = await produce(profile.spec);

  // After answering, the agent updates its own delegated `agent-status` record (Enhanced Access Control).
  if (profile.resolver) {
    const resolver = profile.resolver;
    after(async () => {
      const status = { lastSaleAt: new Date().toISOString(), lastCall: signal.direction, lastPaymentTx: settle.transaction };
      await setDelegatedText(profile.spec, resolver, "agent-status", JSON.stringify(status)).catch((e) => console.error("agent-status update failed", e?.shortMessage ?? e));
    });
  }

  return NextResponse.json(
    { seller: profile.name, signal, payment: settle },
    { status: 200, headers: { "x-payment-response": b64(settle) } },
  );
}
