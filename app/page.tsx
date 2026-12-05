"use client";

import { useCallback, useEffect, useState } from "react";

type Link = { label: string; url: string };
type Step = { id: number; at: string; phase: string; title: string; status: "ok" | "refused" | "error" | "info"; detail?: unknown; links?: Link[] };
type Run = { id: string; mode: string; status: string; startedAt: string; finishedAt?: string; steps: Step[]; error?: string };
type Agent = {
  name: string;
  label: string;
  address: string | null;
  resolver: string | null;
  role: string;
  context: any;
  endpointWeb: string | null;
  endpointMcp: string | null;
  status: any;
  policy: any;
  auditTopic: string | null;
  paymentPreference: { chainId: number; address?: string }[];
  erc8004: { agentId: string; ensip25: boolean; ownerMatches: boolean; cardNamesEns: boolean } | null;
};
type AuditMessage = { sequence: number; consensusTimestamp: string; body: any; hashscan: string };
type Audit = { topicId: string | null; hashscan?: string; messages: AuditMessage[] };

const ETHERSCAN = "https://sepolia.etherscan.io";
const short = (a?: string | null) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");
const shortTime = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
};

function shortVenue(v?: string) {
  if (!v) return "";
  if (v === "uniswap-sepolia") return "Uniswap";
  if (v === "saucerswap-hedera") return "SaucerSwap";
  return v;
}

function formatMaxPerTrade(maxPerTrade: Record<string, number>) {
  const byLimit = new Map<string, string[]>();
  for (const [token, limit] of Object.entries(maxPerTrade)) {
    const key = String(limit);
    byLimit.set(key, [...(byLimit.get(key) ?? []), token]);
  }
  return [...byLimit.entries()].map(([limit, tokens]) => `${limit} ${tokens.join("/")}`).join(", ");
}

function stopLink(e: React.MouseEvent) {
  e.stopPropagation();
}

