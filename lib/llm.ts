// Minimal OpenAI-style chat client for the decision step. Works with any compatible gateway.
// The model is chosen at call time from what the key allows (GET /models), skipping excluded providers,
// unless LLM_MODEL names one explicitly.
import { Agent, fetch as ufetch } from "undici";

// The deployed app reaches the LLM gateway through a relay whose TLS certificate comes from a private CA.
// LLM_CA_PEM (PEM text) is trusted for LLM calls only; every other request keeps the default trust store.
let llmDispatcher: Agent | undefined;
function dispatcher() {
  const pem = process.env.LLM_CA_PEM;
  if (!pem) return undefined;
  return (llmDispatcher ??= new Agent({ connect: { ca: pem.replace(/\\n/g, "\n") } }));
}
const llmFetch = (url: string, init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) =>
  ufetch(url, { ...init, dispatcher: dispatcher() });

const BASE = () => (process.env.LLM_BASE_URL || "").replace(/\/$/, "");
const KEY = () => process.env.LLM_API_KEY || "";
const EXCLUDE = () => (process.env.LLM_EXCLUDE_PREFIXES ?? "opencode/").split(",").map((s) => s.trim()).filter(Boolean);
const PREFER = () => (process.env.LLM_PREFER ?? "haiku,flash,mini,fast,small,sonnet").split(",").map((s) => s.trim()).filter(Boolean);

const excluded = (id: string) => EXCLUDE().some((p) => id.startsWith(p));

let picked: { id: string; at: number } | null = null;
let lastModel = "";
export const LLM_MODEL = () => lastModel || process.env.LLM_MODEL || "unresolved";

export async function pickModel(): Promise<string> {
  const explicit = process.env.LLM_MODEL;
  if (explicit && explicit !== "auto" && !excluded(explicit)) return explicit;
  if (picked && Date.now() - picked.at < 300_000) return picked.id;
  const res = await llmFetch(`${BASE()}/models`, { headers: { authorization: `Bearer ${KEY()}` } });
  if (!res.ok) throw new Error(`LLM /models HTTP ${res.status}`);
  const data: { id: string; api_kind?: string; resolves_to?: string[] }[] = ((await res.json()) as any)?.data ?? [];
  const usable = data.filter(
    (m) => (m.api_kind ?? "chat") === "chat" && !excluded(m.id) && !(m.id === "auto" && (m.resolves_to ?? []).every(excluded)),
  );
  const concrete = usable.filter((m) => m.id !== "auto");
  const pref = PREFER();
  const ranked = [...concrete].sort((a, b) => score(a.id, pref) - score(b.id, pref));
  const choice = ranked[0]?.id ?? usable.find((m) => m.id === "auto")?.id;
  if (!choice) throw new Error(`no usable LLM model on this key (excluded: ${EXCLUDE().join(", ")})`);
  picked = { id: choice, at: Date.now() };
  return choice;
}
function score(id: string, pref: string[]) {
  const i = pref.findIndex((p) => id.toLowerCase().includes(p));
  return i === -1 ? pref.length : i;
}

type Msg = { role: "system" | "user" | "assistant"; content: string };

async function complete(model: string, messages: Msg[], maxTokens: number) {
  const res = await llmFetch(`${BASE()}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY()}`, "content-type": "application/json" },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens }),
    signal: AbortSignal.timeout(90_000),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    picked = null;
    throw new Error(`LLM HTTP ${res.status}: ${body?.error?.message ?? "unknown"}`);
  }
  return { raw: String(body?.choices?.[0]?.message?.content ?? ""), model: String(body?.model ?? model) };
}

function extractJSON<T>(raw: string): T {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error(`no JSON object in reply: ${raw.slice(0, 160)}`);
  return JSON.parse(raw.slice(start, end + 1)) as T;
}

/** Ask for a JSON object; if the reply does not parse, show the model its error once and ask again. */
export async function chatJSON<T>(system: string, user: string, opts: { maxTokens?: number } = {}): Promise<{ data: T; raw: string; model: string }> {
  if (!BASE() || !KEY()) throw new Error("LLM not configured (LLM_BASE_URL / LLM_API_KEY)");
  const model = await pickModel();
  const messages: Msg[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  let last = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await complete(model, messages, opts.maxTokens ?? 1500);
    try {
      const data = extractJSON<T>(r.raw);
      lastModel = r.model;
      return { data, raw: r.raw, model: r.model };
    } catch (e: any) {
      last = e?.message ?? String(e);
      messages.push({ role: "assistant", content: r.raw }, { role: "user", content: `That was not valid JSON (${last}). Reply again with the complete JSON object only.` });
    }
  }
  throw new Error(`LLM returned invalid JSON twice: ${last}`);
}
