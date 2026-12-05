// Trigger an episode (rate-limited) and list recent runs. Keys stay server-side.
import { NextResponse } from "next/server";
import { listRuns, startRun } from "@/lib/runs";

export const dynamic = "force-dynamic";

const hits = new Map<string, number[]>();
const PER_IP_PER_HOUR = Number(process.env.RUNS_PER_IP_PER_HOUR || 6);

export async function GET() {
  return NextResponse.json({ runs: listRuns().map((r) => ({ id: r.id, mode: r.mode, status: r.status, startedAt: r.startedAt, finishedAt: r.finishedAt, steps: r.steps.length })) });
}

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= PER_IP_PER_HOUR) return NextResponse.json({ error: "rate limited: try again later" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const mode = body?.mode === "stress" ? "stress" : "normal";
  const r = startRun(mode);
  if (r.error) return NextResponse.json({ error: r.error, retryAfterSec: r.retryAfterSec }, { status: 429 });
  recent.push(now);
  hits.set(ip, recent);
  return NextResponse.json({ id: r.run!.id }, { status: 202 });
}
