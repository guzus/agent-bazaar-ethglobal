// Checks the endpoint guard: public https passes, internal targets are refused.
import { fetchEndpoint } from "../../lib/safeurl";
for (const u of ["https://api.exchange.coinbase.com/products/ETH-USD/ticker", "http://example.com", "https://127.0.0.1/", "https://localhost/", "https://localtest.me/", "https://10.0.0.1.nip.io/"]) {
  try { const r = await fetchEndpoint(u); console.log("OK  ", u, r.status); } catch (e: any) { console.log("DENY", u, "-", e?.cause?.message ?? e.message); }
}
