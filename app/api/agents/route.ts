// Live ENS view of the bazaar (resolved on each request, cached briefly).
import { NextResponse } from "next/server";
import { discover } from "@/lib/discovery";
import { NAMESPACE } from "@/lib/agents";

export const dynamic = "force-dynamic";
let cache: { at: number; data: unknown } | null = null;

export async function GET() {
  if (!cache || Date.now() - cache.at > 20_000) {
    try {
      cache = { at: Date.now(), data: await discover(NAMESPACE) };
    } catch (e: any) {
      return NextResponse.json({ error: String(e?.shortMessage ?? e?.message ?? e) }, { status: 502 });
    }
  }
  return NextResponse.json(cache.data);
}
