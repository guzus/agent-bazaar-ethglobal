// Run one trader episode from the command line (same code path as the web trigger), printing each step.
//   npx tsx scripts/run-episode.ts [normal|stress]
import "./env";
import { runEpisode, type Step } from "../lib/episode";

const mode = process.argv[2] === "stress" ? "stress" : "normal";
let n = 0;
const t0 = Date.now();
await runEpisode(mode, (s: Omit<Step, "id" | "at">) => {
  n++;
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s.status.toUpperCase().padEnd(7)} ${s.phase.padEnd(8)} ${s.title}`);
  for (const l of s.links ?? []) console.log(`           ${l.label}: ${l.url}`);
  if (s.status !== "ok" && s.detail) console.log("           " + JSON.stringify(s.detail).slice(0, 400));
}).catch((e) => console.log("EPISODE ERROR:", e?.message ?? e));
console.log(`done: ${n} steps in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
setTimeout(() => process.exit(0), 20_000); // let the trader's agent-status write land
