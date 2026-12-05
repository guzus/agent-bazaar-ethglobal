// The trader's decision audit trail, read back from the Hedera mirror node. The topic id comes from ENS.
import { NextResponse } from "next/server";
import { getText } from "@/lib/ens";
import { NAMESPACE, TRADER } from "@/lib/agents";
import { readAudit, HASHSCAN } from "@/lib/hedera";

export const dynamic = "force-dynamic";

export async function GET() {
  const rec = await getText(`${TRADER.label}.${NAMESPACE}`, "agent-audit[hcs]").catch(() => null);
  const topicId = rec?.split(":").pop();
  if (!topicId) return NextResponse.json({ topicId: null, messages: [] });
  return NextResponse.json({ topicId, hashscan: `${HASHSCAN}/topic/${topicId}`, messages: await readAudit(topicId, 30) });
}
