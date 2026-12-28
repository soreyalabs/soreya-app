"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { isAddress } from "viem";
import { Notice } from "@/components/ui";
import { Markdown } from "@/components/studio/Markdown";
import { activeChain, TOKEN_ADDRESS } from "@/lib/config";
import { shortAddr } from "@/lib/format";
import { AI_NOTICE } from "@/lib/models";

type Kind = "token" | "wallet";
type LaneId = "a" | "b";
type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };
type LaneState = {
  lane: LaneId;
  model: string;
  label: string;
  served?: string;
  text: string;
  phase: "idle" | "waiting" | "streaming" | "done" | "failed";
  startedAt?: number;
  firstAt?: number;
  endedAt?: number;
  ttftMs?: number | null;
  totalMs?: number;
  usage?: Usage;
  stopReason?: string | null;
  citations?: { ids: string[]; count: number; unknown: string[] };
  error?: { code: string; message: string; partial: boolean };
};
type Ev = { id: string; kind: Kind; address: string; title: string; block: string; chainId: number; explorer?: string; summary: string; chars: number };
type Config = { configured: boolean; paused: boolean; missing: string[]; lanes: { lane: LaneId; model: string; label: string }[]; settings: { effort: string; maxTokens: number; thinking: string; tools: string; fallbacks: string }; limits: { answersPer10Min: number; answersPerDay: number; unitsPerRun: number; questionChars: number } };
type Run = { id: string; at: number; kind: Kind; address: string; question: string; evidence?: Ev; lanes: Record<LaneId, LaneState>; error?: { code: string; message: string }; status?: { label: string; state: string } };

const PRESETS: Record<Kind, string[]> = {
  token: ["Summarize this token: supply, holder concentration, liquidity and contract probes.", "What admin capabilities does this contract expose, and what remains unknown?", "What is its USD price and market cap?"],
  wallet: ["Profile this wallet: holdings, activity and top counterparties.", "How complete is this wallet's indexed history, and what does that limit?", "What is this wallet's PnL?"],
};
const KEY = `soreya.arena.runs.v1.${activeChain.id}`;
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtMs = (ms?: number | null) => (ms === undefined || ms === null ? "–" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);
const fmtN = (n?: number) => (n === undefined ? "–" : n.toLocaleString("en-US"));

