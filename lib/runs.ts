// Run registry: one episode at a time, a cooldown between runs, persisted to data/runs.json.
import fs from "node:fs";
import { runEpisode, type Run, type Step } from "./episode";

const FILE = process.env.RUNS_FILE || "data/runs.json";
const COOLDOWN_MS = Number(process.env.RUN_COOLDOWN_MS || 90_000);
const MAX_RUNS_KEPT = 30;

const g = globalThis as unknown as { __runs?: Run[]; __lastStart?: number };
function load(): Run[] {
  if (!g.__runs) {
    try {
      g.__runs = JSON.parse(fs.readFileSync(FILE, "utf8"));
      for (const r of g.__runs!) if (r.status === "running") r.status = "error";
    } catch {
      g.__runs = [];
    }
  }
  return g.__runs!;
}
function persist() {
  try {
    fs.mkdirSync(FILE.split("/").slice(0, -1).join("/") || ".", { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(load().slice(0, MAX_RUNS_KEPT), null, 1));
  } catch (e) {
    console.error("persist runs failed", e);
  }
}

export const listRuns = () => load();
export const getRun = (id: string) => load().find((r) => r.id === id) ?? null;

export function startRun(mode: "normal" | "stress"): { run?: Run; error?: string; retryAfterSec?: number } {
  const runs = load();
  if (runs.some((r) => r.status === "running")) return { error: "an episode is already running", retryAfterSec: 30 };
  const since = Date.now() - (g.__lastStart ?? 0);
  if (since < COOLDOWN_MS) return { error: "cooling down between episodes", retryAfterSec: Math.ceil((COOLDOWN_MS - since) / 1000) };
  g.__lastStart = Date.now();
  const run: Run = { id: `run-${Date.now().toString(36)}`, mode, startedAt: new Date().toISOString(), status: "running", steps: [] };
  runs.unshift(run);
  runs.splice(MAX_RUNS_KEPT);
  persist();
  const emit = (s: Omit<Step, "id" | "at">) => {
    run.steps.push({ ...s, id: run.steps.length + 1, at: new Date().toISOString() });
    persist();
  };
  runEpisode(mode, emit)
    .then(() => {
      run.status = "done";
    })
    .catch((e) => {
      run.status = "error";
      run.error = String(e?.shortMessage ?? e?.message ?? e).slice(0, 400);
      emit({ phase: "error", title: run.error!, status: "error" });
    })
    .finally(() => {
      run.finishedAt = new Date().toISOString();
      persist();
    });
  return { run };
}
