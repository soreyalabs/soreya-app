"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Markdown } from "@/components/studio/Markdown";
import { useMyCredits } from "@/hooks/useCredits";
import { fmtCredit } from "@/lib/format";
import { AI_NOTICE, chargeFor, MODELS } from "@/lib/models";
import { Closed, CreditLine, NeedsAccount } from "./Credits";

type Turn = { role: "user" | "assistant"; text: string; meta?: string; error?: string };
const OUT = [500, 1000, 2000, 4000, 8000];

/** Paid chat. The most a request could cost is reserved first; the real cost is charged and the rest comes back. */
export function Console() {
  const id = useId();
  const qc = useQueryClient();
  const { data, me } = useMyCredits();
  const [model, setModel] = useState(MODELS[1].id);
  const [max, setMax] = useState(2);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const running = useRef<string | null>(null);
  // Leaving the page stops the answer, so nothing more is charged.
  useEffect(() => () => ctrl.current?.abort(), []);
  const end = useRef<HTMLDivElement>(null);
  const m = MODELS.find((x) => x.id === model)!;
  const open = !!data?.inference.open;

  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [turns.length]);

  const good = turns.filter((t) => !t.error && t.text.trim());
  const guess = Math.ceil((good.reduce((n, t) => n + t.text.length, 0) + draft.length) / 3.2) + 120;
  const most = chargeFor(m, guess, OUT[max], BigInt(data?.inference.markupBps ?? 0));

  const send = async () => {
    const q = draft.trim();
    if (!q || busy || !open || !me) return;
    const history = good.map(({ role, text }) => ({ role, text }));
    while (history.length && history[0].role !== "user") history.shift();
    const clean = history.filter((t, i) => i === 0 || t.role !== history[i - 1].role);
    if (clean.length && clean[clean.length - 1].role === "user") clean.pop();
    setTurns((t) => [...t, { role: "user", text: q }, { role: "assistant", text: "" }]);
    setDraft("");
    setBusy(true);
    const patch = (fn: (t: Turn) => Turn) => setTurns((ts) => ts.map((t, i) => (i === ts.length - 1 ? fn(t) : t)));
    ctrl.current = new AbortController();
    running.current = crypto.randomUUID();
    try {
      const r = await fetch("/api/models/chat", { method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.current.signal, body: JSON.stringify({ id: running.current, model, maxTokens: OUT[max], messages: [...clean, { role: "user", text: q }] }) });
      if (!r.ok || !r.body) {
        const j = await r.json().catch(() => null);
        return patch((t) => ({ ...t, error: j?.error?.message ?? "The answer couldn't start." }));
      }
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        for (let k; (k = buf.indexOf("\n\n")) >= 0; ) {
          const line = buf.slice(0, k);
          buf = buf.slice(k + 2);
          if (!line.startsWith("data: ")) continue;
          const e = JSON.parse(line.slice(6));
          if (e.type === "text") patch((t) => ({ ...t, text: t.text + e.delta }));
          else if (e.type === "done" && e.stopReason === "stopped") patch((t) => ({ ...t, meta: `Stopped. ${fmtCredit(e.cost)} USDC for what was delivered.` }));
          else if (e.type === "done") patch((t) => ({ ...t, meta: `${m.name}, ${Number(e.input).toLocaleString("en-US")} tokens in, ${Number(e.output).toLocaleString("en-US")} out, ${fmtCredit(e.cost)} USDC` }));
          else if (e.type === "error") patch((t) => ({ ...t, error: e.message }));
        }
      }
    } catch {
      const stopped = !!ctrl.current?.signal.aborted;
      patch((t) => ({ ...t, meta: stopped ? "Stopped. The ledger shows what was charged." : undefined, error: stopped ? undefined : "The connection was lost. Check the ledger for what was charged." }));
    } finally {
      setBusy(false);
      ctrl.current = null;
      running.current = null;
      setTimeout(() => qc.invalidateQueries({ queryKey: ["credits"] }), 800);
    }
  };

  // Ask the server to stop, then keep reading: the stream ends with the exact charge. Leave only if it never does.
  const stop = () => {
    const c = ctrl.current;
    const id = running.current;
    if (!c || !id) return;
    fetch("/api/models/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stop: id }) }).catch(() => {});
    setTimeout(() => ctrl.current === c && c.abort(), 6000);
  };

  return (
    <section className="con" aria-label="Paid model console">
      {data && <Closed blocks={data.inference.blocks} what="Paid answers aren't open." />}
      <NeedsAccount why="Paid answers draw on your Compute Credits.">
        <div className="con__bar">
          <div className="mk__floors" role="radiogroup" aria-label="Model">
            {MODELS.map((x) => (
              <label key={x.id} className={model === x.id ? "on" : ""}>
                <input type="radio" name={`${id}-m`} checked={model === x.id} onChange={() => setModel(x.id)} />
                {x.name}
              </label>
            ))}
          </div>
          <label className="con__max">
            Longest answer{" "}
            <select value={max} onChange={(e) => setMax(Number(e.target.value))}>
              {OUT.map((o, i) => (
                <option key={o} value={i}>
                  {o.toLocaleString("en-US")} tokens
                </option>
              ))}
            </select>
          </label>
          <CreditLine />
        </div>
        {turns.length > 0 && (
          <ol className="con__thread" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i} className={`con__turn con__turn--${t.role}`}>
                {t.role === "user" ? <p>{t.text}</p> : t.text ? <Markdown text={t.text} /> : !t.error && busy ? <p className="muted">Working</p> : null}
                {t.error && <p className="cform__msg is-err" role="alert">{t.error}</p>}
                {t.meta && <p className="con__meta">{t.meta}</p>}
              </li>
            ))}
          </ol>
        )}
        <div ref={end} />
        <form
          className="con__form"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label htmlFor={`${id}-q`} className="sr-only">
            Message
          </label>
          <textarea
            id={`${id}-q`}
            rows={3}
            maxLength={20_000}
            value={draft}
            disabled={!open}
            placeholder={open ? "Ask anything" : "Paid answers aren't open"}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <div className="con__send">
            <span>Reserves about {fmtCredit(most)} USDC at most, then charges what it used.</span>
            {busy ? (
              <button type="button" className="btn btn--sm" onClick={stop}>
                Stop
              </button>
            ) : (
              <button className="btn btn--sm btn--primary" disabled={!open || !draft.trim()}>
                Send
              </button>
            )}
          </div>
          <p className="mk__note">{AI_NOTICE}</p>
        </form>
      </NeedsAccount>
    </section>
  );
}