const freshLanes = (cfg: Config | null): Record<LaneId, LaneState> => {
  const l = cfg?.lanes ?? [
    { lane: "a" as const, model: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
    { lane: "b" as const, model: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
  ];
  return Object.fromEntries(l.map((x) => [x.lane, { lane: x.lane, model: x.model, label: x.label, text: "", phase: "idle" }])) as Record<LaneId, LaneState>;
};

export function ArenaView() {
  const params = useSearchParams();
  const [cfg, setCfg] = useState<Config | null>(null);
  const [kind, setKind] = useState<Kind>("token");
  const [address, setAddress] = useState("");
  const [question, setQuestion] = useState(PRESETS.token[0]);
  const [run, setRun] = useState<Run | null>(null);
  const [history, setHistory] = useState<Run[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<LaneId>("a");
  const [, tick] = useState(0);
  const ctrlRef = useRef<AbortController | null>(null);
  // Leaving the page stops the answer instead of letting it run unread.
  useEffect(() => () => ctrlRef.current?.abort(), []);

  useEffect(() => {
    fetch("/api/arena")
      .then((r) => r.json())
      .then(setCfg)
      .catch(() => setCfg(null));
    try {
      setHistory(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
    } catch {}
    const tk = params.get("token"), wa = params.get("address");
    if (tk && isAddress(tk)) {
      setKind("token");
      setAddress(tk);
    } else if (wa && isAddress(wa)) {
      setKind("wallet");
      setAddress(wa);
      setQuestion(PRESETS.wallet[0]);
    } else if (/^0x[0-9a-fA-F]{40}$/.test(TOKEN_ADDRESS)) setAddress(TOKEN_ADDRESS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live race clock (client side, display only; final figures come from the server).
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => tick((x) => x + 1), 100);
    return () => clearInterval(id);
  }, [busy]);

  const save = (r: Run) => {
    setHistory((h) => {
      const next = [r, ...h.filter((x) => x.id !== r.id)].slice(0, 6);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const start = async () => {
    const a = address.trim();
    if (!isAddress(a, { strict: false })) return setErr("Enter a valid 0x address.");
    if (!question.trim()) return setErr("Ask a question.");
    setErr(null);
    const r: Run = { id: uid(), at: Date.now(), kind, address: a, question: question.trim(), lanes: freshLanes(cfg) };
    setRun(r);
    setBusy(true);
    setView("a");
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    let cur = r;
    const patch = (fn: (x: Run) => Run) => {
      cur = fn(cur);
      setRun(cur);
    };
    const lanePatch = (l: LaneId, fn: (x: LaneState) => LaneState) => patch((x) => ({ ...x, lanes: { ...x.lanes, [l]: fn(x.lanes[l]) } }));
    try {
      const res = await fetch("/api/arena", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, address: a, question: question.trim() }), signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        patch((x) => ({ ...x, error: j?.error ?? { code: `http_${res.status}`, message: "The Arena could not start." } }));
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let k;
        while ((k = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, k);
          buf = buf.slice(k + 2);
          if (!chunk.startsWith("data: ")) continue;
          const e = JSON.parse(chunk.slice(6));
          const now = performance.now();
          if (e.type === "status") patch((x) => ({ ...x, status: { label: e.label, state: e.state } }));
          else if (e.type === "evidence") patch((x) => ({ ...x, evidence: e.evidence }));
          else if (e.type === "lane_start") lanePatch(e.lane, (l) => ({ ...l, model: e.model, label: e.label, phase: "waiting", startedAt: now }));
          else if (e.type === "text") lanePatch(e.lane, (l) => ({ ...l, phase: "streaming", firstAt: l.firstAt ?? now, text: l.text + e.delta }));
          else if (e.type === "lane_done") lanePatch(e.lane, (l) => ({ ...l, phase: "done", endedAt: now, served: e.model, ttftMs: e.ttftMs, totalMs: e.totalMs, usage: e.usage, stopReason: e.stopReason, citations: e.citations }));
          else if (e.type === "lane_error") lanePatch(e.lane, (l) => ({ ...l, phase: "failed", endedAt: now, ttftMs: e.ttftMs, totalMs: e.totalMs, error: { code: e.code, message: e.message, partial: e.partial } }));
          else if (e.type === "error") patch((x) => ({ ...x, error: { code: e.code, message: e.message } }));
        }
      }
    } catch {
      patch((x) => ({ ...x, error: ctrl.signal.aborted ? { code: "stopped", message: "Stopped. Lanes that had not finished report no usage." } : { code: "network", message: "Connection to the Arena was lost." } }));
    } finally {
      patch((x) => ({
        ...x,
        lanes: Object.fromEntries(
          Object.entries(x.lanes).map(([k, l]) => [k, l.phase === "waiting" || l.phase === "streaming" ? { ...l, phase: "failed", endedAt: performance.now(), error: { code: "incomplete", message: "This lane did not finish, so its usage is unknown.", partial: l.text.length > 0 } } : l]),
        ) as Record<LaneId, LaneState>,
      }));
      setBusy(false);
      ctrlRef.current = null;
      save(cur);
    }
  };

  const ready = !!cfg?.configured && !cfg.paused;
  const lanes = run ? [run.lanes.a, run.lanes.b] : [];
  const bothSettled = !!run && lanes.every((l) => l.phase === "done" || l.phase === "failed");

  return (
    <div className="wrap page arena">
      <header className="arena__head">
        <div className="stack" style={{ gap: 18 }}>
          <h1 className="display arena__title">
            Two models. One read. <span className="dim">Same words, same evidence, measured side by side.</span>
          </h1>
        </div>
        <ConfigChip cfg={cfg} />
      </header>

      {cfg && !cfg.configured && (
        <Notice tone="warn">
          AI provider not configured on this server. Missing: <code>{cfg.missing.join(", ")}</code>.
        </Notice>
      )}
      {cfg?.paused && <Notice tone="warn">The Arena is paused by the operator.</Notice>}

      <form
        className="arena__setup"
        onSubmit={(e) => {
          e.preventDefault();
          start();
        }}
      >
        <div className="arena__row">
          <div className="pinbox__seg arena__kind" role="radiogroup" aria-label="Report type">
            {(["token", "wallet"] as Kind[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => {
                  setKind(k);
                  setQuestion(PRESETS[k][0]);
                }}
                disabled={busy}
              >
                {k === "token" ? "Token report" : "Wallet report"}
              </button>
            ))}
          </div>
          <label className="sr-only" htmlFor="arena-addr">
            Address
          </label>
          <input id="arena-addr" className="input mono" value={address} onChange={(e) => setAddress(e.target.value.trim())} placeholder="0x… address" spellCheck={false} disabled={busy} aria-invalid={!!err && !isAddress(address)} />
        </div>
        <div className="arena__presets" role="group" aria-label="Question presets">
          {PRESETS[kind].map((p) => (
            <button key={p} type="button" className={`chip ${question === p ? "is-on" : ""}`} onClick={() => setQuestion(p)} disabled={busy}>
              {p}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="arena-q">
          Question
        </label>
        <textarea id="arena-q" className="composer__input arena__q" rows={2} value={question} maxLength={cfg?.limits.questionChars ?? 600} onChange={(e) => setQuestion(e.target.value)} disabled={busy} />
        <div className="arena__go">
          <span className="hint">
            {cfg ? `One run asks both models and uses ${cfg.limits.unitsPerRun} of your ${cfg.limits.answersPer10Min} answers per 10 min (${cfg.limits.answersPerDay} per day).` : "Checking configuration"}
          </span>
          {busy ? (
            <button type="button" className="btn btn--sm" onClick={() => ctrlRef.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" className="btn btn--primary" disabled={!ready}>
              Run comparison <span className="arrow" aria-hidden>→</span>
            </button>
          )}
        </div>
        <p className="hint">{AI_NOTICE}</p>
        {err && (
          <p className="tx__msg tx__msg--err" role="alert">
            {err}
          </p>
        )}
      </form>

      {cfg && (
        <ul className="fair" aria-label="Identical settings for both models">
          <li>
            <span className="label">Evidence</span>
            <b>read once, shared</b>
          </li>
          <li>
            <span className="label">Prompt</span>
            <b>byte-identical</b>
          </li>
          <li>
            <span className="label">Effort</span>
            <b>{cfg.settings.effort}</b>
          </li>
          <li>
            <span className="label">Max output</span>
            <b>{cfg.settings.maxTokens.toLocaleString("en-US")} tok</b>
          </li>
          <li>
            <span className="label">Tools</span>
            <b>{cfg.settings.tools}</b>
          </li>
          <li>
            <span className="label">Fallback model</span>
            <b>{cfg.settings.fallbacks}</b>
          </li>
        </ul>
      )}

      {run && (
        <section className="arena__run" aria-label="Comparison">
          <div className="arena__ev">
            {run.evidence ? (
              <>
                <span className="cite">E1</span>
                <div className="arena__evbody">
                  <p className="evc__title">{run.evidence.title}</p>
                  <p className="mono muted evc__addr">
                    {run.evidence.address} · block {Number(run.evidence.block).toLocaleString("en-US")} · {run.evidence.chars.toLocaleString("en-US")} chars of evidence
                  </p>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <Link className="chip" href={run.evidence.kind === "token" ? `/scanner?token=${run.evidence.address}` : `/wallet?address=${run.evidence.address}`}>
                    Open report
                  </Link>
                  {run.evidence.explorer && (
                    <a className="chip" href={run.evidence.explorer} target="_blank" rel="noreferrer">
                      Explorer ↗
                    </a>
                  )}
                </div>
              </>
            ) : (
              <p className="arena__evwait">
                <span className={`reads__chip ${run.status?.state === "error" || run.error ? "is-err" : ""}`} aria-hidden /> {run.status?.label ?? (run.error ? "Not started" : "Starting")} {run.status?.state === "start" ? "· reading once for both models" : ""}
              </p>
            )}
          </div>
          {run.error && (
            <p className="turn__err" role="alert">
              {run.error.message}
            </p>
          )}

          {lanes.some((l) => l.phase !== "idle") && (
          <>
          <Race lanes={lanes} busy={busy} />

          <div className="lanes__tabs" role="tablist" aria-label="Model">
            {lanes.map((l) => (
              <button key={l.lane} role="tab" aria-selected={view === l.lane} onClick={() => setView(l.lane)}>
                <span className={`lane__dot lane__dot--${l.phase}`} aria-hidden />
                {l.label}
              </button>
            ))}
          </div>
          <div className="lanes">
            {lanes.map((l) => (
              <LaneCard key={l.lane} l={l} shown={view === l.lane} />
            ))}
          </div>

          {bothSettled && !run.error && lanes.some((l) => l.phase === "done") && <Compare a={run.lanes.a} b={run.lanes.b} />}
          </>
          )}
        </section>
      )}

      {history.length > 0 && (
        <section className="arena__hist" aria-labelledby="hist-h">
          <p className="label" id="hist-h">
            Recent runs in this browser
          </p>
          <ol>
            {history.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => (setRun(h), setKind(h.kind), setAddress(h.address), setQuestion(h.question))} disabled={busy}>
                  <span className="mono muted">{new Date(h.at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="arena__histq">{h.question}</span>
                  <span className="mono muted">{shortAddr(h.address)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="hint arena__foot">
        Latency is measured on SOREYA&apos;s server from request to first text and to completion, so it includes network time to the provider. Token counts are the provider&apos;s own usage figures. A lane
        that fails or is stopped reports no usage rather than an estimate. Read-only on {activeChain.name}; no investment advice.
      </p>
    </div>
  );
}

function ConfigChip({ cfg }: { cfg: Config | null }) {
  if (!cfg) return <span className="chain-chip studio__prov">Checking provider</span>;
  return (
    <span className="chain-chip studio__prov">
      <span className={`dot ${cfg.configured && !cfg.paused ? "dot--live" : "dot--warn"}`} aria-hidden />
      {cfg.configured ? cfg.lanes.map((l) => l.model).join(" vs ") : "Provider not configured"}
    </span>
  );
}

function Race({ lanes, busy }: { lanes: LaneState[]; busy: boolean }) {
  const now = performance.now();
  const el = (l: LaneState) => (l.startedAt ? ((l.endedAt ?? (busy ? now : l.startedAt)) - l.startedAt) / 1000 : 0);
  const max = Math.max(5, ...lanes.map(el));
  return (
    <div className="race" aria-hidden>
      {lanes.map((l) => {
        const e = el(l);
        const first = l.firstAt && l.startedAt ? (l.firstAt - l.startedAt) / 1000 : null;
        return (
          <div key={l.lane} className={`race__lane race__lane--${l.phase}`}>
            <span className="race__name mono">{l.label.replace("Claude ", "")}</span>
            <span className="race__track">
              <span className="race__bar" style={{ "--w": `${(e / max) * 100}%` } as CSSProperties} />
              {first !== null && <span className="race__tick" style={{ "--x": `${(first / max) * 100}%` } as CSSProperties} title="first text" />}
            </span>
            <span className="race__t mono">{l.phase === "idle" ? "" : `${e.toFixed(1)}s`}</span>
          </div>
        );
      })}
      <span className="race__legend hint">Live track uses your browser clock · tick marks first text · final figures below are server-measured</span>
    </div>
  );
}

function LaneCard({ l, shown }: { l: LaneState; shown: boolean }) {
  const statusWord = { idle: "Idle", waiting: "Thinking", streaming: "Streaming", done: "Done", failed: "Failed" }[l.phase];
  return (
    <article className={`lane lane--${l.lane} lane--${l.phase} ${shown ? "is-shown" : ""}`} aria-label={l.label} aria-busy={l.phase === "waiting" || l.phase === "streaming"}>
      <header className="lane__head">
        <div>
          <p className="lane__plate display">{l.label.replace("Claude ", "")}</p>
          <p className="mono muted lane__id">{l.served ?? l.model}</p>
        </div>
        <span className={`lane__status lane__status--${l.phase}`}>
          <span className={`lane__dot lane__dot--${l.phase}`} aria-hidden />
          {statusWord}
        </span>
      </header>
      <div className="lane__body" aria-live="polite">
        {l.text ? <Markdown text={l.text} known={new Set(["E1"])} /> : l.phase === "waiting" ? <p className="turn__wait"><span className="spinner" aria-hidden /> Waiting for first text</p> : null}
        {(l.phase === "streaming") && <span className="caret" aria-hidden />}
        {l.error && (
          <p className="turn__err" role="alert">
            {l.error.partial ? "Partial answer above. " : ""}
            {l.error.message}
          </p>
        )}
      </div>
      <dl className="lane__metrics">
        <div>
          <dt>First text</dt>
          <dd>{fmtMs(l.ttftMs)}</dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd>{fmtMs(l.totalMs)}</dd>
        </div>
        <div>
          <dt>Input tok</dt>
          <dd>{l.usage ? fmtN(l.usage.input + l.usage.cacheRead + l.usage.cacheWrite) : l.phase === "failed" ? "unknown" : "–"}</dd>
        </div>
        <div>
          <dt>Output tok</dt>
          <dd>{l.usage ? fmtN(l.usage.output) : l.phase === "failed" ? "unknown" : "–"}</dd>
        </div>
        <div>
          <dt>Citations</dt>
          <dd>{l.citations ? `${l.citations.count}${l.citations.unknown.length ? ` · ${l.citations.unknown.length} invalid` : ""}` : "–"}</dd>
        </div>
        <div>
          <dt>Stop</dt>
          <dd>{l.stopReason ?? (l.error ? l.error.code : "–")}</dd>
        </div>
      </dl>
    </article>
  );
}

function Compare({ a, b }: { a: LaneState; b: LaneState }) {
  type Row = { label: string; va?: number; vb?: number; unit: (n: number) => string; lower: boolean };
  const rows: Row[] = [
    { label: "First text", va: a.ttftMs ?? undefined, vb: b.ttftMs ?? undefined, unit: (n) => fmtMs(n), lower: true },
    { label: "Total time", va: a.phase === "done" ? a.totalMs : undefined, vb: b.phase === "done" ? b.totalMs : undefined, unit: (n) => fmtMs(n), lower: true },
    { label: "Output tokens", va: a.usage?.output, vb: b.usage?.output, unit: fmtN, lower: false },
    { label: "Input tokens", va: a.usage ? a.usage.input + a.usage.cacheRead + a.usage.cacheWrite : undefined, vb: b.usage ? b.usage.input + b.usage.cacheRead + b.usage.cacheWrite : undefined, unit: fmtN, lower: false },
    { label: "Citations", va: a.citations?.count, vb: b.citations?.count, unit: fmtN, lower: false },
  ];
  return (
    <section className="cmp" aria-labelledby="cmp-h">
      <div className="row between">
        <h2 className="cmp__h" id="cmp-h">
          Measured comparison
        </h2>
        <span className="hint">Only metrics both lanes reported are compared.</span>
      </div>
      <table className="t cmp__t">
        <caption className="sr-only">Side-by-side metrics</caption>
        <thead>
          <tr>
            <th>Metric</th>
            <th>{a.label.replace("Claude ", "")}</th>
            <th>{b.label.replace("Claude ", "")}</th>
            <th>Difference</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const both = r.va !== undefined && r.vb !== undefined;
            const max = both ? Math.max(r.va!, r.vb!, 1) : 1;
            const ratio = both && r.va! > 0 && r.vb! > 0 ? Math.max(r.va!, r.vb!) / Math.min(r.va!, r.vb!) : null;
            const winner = both && r.va !== r.vb ? ((r.lower ? r.va! < r.vb! : r.va! > r.vb!) ? a : b) : null;
            return (
              <tr key={r.label}>
                <td>{r.label}</td>
                {[r.va, r.vb].map((v, i) => (
                  <td key={i}>
                    <span className="cmp__cell">
                      <span className="mono">{v === undefined ? "unknown" : r.unit(v)}</span>
                      {both && <span className={`cmp__bar cmp__bar--${i ? "b" : "a"}`} style={{ "--w": `${((v as number) / max) * 100}%` } as CSSProperties} />}
                    </span>
                  </td>
                ))}
                <td className="mono muted">{!both ? "not comparable" : ratio && ratio > 1.005 ? `${ratio.toFixed(2)}× ${r.lower ? "faster" : "more"}: ${winner?.label.replace("Claude ", "")}` : "equal"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
