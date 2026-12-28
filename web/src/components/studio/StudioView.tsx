"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { isAddress } from "viem";
import { Notice } from "@/components/ui";
import { activeChain, TOKEN_ADDRESS } from "@/lib/config";
import { shortAddr } from "@/lib/format";
import { AI_NOTICE } from "@/lib/models";
import { Markdown } from "./Markdown";

type Kind = "token" | "wallet";
type Pin = { kind: Kind; address: string };
type Ev = { id: string; kind: Kind; address: string; title: string; block: string; chainId: number; explorer?: string; summary: string };
type Step = { label: string; state: "start" | "done" | "error" };
type Msg = { id: string; role: "user" | "assistant"; text: string; evidence?: Ev[]; steps?: Step[]; error?: { code: string; message: string }; meta?: { model: string; usage: { input: number; output: number; cacheRead: number }; fallback: boolean }; pending?: boolean };
type Thread = { id: string; title: string; updated: number; pins: Pin[]; messages: Msg[] };
type Status = { configured: boolean; model: string | null; missing: string[]; paused?: boolean; limits?: { perVisitor10Min: number; perVisitorDay: number; messageChars: number; readsPerAnswer: number } } | null;

const KEY = `soreya.studio.threads.v1.${activeChain.id}`;
const uid = () => Math.random().toString(36).slice(2, 10);
const blank = (pins: Pin[] = []): Thread => ({ id: uid(), title: "New analysis", updated: Date.now(), pins, messages: [] });

function load(): Thread[] {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Thread[];
    return Array.isArray(t) ? t.map((x) => ({ ...x, messages: x.messages.map((m) => ({ ...m, pending: false })) })) : [];
  } catch {
    return [];
  }
}
function save(t: Thread[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(t.slice(0, 20)));
  } catch {}
}

