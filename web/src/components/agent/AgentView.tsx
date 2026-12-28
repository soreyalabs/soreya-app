"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Notice } from "@/components/ui";
import { ConnectButton } from "@/components/Wallet";
import { Markdown } from "@/components/studio/Markdown";
import { useClientAccount, useTokens, payOn } from "@/hooks/useAccountState";
import { activeChain, explorerAddress } from "@/lib/config";
import { fmtSore, fmtCredit, shortAddr } from "@/lib/format";
import { AI_NOTICE } from "@/lib/models";
import type { PlanRejection, TxPlan } from "@/lib/agent/types";
import { PlanCard, RejectionCard } from "./PlanCard";

type Step = { label: string; state: "start" | "done" | "error" };
type Msg = { id: string; role: "user" | "assistant"; text: string; steps?: Step[]; plans?: TxPlan[]; rejections?: PlanRejection[]; error?: { code: string; message: string }; pending?: boolean; model?: string };
type Cfg = { configured: boolean; paused: boolean; missing: string[]; model: string | null; chainId: number; network: string; usdc: string | null; deposits: boolean; actions: string[] } | null;

const KEY = `soreya.agent.thread.2.${activeChain.id}`;
const uid = () => Math.random().toString(36).slice(2, 10);

export function AgentView() {
  const { address, chainId, isConnected } = useClientAccount();
  const [cfg, setCfg] = useState<Cfg>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Leaving the page stops the answer instead of letting it run unread.
  useEffect(() => () => abortRef.current?.abort(), []);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/agent")
      .then((r) => r.json())
      .then(setCfg)
      .catch(() => setCfg(null));
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Msg[];
      setMsgs(saved.map((m) => ({ ...m, pending: false })));
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(msgs.slice(-30)));
    } catch {}
  }, [msgs]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [msgs.length, busy]);

  const wrongChain = isConnected && chainId !== activeChain.id;
  const ready = !!cfg?.configured && !cfg.paused;

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy || !ready) return;
    const history = msgs.filter((m) => !m.error && m.text.trim()).map((m) => ({ role: m.role, text: m.text }));
    const a: Msg = { id: uid(), role: "assistant", text: "", steps: [], plans: [], rejections: [], pending: true };
    setMsgs((m) => [...m, { id: uid(), role: "user", text: q }, a]);
    setDraft("");
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patch = (fn: (m: Msg) => Msg) => setMsgs((ms) => ms.map((m) => (m.id === a.id ? fn(m) : m)));
    try {
      const res = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: q, history, account: address ?? null, chainId: chainId ?? null }), signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        patch((m) => ({ ...m, pending: false, error: j?.error ?? { code: `http_${res.status}`, message: "The agent could not start." } }));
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
          else if (e.type === "plan") patch((m) => ({ ...m, plans: [...(m.plans ?? []), e.plan] }));
          else if (e.type === "rejection") patch((m) => ({ ...m, rejections: [...(m.rejections ?? []), e.rejection] }));
          else if (e.type === "done") patch((m) => ({ ...m, pending: false, model: e.model }));
          else if (e.type === "error") patch((m) => ({ ...m, pending: false, error: { code: e.code, message: e.message } }));
        }
      }
      patch((m) => (m.pending ? { ...m, pending: false, error: m.text ? undefined : { code: "empty", message: "The stream ended without an answer." } } : m));
    } catch {
      patch((m) => ({ ...m, pending: false, error: ctrl.signal.aborted ? { code: "stopped", message: "Stopped." } : { code: "network", message: "Connection to the agent was lost." } }));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const prompts = isConnected
    ? ["Read my balances.", ...(cfg?.deposits ? ["Prepare a 25 USDC deposit into Compute Credits."] : []), "Help me revoke a token approval.", "What can this agent do?"]
    : ["What can this agent do?", "How do I revoke a token approval?"];

  return (
    <div className="agent">
      <aside className="agent__side" aria-label="Wallet">
        <div className="agent__sidehead">
          <h1 className="display agent__title">
            Plans, not promises. <span className="dim">You sign every step.</span>
          </h1>
        </div>
        <WalletPanel />
      </aside>

      <section className="agent__main" aria-label="Conversation">
        <header className="studio__bar">
          <span className="chain-chip studio__prov">
            <span className={`dot ${ready ? "dot--live" : "dot--warn"}`} aria-hidden />
            {!cfg ? "Checking agent" : cfg.configured ? (cfg.paused ? "Paused by operator" : cfg.model) : "AI provider not configured"}
          </span>
          <span className="studio__chain mono">{activeChain.name} · keys stay in your wallet</span>
          {msgs.length > 0 && (
            <button className="btn btn--sm btn--ghost" onClick={() => setMsgs([])} disabled={busy}>
              New conversation
            </button>
          )}
        </header>
        {cfg && !cfg.configured && (
          <Notice tone="warn">
            AI provider not configured on this server. Missing: <code>{cfg.missing.join(", ")}</code>.
          </Notice>
        )}
        {wrongChain && <Notice tone="warn">Your wallet is on chain {chainId}. Plans can only be signed on {activeChain.name} ({activeChain.id}); each plan offers a switch button.</Notice>}

        <div className="studio__scroll">
          {msgs.length === 0 ? (
            <div className="studio__empty">
              <p className="lede">
                Ask the agent to read balances and approvals, prepare a USDC deposit, or revoke a token approval. It builds an <b>unsigned plan</b> from live chain state and simulates it. You review exact amounts, network,
                addresses and risks, then sign in your own wallet. Nothing is ever sent by the server.
              </p>
              <div className="sugg">
                {prompts.map((s, k) => (
                  <button key={s} className="sugg__item" style={{ "--i": k } as CSSProperties} disabled={!ready || busy} onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ol className="thread">
              {msgs.map((m) =>
                m.role === "user" ? (
                  <li key={m.id} className="turn turn--user">
                    <p>{m.text}</p>
                  </li>
                ) : (
                  <li key={m.id} className="turn turn--ai is-shown">
                    {(m.steps?.length ?? 0) > 0 && (
                      <ol className="reads" aria-label="Agent actions">
                        {m.steps!.map((s) => (
                          <li key={s.label} className={`reads__s reads__s--${s.state}`}>
                            <span className="reads__chip" aria-hidden />
                            {s.label}
                            <span className="mono muted">{s.state === "start" ? "working" : s.state === "done" ? "done" : "stopped"}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    {m.text ? <Markdown text={m.text} /> : m.pending ? <p className="turn__wait"><span className="spinner" aria-hidden /> Thinking</p> : null}
                    {m.pending && m.text && <span className="caret" aria-hidden />}
                    {m.rejections?.map((r, i) => <RejectionCard key={i} reason={r.reason} code={r.code} action={r.action} />)}
                    {m.plans?.map((p) => <PlanCard key={p.id} plan={p} />)}
                    {m.error && (
                      <p className="turn__err" role="alert">
                        {m.error.message}
                      </p>
                    )}
                    {m.model && <p className="turn__meta mono">{m.model} · read-only server · {m.plans?.length ?? 0} plan</p>}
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
          <label htmlFor="agent-q" className="sr-only">
            Message the agent
          </label>
          <textarea
            id="agent-q"
            className="composer__input"
            rows={2}
            maxLength={2000}
            value={draft}
            disabled={!ready}
            placeholder={ready ? (isConnected ? "e.g. Revoke 0x… on token 0x…" : "Connect a wallet to prepare transactions, or ask to read any address") : "Agent unavailable"}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
          />
          <div className="composer__row">
            <span className="hint">Never paste a private key or seed phrase. The agent will never ask for one.</span>
            {busy ? (
              <button type="button" className="btn btn--sm" onClick={() => abortRef.current?.abort()}>
                Stop
              </button>
            ) : (
              <button type="submit" className="btn btn--sm btn--primary" disabled={!draft.trim() || !ready}>
                Send <span className="arrow" aria-hidden>→</span>
              </button>
            )}
          </div>
          <p className="composer__row hint">{AI_NOTICE}</p>
        </form>
      </section>

      <aside className="agent__guard" aria-label="Guardrails">
        <p className="label">Verified targets</p>
        <dl className="kv kv--prov agent__targets">
          <dt>Network</dt>
          <dd>
            {activeChain.name} · {activeChain.id}
          </dd>
          <dt>USDC</dt>
          <dd>{payOn(activeChain.id) ? <a className="inline-link mono" href={explorerAddress(payOn(activeChain.id)!)} target="_blank" rel="noreferrer">{shortAddr(payOn(activeChain.id))}</a> : "–"}</dd>
          <dt>Deposits</dt>
          <dd>{!cfg ? "–" : cfg.deposits ? "Open" : "Closed"}</dd>
        </dl>
        <p className="label" style={{ marginTop: 18 }}>
          Guardrails
        </p>
        <ul className="guard">
          <li>Two actions only: deposit USDC, and set one approval to zero. Everything else is refused.</li>
          <li>Plans only for the connected wallet, on {activeChain.name}.</li>
          <li>A deposit can only be USDC, to the server&apos;s deposit address.</li>
          <li>A revoke can only set the allowance to exactly zero. It can never grant one.</li>
          <li>Simulated on the server, then again from your wallet right before signing.</li>
          <li>Plans expire after 2 minutes.</li>
          <li>The server has no keys and never sends a transaction.</li>
        </ul>
        <p className="hint" style={{ marginTop: 14 }}>
          Uses the shared AI Studio limits. <Link className="inline-link" href="/docs#agent">How the agent works</Link>
        </p>
      </aside>
    </div>
  );
}

function WalletPanel() {
  const { address, isConnected } = useClientAccount();
  const t = useTokens(address);
  if (!isConnected)
    return (
      <div className="wpanel">
        <p className="hint">Connect a wallet to prepare transactions. Reading any address works without one.</p>
        <ConnectButton />
      </div>
    );
  return (
    <div className="wpanel">
      <dl className="kv kv--prov">
        <dt>Wallet</dt>
        <dd className="mono">{shortAddr(address)}</dd>
        <dt>USDC</dt>
        <dd>{fmtCredit(t.usdc)}</dd>
        <dt>SORE</dt>
        <dd>{fmtSore(t.sore, 2)}</dd>
      </dl>
    </div>
  );
}