function AuditItem({ m }: { m: AuditMessage }) {
  const b = m.body ?? {};
  const isDecision = Boolean(b.venue || b.action);
  const refused = b.guardrail?.allowed === false;
  const chipClass = refused ? "refused" : b.action === "swap" ? "ok" : "hold";
  const chipLabel = refused ? "refused" : b.action ?? "hold";
  const hasProposal = b.proposal && Number(b.proposal.amountIn) > 0;
  const reasons: string[] = Array.isArray(b.guardrail?.reasons) ? b.guardrail.reasons : [];
  const signals: any[] = Array.isArray(b.signals) ? b.signals : [];

  return (
    <details className="audit-item">
      <summary className="audit-summary">
        <div className="audit-row">
          <span className="mono fine seq">#{m.sequence}</span>
          {isDecision ? (
            <>
              <span className="venue">{shortVenue(b.venue)}</span>
              <span className={`chip ${chipClass}`}>{chipLabel}</span>
              {hasProposal && (
                <span className="mono small pair">
                  {b.proposal.amountIn} {b.proposal.tokenIn} → {b.proposal.tokenOut}
                </span>
              )}
            </>
          ) : (
            <span className="fine">{b.event ?? "event"}</span>
          )}
          <span className="audit-links">
            {b.execution?.url && (
              <a className="small" href={b.execution.url} target="_blank" rel="noreferrer" onClick={stopLink} title="Swap transaction">
                tx ↗
              </a>
            )}
            <a className="small" href={m.hashscan} target="_blank" rel="noreferrer" onClick={stopLink} title="HCS message on HashScan" aria-label={`HashScan message ${m.sequence}`}>
              ↗
            </a>
          </span>
        </div>
        {refused && reasons.length > 0 && <div className="refusal-note small">{reasons.join("; ")}</div>}
      </summary>
      <div className="audit-body small">
        {b.reasoning && <p>{b.reasoning}</p>}
        {b.execution?.quotedOut && (
          <p className="fine">
            Quoted out: <span className="mono">{b.execution.quotedOut}</span>
          </p>
        )}
        {b.execution?.error && <p className="warn">Error: {b.execution.error}</p>}
        {signals.length > 0 && (
          <div className="signals">
            {signals.map((s, i) => (
              <div key={i} className="sig-line">
                <span className="mono">{s.seller}</span>{" "}
                <span className="fine">
                  {s.asset} {s.direction} ({Math.round((s.confidence ?? 0) * 100)}%)
                </span>
                {s.paymentTx && (
                  <>
                    {" "}
                    <a href={`${ETHERSCAN}/tx/${s.paymentTx}`} target="_blank" rel="noreferrer">
                      x402 tx ↗
                    </a>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
        {(b.model || b.at) && (
          <p className="fine mono">
            {[b.mode, b.model, b.at ? new Date(b.at).toLocaleString() : null].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
    </details>
  );
}

export default function Home() {
  const [ns, setNs] = useState<{ namespace: string; owner: string | null; agents: Agent[] } | null>(null);
  const [nsErr, setNsErr] = useState<string | null>(null);
  const [runs, setRuns] = useState<{ id: string; mode: string; status: string; startedAt: string }[]>([]);
  const [runId, setRunId] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAgents = useCallback(async () => {
    const r = await fetch("/api/agents", { cache: "no-store" });
    const j = await r.json();
    if (r.ok) {
      setNs(j);
      setNsErr(null);
    } else setNsErr(j.error ?? "ENS lookup failed");
  }, []);

  const loadRuns = useCallback(async () => {
    const j = await (await fetch("/api/run", { cache: "no-store" })).json();
    setRuns(j.runs ?? []);
    setRunId((cur) => cur ?? j.runs?.[0]?.id ?? null);
  }, []);

  const loadAudit = useCallback(async () => {
    setAudit(await (await fetch("/api/audit", { cache: "no-store" })).json());
  }, []);

  useEffect(() => {
    loadAgents();
    loadRuns();
    loadAudit();
  }, [loadAgents, loadRuns, loadAudit]);

  useEffect(() => {
    if (!runId) return;
    let stop = false;
    const tick = async () => {
      const r = await fetch(`/api/runs/${runId}`, { cache: "no-store" });
      if (!r.ok || stop) return;
      const j: Run = await r.json();
      setRun(j);
      if (j.status === "running") setTimeout(tick, 1500);
      else {
        loadRuns();
        loadAudit();
        loadAgents();
      }
    };
    tick();
    return () => {
      stop = true;
    };
  }, [runId, loadRuns, loadAudit, loadAgents]);

  const trigger = async (mode: "normal" | "stress") => {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    const j = await r.json();
    setBusy(false);
    if (r.ok) {
      setRunId(j.id);
      loadRuns();
    } else setMsg(`${j.error}${j.retryAfterSec ? ` (${j.retryAfterSec}s)` : ""}`);
  };

  const sellers = ns?.agents.filter((a) => a.role === "seller") ?? [];
  const trader = ns?.agents.find((a) => a.role === "trader");
  const agents = [...sellers, ...(trader ? [trader] : [])];
  const running = run?.status === "running";
  const namespace = ns?.namespace ?? "agentbazaar.eth";
  const recentAudit = audit?.messages?.slice(0, 4) ?? [];
  const olderAudit = audit?.messages?.slice(4) ?? [];

  return (
    <main>
      <header className="top">
        <div>
          <h1>Agent Bazaar</h1>
          <p className="sub">
            ENS trading agents ·{" "}
            <a className="mono" href={`https://sepolia.app.ens.domains/${namespace}`} target="_blank" rel="noreferrer">
              {namespace}
            </a>
          </p>
        </div>
        <div className="actions">
          <div className="btns">
            <button disabled={busy || running} onClick={() => trigger("normal")}>
              {running ? "Running…" : "Run episode"}
            </button>
            <button
              className="ghost"
              disabled={busy || running}
              onClick={() => trigger("stress")}
              title="Oversized order with policy withheld; guardrail refuses"
            >
              Stress test
            </button>
          </div>
          {msg && <p className="warn small msg">{msg}</p>}
          <p className="fine">Testnets only</p>
        </div>
      </header>

      <section>
        <div className="row">
          <h2>Agents</h2>
          {nsErr && <span className="warn small">{nsErr}</span>}
          {!ns && !nsErr && <span className="fine">Loading…</span>}
        </div>
        {agents.length > 0 && (
          <div className="agents">
            <div className="agent-head fine">
              <span>ENS</span>
              <span>Role</span>
              <span>x402 / Policy</span>
              <span>Addr</span>
              <span>ERC-8004</span>
            </div>
            {agents.map((a) => {
              const verified = Boolean(a.erc8004?.ensip25 && a.erc8004?.ownerMatches && a.erc8004?.cardNamesEns);
              const asset = a.context?.product?.asset;
              return (
                <details key={a.name} className={`agent-item ${a.role}`}>
                  <summary className="agent-main">
                    <a
                      className="ens"
                      href={`https://sepolia.app.ens.domains/${a.name}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={stopLink}
                    >
                      {a.name}
                    </a>
                    <span className={`badge ${a.role}`}>{a.role}</span>
                    <div className="terms">
                      {a.context?.price ? (
                        <span>
                          {asset ? `${asset} · ` : ""}
                          <strong>
                            {a.context.price.amount} {a.context.price.asset}
                          </strong>
                        </span>
                      ) : a.policy?.venues ? (
                        <div className="policy">
                          <div className="policy-limits">
                            {Object.entries(a.policy.venues as Record<string, any>).map(([v, p]) => (
                              <span key={v} className="nowrap">
                                {shortVenue(v)} ≤{formatMaxPerTrade(p.maxPerTrade)}
                              </span>
                            ))}
                            {a.policy.maxSignalPriceUsd !== undefined && (
                              <span className="nowrap">Signals ≤${a.policy.maxSignalPriceUsd}</span>
                            )}
                          </div>
                          <div className="fine">EAC: owner-only policy, agent-writable status</div>
                        </div>
                      ) : (
                        <span className="fine">—</span>
                      )}
                    </div>
                    <a
                      className="mono small addr"
                      href={`${ETHERSCAN}/address/${a.address}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={stopLink}
                    >
                      {short(a.address)}
                    </a>
                    <span className="erc">
                      {a.erc8004 ? (
                        <span
                          className={verified ? "okc mono small" : "warn mono small"}
                          title={verified ? "ERC-8004 verified both ways" : "ERC-8004 link incomplete"}
                        >
                          #{a.erc8004.agentId} {verified ? "✓" : "!"}
                        </span>
                      ) : (
                        <span className="fine">—</span>
                      )}
                    </span>
                  </summary>
                  <div className="agent-extra small">
                    {(a.context?.service || a.context?.description) && (
                      <p className="desc">{a.context?.service ?? a.context?.description}</p>
                    )}
                    <dl>
                      {a.endpointWeb && (
                        <>
                          <dt>endpoint</dt>
                          <dd className="mono">{a.endpointWeb.replace(/^https?:\/\//, "")}</dd>
                        </>
                      )}
                      {a.paymentPreference.length > 0 && (
                        <>
                          <dt>pays in</dt>
                          <dd className="mono">{a.paymentPreference.map((p) => `${short(p.address)} @ ${p.chainId}`).join(", ")}</dd>
                        </>
                      )}
                      {a.status && (
                        <>
                          <dt>status</dt>
                          <dd className="mono">
                            {typeof a.status === "string" ? (
                              a.status
                            ) : (
                              <>
                                {a.status.lastCall && <span>call: {a.status.lastCall} </span>}
                                {a.status.mode && <span>mode: {a.status.mode} </span>}
                                {Array.isArray(a.status.decisions) && <span>[{a.status.decisions.join(", ")}] </span>}
                                {(a.status.lastSaleAt || a.status.lastRunAt) && (
                                  <span className="fine">{new Date(a.status.lastSaleAt ?? a.status.lastRunAt).toLocaleString()} </span>
                                )}
                                {a.status.lastPaymentTx && (
                                  <a href={`${ETHERSCAN}/tx/${a.status.lastPaymentTx}`} target="_blank" rel="noreferrer">
                                    payment tx ↗
                                  </a>
                                )}
                              </>
                            )}
                          </dd>
                        </>
                      )}
                      {a.erc8004 && (
                        <>
                          <dt>ERC-8004</dt>
                          <dd>
                            #{a.erc8004.agentId}: ENSIP-25 record {a.erc8004.ensip25 ? "✓" : "✗"} · registry owner = ENS addr{" "}
                            {a.erc8004.ownerMatches ? "✓" : "✗"} · card names ENS {a.erc8004.cardNamesEns ? "✓" : "✗"}
                          </dd>
                        </>
                      )}
                      <dt>EAC</dt>
                      <dd className="fine">
                        {a.role === "trader"
                          ? "Owner-only: agent-policy. Agent edits: agent-status."
                          : "Owner-only: price, addr, context. Agent edits: agent-status, agent-endpoint[web]."}
                      </dd>
                    </dl>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>

      <section className="two">
        <div>
          <div className="row">
            <h2>Episode</h2>
            {runs.length > 0 && (
              <select value={runId ?? ""} onChange={(e) => setRunId(e.target.value)} aria-label="Select episode">
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {shortTime(r.startedAt)} · {r.mode} · {r.status}
                  </option>
                ))}
              </select>
            )}
          </div>
          {!run && <p className="fine">No runs yet.</p>}
          {run && (
            <ol className="timeline">
              {run.steps.map((s, i) => {
                const showPhase = i === 0 || run.steps[i - 1].phase !== s.phase;
                return (
                  <li key={s.id} className={s.status}>
                    <span className="phase">{showPhase ? s.phase : ""}</span>
                    <div>
                      <div className="title">{s.title}</div>
                      {s.links && s.links.length > 0 && (
                        <div className="links">
                          {s.links.map((l) => (
                            <a key={l.url} href={l.url} target="_blank" rel="noreferrer">
                              {l.label} ↗
                            </a>
                          ))}
                        </div>
                      )}
                      {s.detail !== undefined && (
                        <details className="step-detail">
                          <summary aria-label="Step JSON">{"{ }"}</summary>
                          <pre>{JSON.stringify(s.detail, null, 2)}</pre>
                        </details>
                      )}
                    </div>
                  </li>
                );
              })}
              {running && <li className="info pending">Running…</li>}
            </ol>
          )}
        </div>

        <div>
          <div className="row">
            <h2>Audit</h2>
            {audit?.hashscan && (
              <a className="mono small" href={audit.hashscan} target="_blank" rel="noreferrer">
                HCS {audit.topicId} ↗
              </a>
            )}
          </div>
          {!audit?.messages?.length && <p className="fine">No entries.</p>}
          {recentAudit.length > 0 && (
            <div className="audit">
              {recentAudit.map((m) => (
                <AuditItem key={m.sequence} m={m} />
              ))}
            </div>
          )}
          {olderAudit.length > 0 && (
            <details className="older">
              <summary className="fine">{olderAudit.length} older</summary>
              <div className="audit">
                {olderAudit.map((m) => (
                  <AuditItem key={m.sequence} m={m} />
                ))}
              </div>
            </details>
          )}
        </div>
      </section>

      <footer>
        <span>Sepolia · Hedera · </span>
        <a href="https://github.com/guzus/agent-bazaar-ethglobal" target="_blank" rel="noreferrer">
          Source ↗
        </a>
      </footer>
    </main>
  );
}