export function StudioView() {
  const params = useSearchParams();
  const [status, setStatus] = useState<Status>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [cur, setCur] = useState<string>("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [focusEv, setFocusEv] = useState<string | null>(null);
  const [railOpen, setRailOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Leaving the page stops the answer instead of letting it run unread.
  useEffect(() => () => abortRef.current?.abort(), []);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch("/api/studio")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus({ configured: false, model: null, missing: ["unreachable"] }));
  }, []);

  // Boot: restore threads; a ?token= / ?address= link starts a fresh analysis with that report pinned.
  useEffect(() => {
    const saved = load();
    const tk = params.get("token"), wa = params.get("address");
    const pin: Pin | null = tk && isAddress(tk) ? { kind: "token", address: tk } : wa && isAddress(wa) ? { kind: "wallet", address: wa } : null;
    if (pin) {
      const t = blank([pin]);
      setThreads([t, ...saved]);
      setCur(t.id);
    } else if (saved.length) {
      setThreads(saved);
      setCur(saved[0].id);
    } else {
      const t = blank();
      setThreads([t]);
      setCur(t.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (threads.length) save(threads.filter((t) => t.messages.length > 0 || t.pins.length > 0));
  }, [threads]);

  const thread = threads.find((t) => t.id === cur);
  const update = useCallback((id: string, fn: (t: Thread) => Thread) => setThreads((ts) => ts.map((t) => (t.id === id ? fn(t) : t))), []);
  const lastAssistant = [...(thread?.messages ?? [])].reverse().find((m) => m.role === "assistant");
  const [selMsg, setSelMsg] = useState<string | null>(null);
  const shownMsg = thread?.messages.find((m) => m.id === selMsg) ?? lastAssistant;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [thread?.messages.length, busy]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || !thread || busy || !status?.configured || status.paused) return;
    const tid = thread.id;
    const history = thread.messages.filter((m) => !m.error && m.text.trim()).map((m) => ({ role: m.role, text: m.text }));
    const u: Msg = { id: uid(), role: "user", text: q };
    const a: Msg = { id: uid(), role: "assistant", text: "", evidence: [], steps: [], pending: true };
    update(tid, (t) => ({ ...t, title: t.messages.length ? t.title : q.slice(0, 60), updated: Date.now(), messages: [...t.messages, u, a] }));
    setDraft("");
    setSelMsg(null);
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patch = (fn: (m: Msg) => Msg) => update(tid, (t) => ({ ...t, messages: t.messages.map((m) => (m.id === a.id ? fn(m) : m)) }));
    try {
      const res = await fetch("/api/studio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: q, history, pins: thread.pins, prior: priorEvidence(thread.messages) }), signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        patch((m) => ({ ...m, pending: false, error: j?.error ?? { code: `http_${res.status}`, message: "The studio could not start this answer." } }));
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
          if (e.type === "text") patch((m) => ({ ...m, text: m.text + e.delta }));
          else if (e.type === "status")
            patch((m) => {
              const steps = [...(m.steps ?? [])];
              const at = steps.findIndex((s) => s.label === e.label);
              if (at >= 0) steps[at] = { label: e.label, state: e.state };
              else steps.push({ label: e.label, state: e.state });
              return { ...m, steps };
            });
          else if (e.type === "evidence") patch((m) => ({ ...m, evidence: [...(m.evidence ?? []).filter((x) => x.id !== e.evidence.id), e.evidence] }));
          else if (e.type === "done") patch((m) => ({ ...m, pending: false, meta: { model: e.model, usage: e.usage, fallback: e.fallback } }));
          else if (e.type === "error") patch((m) => ({ ...m, pending: false, error: { code: e.code, message: e.message } }));
        }
      }
      patch((m) => (m.pending ? { ...m, pending: false, error: m.text ? undefined : { code: "empty", message: "The stream ended without an answer." } } : m));
    } catch {
      patch((m) => ({ ...m, pending: false, error: ctrl.signal.aborted ? { code: "stopped", message: "Stopped." } : { code: "network", message: "Connection to the studio was lost." } }));
    } finally {
      setBusy(false);
      abortRef.current = null;
      inputRef.current?.focus();
    }
  };

  const known = useMemo(() => new Set((shownMsg?.evidence ?? []).map((e) => e.id)), [shownMsg]);
  const pins = useMemo(() => thread?.pins ?? [], [thread?.pins]);
  const suggestions = useMemo(() => suggest(pins), [pins]);

  return (
    <div className="studio">
      {/* ── rail: conversations ── */}
      <aside className={`studio__rail ${railOpen ? "is-open" : ""}`} aria-label="Conversations">
        <div className="studio__railhead">
          <button
            className="btn btn--sm btn--block"
            onClick={() => {
              const t = blank();
              setThreads((ts) => [t, ...ts]);
              setCur(t.id);
              setRailOpen(false);
            }}
          >
            New analysis
          </button>
        </div>
        <ol className="threads">
          {threads.map((t) => (
            <li key={t.id}>
              <button className="threads__item" aria-current={t.id === cur ? "true" : undefined} onClick={() => (setCur(t.id), setSelMsg(null), setRailOpen(false))}>
                <span className="threads__title">{t.title}</span>
                <span className="threads__meta mono">
                  {t.messages.filter((m) => m.role === "user").length} q · {new Date(t.updated).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </span>
              </button>
              {t.id === cur && (t.messages.length > 0 || t.pins.length > 0) && (
                <button
                  className="threads__del"
                  aria-label={`Delete conversation ${t.title}`}
                  onClick={() => {
                    setThreads((ts) => {
                      const rest = ts.filter((x) => x.id !== t.id);
                      const next = rest.length ? rest : [blank()];
                      setCur(next[0].id);
                      return next;
                    });
                  }}
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ol>
        <p className="hint studio__railnote">Conversations are kept in this browser only.</p>
      </aside>

      {/* ── thread ── */}
      <section className="studio__main" aria-label="Analysis">
        <header className="studio__bar">
          <button className="btn btn--sm btn--ghost studio__railbtn" onClick={() => setRailOpen((o) => !o)} aria-expanded={railOpen}>
            History
          </button>
          <ProviderChip status={status} />
          <span className="studio__chain mono">{activeChain.name} · read-only</span>
        </header>

        {status && !status.configured && (
          <Notice tone="warn">
            <strong>AI provider not configured.</strong> This deployment has no server-side AI key, so the studio cannot answer. Missing environment variable:{" "}
            <code>{status.missing.join(", ")}</code>. Reports still work in the <Link className="inline-link" href="/scanner">Token Scanner</Link> and{" "}
            <Link className="inline-link" href="/wallet">Wallet Intelligence</Link>.
          </Notice>
        )}

        {status?.configured && status.paused && <Notice tone="warn">AI Studio is paused by the operator. Reports still work in the Token Scanner and Wallet Intelligence.</Notice>}

        <div className="studio__scroll">
          {thread && thread.messages.length === 0 ? (
            <div className="studio__empty">
              <h1 className="display studio__title">
                Ask the chain. <span className="dim">Every answer cites what it read.</span>
              </h1>
              <p className="lede">
                The studio reads tokens and wallets with the same instruments as the Scanner and Wallet pages, then answers with citations like <span className="cite cite--demo">E1</span>. Metrics it
                cannot measure are named as unavailable, never estimated.
              </p>
              {suggestions.length > 0 && (
                <div className="sugg">
                  {suggestions.map((s, k) => (
                    <button key={s} className="sugg__item" style={{ "--i": k } as CSSProperties} disabled={!status?.configured || busy} onClick={() => send(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <ol className="thread">
              {thread?.messages.map((m) =>
                m.role === "user" ? (
                  <li key={m.id} className="turn turn--user">
                    <p>{m.text}</p>
                  </li>
                ) : (
                  <li key={m.id} className={`turn turn--ai ${shownMsg?.id === m.id ? "is-shown" : ""}`} onClick={() => setSelMsg(m.id)}>
                    {(m.steps?.length ?? 0) > 0 && (
                      <ol className="reads" aria-label="Reads">
                        {m.steps!.map((s) => (
                          <li key={s.label} className={`reads__s reads__s--${s.state}`}>
                            <span className="reads__chip" aria-hidden />
                            {s.label}
                            <span className="mono muted">{s.state === "start" ? "reading" : s.state === "done" ? "read" : "failed"}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    {m.text ? (
                      <Markdown
                        text={m.text}
                        known={new Set((m.evidence ?? []).map((e) => e.id))}
                        onCite={(id) => {
                          setSelMsg(m.id);
                          setFocusEv(id);
                        }}
                      />
                    ) : m.pending ? (
                      <p className="turn__wait">
                        <span className="spinner" aria-hidden /> {m.steps?.some((s) => s.state === "start") ? "Reading the chain" : "Thinking"}
                      </p>
                    ) : null}
                    {m.pending && m.text && <span className="caret" aria-hidden />}
                    {m.error && (
                      <p className="turn__err" role="alert">
                        {m.error.message}
                      </p>
                    )}
                    {m.meta && (
                      <p className="turn__meta mono">
                        {m.meta.model}
                        {m.meta.fallback ? " · fallback model" : ""} · {m.evidence?.length ?? 0} evidence · {m.meta.usage.input + m.meta.usage.output} tokens
                      </p>
                    )}
                  </li>
                ),
              )}
            </ol>
          )}
          <div ref={endRef} />
        </div>

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <label htmlFor="studio-q" className="sr-only">
            Ask about a token or wallet
          </label>
          <textarea
            id="studio-q"
            ref={inputRef}
            className="composer__input"
            rows={2}
            value={draft}
            maxLength={2000}
            disabled={!status?.configured || status.paused}
            placeholder={status?.configured ? "Ask about a token or wallet, or paste an address" : "AI provider not configured"}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
          />
          <div className="composer__row">
            <span className="hint">Enter to send · Shift+Enter for a new line · {draft.length}/2000</span>
            {busy ? (
              <button type="button" className="btn btn--sm" onClick={() => abortRef.current?.abort()}>
                Stop
              </button>
            ) : (
              <button type="submit" className="btn btn--sm btn--primary" disabled={!draft.trim() || !status?.configured || status.paused}>
                Ask <span className="arrow" aria-hidden>→</span>
              </button>
            )}
          </div>
          <p className="composer__row hint">{AI_NOTICE}</p>
        </form>
      </section>

      {/* ── evidence + report context ── */}
      <aside className="studio__ev" aria-label="Evidence and report context">
        <PinBox pins={pins} onChange={(p) => thread && update(thread.id, (t) => ({ ...t, pins: p }))} disabled={busy} />
        <div className="evp">
          <div className="row between">
            <p className="label">Evidence {shownMsg && lastAssistant && shownMsg.id !== lastAssistant.id ? "· earlier answer" : ""}</p>
            <span className="mono muted" style={{ fontSize: 12 }}>
              {shownMsg?.evidence?.length ?? 0} read
            </span>
          </div>
          {!shownMsg?.evidence?.length ? (
            <p className="hint">Each answer lists the reports it read here, with the block it was read at and links to the full report.</p>
          ) : (
            <ol className="evlist">
              {shownMsg.evidence.map((e) => (
                <li key={e.id} className={`evc ${focusEv === e.id && known.has(e.id) ? "is-focus" : ""}`} ref={(el) => (focusEv === e.id && el ? el.scrollIntoView({ block: "nearest" }) : undefined)}>
                  <div className="row between">
                    <span className="cite">{e.id}</span>
                    <span className="tag">{e.kind === "token" ? "Token scan" : "Wallet analysis"}</span>
                  </div>
                  <p className="evc__title">{e.title}</p>
                  <p className="mono muted evc__addr">{e.address}</p>
                  <p className="evc__sum mono">{e.summary}</p>
                  <p className="evc__blk mono muted">
                    block {Number(e.block).toLocaleString("en-US")} · chain {e.chainId}
                  </p>
                  <div className="row" style={{ gap: 6 }}>
                    <Link className="chip" href={e.kind === "token" ? `/scanner?token=${e.address}` : `/wallet?address=${e.address}`}>
                      Open report
                    </Link>
                    {e.explorer && (
                      <a className="chip" href={e.explorer} target="_blank" rel="noreferrer">
                        Explorer ↗
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
        <p className="hint evp__rules">
          {status?.limits ? `Limits: ${status.limits.perVisitor10Min} questions per 10 min, ${status.limits.perVisitorDay} per day, ${status.limits.readsPerAnswer} reads per answer. ` : ""}Read-only. The studio cannot sign or send transactions, gives no investment advice, and never estimates USD prices, PnL or risk scores.
        </p>
      </aside>
    </div>
  );
}

function ProviderChip({ status }: { status: Status }) {
  if (!status) return <span className="chain-chip studio__prov">Checking AI provider</span>;
  return (
    <span className="chain-chip studio__prov" title={status.configured ? `Server-side model ${status.model}` : `Missing: ${status.missing.join(", ")}`}>
      <span className={`dot ${status.configured ? "dot--live" : "dot--warn"}`} aria-hidden />
      {status.configured ? status.model : "AI provider not configured"}
    </span>
  );
}

function PinBox({ pins, onChange, disabled }: { pins: Pin[]; onChange: (p: Pin[]) => void; disabled?: boolean }) {
  const [v, setV] = useState("");
  const [kind, setKind] = useState<Kind>("token");
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="pinbox">
      <p className="label">Report context</p>
      <p className="hint">Pinned reports are re-read fresh and attached to every question in this conversation (up to 3).</p>
      {pins.length > 0 && (
        <ul className="pins">
          {pins.map((p) => (
            <li key={p.kind + p.address}>
              <span className="tag">{p.kind === "token" ? "Token" : "Wallet"}</span>
              <span className="mono">{shortAddr(p.address)}</span>
              <button type="button" className="addr__act" aria-label={`Remove ${p.address}`} onClick={() => onChange(pins.filter((x) => x !== p))} disabled={disabled}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {pins.length < 3 && (
        <form
          className="pinbox__form"
          onSubmit={(e) => {
            e.preventDefault();
            const a = v.trim();
            if (!isAddress(a, { strict: false })) return setErr("Enter a valid 0x address.");
            if (pins.some((p) => p.address.toLowerCase() === a.toLowerCase() && p.kind === kind)) return setErr("Already pinned.");
            onChange([...pins, { kind, address: a }]);
            setV("");
            setErr(null);
          }}
        >
          <div className="pinbox__seg" role="radiogroup" aria-label="Report type">
            {(["token", "wallet"] as Kind[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>
                {k === "token" ? "Token" : "Wallet"}
              </button>
            ))}
          </div>
          <input className="input" value={v} onChange={(e) => (setV(e.target.value), setErr(null))} placeholder="0x… address" aria-label="Address to pin" spellCheck={false} aria-invalid={!!err} disabled={disabled} />
          <button className="btn btn--sm" type="submit" disabled={disabled || !v.trim()}>
            Pin
          </button>
          {err && <p className="tx__msg tx__msg--err">{err}</p>}
        </form>
      )}
    </div>
  );
}

/** Distinct reports read in earlier answers (newest first), so follow-ups can refer back to them. */
function priorEvidence(msgs: Msg[]) {
  const seen = new Set<string>();
  const out: { kind: Kind; address: string; title: string }[] = [];
  for (const m of [...msgs].reverse())
    for (const e of m.evidence ?? []) {
      const k = e.kind + e.address.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ kind: e.kind, address: e.address, title: e.title });
    }
  return out.slice(0, 8);
}

function suggest(pins: Pin[]): string[] {
  const t = pins.find((p) => p.kind === "token");
  const w = pins.find((p) => p.kind === "wallet");
  const out: string[] = [];
  if (t) out.push(`Summarize the pinned token: supply, holder concentration, liquidity and what the contract probes found.`, `What admin capabilities does the pinned token's contract expose, and what is still unknown?`);
  if (w) out.push(`Profile the pinned wallet: what does it hold, who does it interact with, and how complete is its history?`);
  if (!t && /^0x[0-9a-fA-F]{40}$/.test(TOKEN_ADDRESS)) out.push(`Scan the $SORE token at ${TOKEN_ADDRESS} and explain its holder distribution.`);
  return out.slice(0, 4);
}
