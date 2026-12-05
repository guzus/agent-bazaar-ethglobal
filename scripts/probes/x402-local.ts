// Live x402 purchase against a locally running server (seller config read from ENS, payment settled on Sepolia).
//   npx tsx scripts/probes/x402-local.ts http://localhost:3020/api/agents/signal/signal
import "../env";
import { requireKey, txUrl } from "../../lib/chains";
import { signPayment, b64, unb64, type PaymentRequirements, type SettleResponse } from "../../lib/x402";

const url = process.argv[2] ?? "http://localhost:3020/api/agents/signal/signal";
const first = await fetch(url);
console.log("unpaid:", first.status);
const body = (await first.json()) as { accepts?: PaymentRequirements[]; error?: string };
console.log(JSON.stringify(body));
if (first.status !== 402 || !body.accepts?.[0]) process.exit(1);
const payment = await signPayment(requireKey("BUYER_KEY"), body.accepts[0]);
const t = Date.now();
const paid = await fetch(url, { headers: { "x-payment": b64(payment) } });
const out = await paid.json();
console.log("paid:", paid.status, `${Date.now() - t} ms`);
console.log(JSON.stringify(out.signal ?? out));
const hdr = paid.headers.get("x-payment-response");
if (hdr) {
  const s = unb64<SettleResponse>(hdr);
  console.log("settlement:", s.success, s.transaction && txUrl(s.transaction));
}
