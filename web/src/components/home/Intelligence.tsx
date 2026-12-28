"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { encodeFunctionData, erc20Abi, formatEther, isAddress, parseUnits, type Address } from "viem";
import { ActivityMap } from "@/components/intel/ActivityMap";
import { Split } from "@/components/Split";
import { Sk } from "@/components/ui";
import { useTokenScan, useWalletIntel } from "@/hooks/useIntel";
import { useClientAccount, payOn } from "@/hooks/useAccountState";
import { activeChain, TOKEN_ADDRESS, TOKEN_CONFIGURED } from "@/lib/config";
import { fmtAmount, fmtInt, fmtPct, has, type Fact } from "@/lib/intel";
import { useOnScreen } from "@/lib/motion";
import { shortAddr } from "@/lib/format";

const TOOLS = [
  { id: "scanner", name: "Token Scanner", say: "Paste a token. Get its holders, pools and admin functions, each marked with where the number came from.", href: "/scanner", go: "Open Token Scanner" },
  { id: "wallet", name: "Wallet Intelligence", say: "Read any address: what it holds, when it moves, who it deals with. Unsampled days stay blank.", href: "/wallet", go: "Open Wallet Intelligence" },
  { id: "studio", name: "AI Studio", say: "Ask in plain language. Every claim carries a citation back to the reading it rests on.", href: "/studio", go: "Open AI Studio" },
  { id: "arena", name: "Model Arena", say: "Two models get the same words and the same evidence. You judge the answers; timings are measured.", href: "/arena", go: "Open Model Arena" },
  { id: "agent", name: "Onchain Agent", say: "Ask it to deposit USDC or take back an approval. It returns an unsigned plan. Your wallet signs, or nothing happens.", href: "/agent", go: "Open Onchain Agent" },
] as const;

export function Intelligence() {
  const root = useRef<HTMLElement>(null);
  const on = useOnScreen(root, "0px");
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (on) setSeen(true);
  }, [on]);
  const [i, setI] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const tool = TOOLS[i];

  const pick = (n: number, focus = false) => {
    setI(n);
    const el = tabs.current[n];
    if (focus) el?.focus();
    el?.parentElement?.scrollTo({ left: el.offsetLeft - 16, behavior: "smooth" });
  };
  const key = (e: KeyboardEvent) => {
    const n = TOOLS.length;
    const to = e.key === "ArrowDown" || e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowUp" || e.key === "ArrowLeft" ? (i + n - 1) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    pick(to, true);
  };

  return (
    <section ref={root} className="iq" aria-labelledby={`${id}-t`}>
      <div className="wrap iq__head">
        <Split id={`${id}-t`} className="statement" text={"Five instruments.\n~All of them show their readings."} />
        <p className="lede reveal">They work on any address on the network, not only SOREYA, and they are open now. The previews here use live data where they can and say so where they don&apos;t.</p>
      </div>
      <div className="wrap iq__body">
        <div className="iq__list" role="tablist" aria-label="Intelligence tools" onKeyDown={key}>
          {TOOLS.map((t, n) => (
            <button key={t.id} ref={(el) => void (tabs.current[n] = el)} id={`${id}-tab-${t.id}`} role="tab" aria-selected={n === i} aria-controls={`${id}-panel`} tabIndex={n === i ? 0 : -1} className={n === i ? "on" : ""} onClick={() => pick(n)}>
              <span className="iq__name">{t.name}</span>
            </button>
          ))}
        </div>
        <div className="iq__stage" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tool.id}`} tabIndex={0}>
          <p className="iq__say">{tool.say}</p>
          <div className="iq__view" key={tool.id}>
            {tool.id === "scanner" && <ScannerPreview live={seen} />}
            {tool.id === "wallet" && <WalletPreview live={seen} fallback={TOKEN_ADDRESS || undefined} />}
            {tool.id === "studio" && <StudioPreview live={seen} />}
            {tool.id === "arena" && <ArenaPreview />}
            {tool.id === "agent" && <AgentPreview />}
          </div>
          <Link href={tool.id === "studio" || tool.id === "arena" ? `${tool.href}${TOKEN_CONFIGURED ? `?token=${TOKEN_ADDRESS}` : ""}` : tool.href} className="iq__go">
            {tool.go}
          </Link>
        </div>
      </div>
    </section>
  );
}

function AddressGo({ label, to, placeholder, action }: { label: string; to: string; placeholder: string; action: string }) {
  const router = useRouter();
  const id = useId();
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const a = v.trim();
    if (!isAddress(a, { strict: false })) return setErr("That isn't a 0x address.");
    router.push(`${to}${a}`);
  };
  return (
    <form className="iq__form" onSubmit={submit} noValidate>
      <label htmlFor={id}>{label}</label>
      <div>
        <input id={id} value={v} onChange={(e) => (setV(e.target.value), setErr(""))} placeholder={placeholder} spellCheck={false} autoComplete="off" aria-invalid={!!err} aria-describedby={`${id}-e`} />
        <button type="submit">{action}</button>
      </div>
      <p id={`${id}-e`} role="status">
        {err}
      </p>
    </form>
  );
}

const Unread = ({ children }: { children: string }) => <p className="iq__unread">{children}</p>;

// ── Scanner: the live supply of $SORE as one strip ──
function ScannerPreview({ live }: { live: boolean }) {
  const s = useTokenScan(live ? TOKEN_ADDRESS : undefined);
  const [hot, setHot] = useState(0);
  const id = s.identity.data, h = s.holders.data?.holders;
  const list = has(h) ? h.value.slice(0, 8) : [];
  const sym = id && has(id.symbol) ? id.symbol.value : "SORE";
  const cur = list[Math.min(hot, list.length - 1)];
  const sig = s.contract.data?.signals.filter((x) => ["proxy", "owner", "source"].includes(x.id)) ?? [];
  if (!TOKEN_CONFIGURED)
    return (
      <div className="pv pv--scan">
        <Unread>{`$SORE isn't on ${activeChain.name} yet. Any other token there can be scanned.`}</Unread>
        <AddressGo label="Scan a token" to="/scanner?token=" placeholder="0x token address" action="Scan" />
      </div>
    );
  if (s.identity.isError || s.holders.isError || (h && !has(h))) return <Unread>The scan didn&apos;t come back. The full tool shows which source failed.</Unread>;
  return (
    <div className="pv pv--scan">
      <div className="pv__big">
        {cur ? (
          <>
            <p className="pv__fig">{fmtPct(cur.share)}</p>
            <p className="pv__sub">
              of {sym} supply at <span className="mono">{shortAddr(cur.address)}</span>, {cur.isContract ? "a contract" : "a wallet"}
            </p>
          </>
        ) : (
          <>
            <p className="pv__fig"><Sk w="4em" /></p>
            <p className="pv__sub">Reading holders of $SORE</p>
          </>
        )}
      </div>
      <div className="pv__strip" role="group" aria-label={`Largest holders of ${sym}`}>
        {list.map((x, n) => (
          <button
            key={x.address}
            type="button"
            className={n === hot ? "on" : ""}
            style={{ "--w": Math.max(x.share, 0.02) } as CSSProperties}
            onPointerEnter={() => setHot(n)}
            onFocus={() => setHot(n)}
            onClick={() => setHot(n)}
            aria-label={`${shortAddr(x.address)}, ${fmtPct(x.share)}`}
          />
        ))}
      </div>
      <p className="pv__src">{list.length ? `${list.length} largest holders, each balance re-read over RPC at block ${fmtInt(Number(id!.block))}. Narrow segments are widened to stay selectable.` : " "}</p>
      <dl className="pv__rows">
        {sig.map((x) => (
          <div key={x.id}>
            <dt>{x.label}</dt>
            <dd>{x.word ?? x.state}</dd>
          </div>
        ))}
      </dl>
      <AddressGo label="Scan another token" to="/scanner?token=" placeholder="0x token address" action="Scan" />
    </div>
  );
}

// ── Wallet: a real address, 26 weeks of days ──
function WalletPreview({ live, fallback }: { live: boolean; fallback: Address | undefined }) {
  const { address } = useClientAccount();
  const a = address ?? fallback;
  const w = useWalletIntel(live ? a : undefined);
  const p = w.profile.data, act = w.activity.data?.activity;
  if (!a)
    return (
      <div className="pv pv--wallet">
        <Unread>No address to show yet. Connect a wallet, or paste one below.</Unread>
        <AddressGo label="Read an address" to="/wallet?address=" placeholder="0x address" action="Read" />
      </div>
    );
  const failed = w.profile.isError || w.activity.isError || (act && !has(act));
  return (
    <div className="pv pv--wallet">
      <div className="pv__big">
        <p className="pv__fig pv__fig--sm mono">{shortAddr(a)}</p>
        <p className="pv__sub">{address ? "Your connected wallet." : "The $SORE token contract."}</p>
      </div>
      {failed ? (
        <Unread>The indexer didn&apos;t answer, so the calendar stays empty.</Unread>
      ) : (
        <>
          <dl className="pv__rows pv__rows--3">
            <div>
              <dt>OKB</dt>
              <dd>{p && has(p.ethBalance) ? Number(formatEther(p.ethBalance.value)).toFixed(4) : <Sk />}</dd>
            </div>
            <div>
              <dt>Sent</dt>
              <dd>{p && has(p.nonce) ? fmtInt(p.nonce.value) : <Sk />}</dd>
            </div>
            <div>
              <dt>Contract calls</dt>
              <dd>{has(act) ? fmtInt(act.value.contractCalls) : <Sk />}</dd>
            </div>
          </dl>
          {has(act) ? <ActivityMap a={act.value} /> : <div className="pv__wait" aria-hidden />}
        </>
      )}
      <AddressGo label="Read another address" to="/wallet?address=" placeholder="0x address" action="Read" />
    </div>
  );
}

// ── Studio: how a sentence is tied to a reading ──
function StudioPreview({ live }: { live: boolean }) {
  const s = useTokenScan(live ? TOKEN_ADDRESS : undefined);
  const [hot, setHot] = useState<number | null>(0);
  const id = s.identity.data, h = s.holders.data;
  const src = (f: Fact<unknown> | undefined) => (f === undefined ? "Reading" : f.status === "verified" ? "Read over RPC" : f.status === "indexed" ? "From the indexer" : f.status === "derived" ? "Derived" : "Unavailable");
  const supply = id && has(id.totalSupply) ? `${fmtAmount(id.totalSupply.value, 18, 0)} SORE` : undefined;
  const count = id && has(id.holderCount) ? fmtInt(id.holderCount.value) : undefined;
  const top = h && has(h.concentration) ? fmtPct(h.concentration.value.top1) : undefined;
  const rows = [
    { k: "Total supply", v: supply, s: src(id?.totalSupply) },
    { k: "Holders", v: count, s: src(id?.holderCount) },
    { k: "Largest holder", v: top, s: src(h?.concentration) },
    { k: "USD price", v: "not in the report", s: "Never estimated" },
  ];
  const claims: { t: string; r: number[] }[] = [
    { t: supply ? `The supply is ${supply}.` : "Reading the supply.", r: [0] },
    { t: count && top ? `It has ${count} holders, and the largest has ${top}.` : "Reading the holders.", r: [1, 2] },
    { t: "Its price isn't available in this report.", r: [3] },
  ];
  if (!TOKEN_CONFIGURED) return <Unread>{`Ask about any token or wallet on ${activeChain.name}. Every figure in the answer points to the reading it came from.`}</Unread>;
  return (
    <div className="pv pv--studio">
      <div className="pv__answer">
        <p className="pv__q">Summarise $SORE.</p>
        <p className="pv__claims">
          {claims.map((c, n) => (
            <button key={n} type="button" className={hot === n ? "on" : ""} onPointerEnter={() => setHot(n)} onFocus={() => setHot(n)} onClick={() => setHot(n)} aria-pressed={hot === n}>
              {c.t} <sup>E1</sup>
            </button>
          ))}
        </p>
      </div>
      <dl className="pv__ev">
        {rows.map((r, n) => (
          <div key={r.k} className={hot !== null && claims[hot].r.includes(n) ? "on" : ""}>
            <dt>{r.k}</dt>
            <dd>
              {r.v ?? <Sk />}
              <span>{r.s}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="pv__src">Demonstration of the citation format. The wording is fixed and the facts are live; no model was called to show you this.</p>
    </div>
  );
}

// ── Arena: what each lane is given ──
type ArenaCfg = { configured: boolean; lanes: { lane: string; model: string; label: string }[]; settings: { effort: string; maxTokens: number; tools: string }; limits: { questionChars: number; unitsPerRun: number; answersPer10Min: number } };
function ArenaPreview() {
  const [cfg, setCfg] = useState<ArenaCfg | null | undefined>(undefined);
  const [q, setQ] = useState("What admin capabilities does this contract expose?");
  const [fp, setFp] = useState("");
  const id = useId();
  useEffect(() => {
    let ok = true;
    fetch("/api/arena")
      .then((r) => r.json())
      .then((c) => ok && setCfg(Array.isArray(c?.lanes) ? c : null))
      .catch(() => ok && setCfg(null));
    return () => void (ok = false);
  }, []);
  const bytes = useMemo(() => new TextEncoder().encode(q), [q]);
  useEffect(() => {
    let ok = true;
    crypto.subtle
      ?.digest("SHA-256", bytes)
      .then((d) => ok && setFp([...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join(" ")))
      .catch(() => ok && setFp(""));
    return () => void (ok = false);
  }, [bytes]);
  if (cfg === null) return <Unread>The Arena configuration didn&apos;t load. The tool itself will say why.</Unread>;
  return (
    <div className="pv pv--arena">
      <label htmlFor={id} className="pv__qlabel">
        Type a question. Both lanes receive exactly this.
      </label>
      <textarea id={id} rows={2} maxLength={cfg?.limits.questionChars ?? 600} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="pv__lanes">
        {(cfg?.lanes ?? [{ lane: "a" }, { lane: "b" }]).map((l) => (
          <div key={l.lane}>
            <p className="pv__model">{"label" in l ? (l as ArenaCfg["lanes"][number]).label : <Sk w="7em" />}</p>
            <p className="pv__got">{q || "Nothing yet"}</p>
            <p className="pv__fp mono">
              {bytes.length} bytes{fp && `, ${fp}`}
            </p>
          </div>
        ))}
      </div>
      <p className="pv__src">
        {cfg ? `${cfg.settings.effort[0].toUpperCase()}${cfg.settings.effort.slice(1)} effort, ${fmtInt(cfg.settings.maxTokens)} tokens at most, no tools. ` : ""}The fingerprint is the start of the question&apos;s SHA-256. Nothing is sent from this page; a run happens in the Arena and counts as {cfg?.limits.unitsPerRun ?? 2} answers.
      </p>
    </div>
  );
}

// ── Agent: the exact call behind a plan, encoded locally and unsigned ──
function AgentPreview() {
  const id = useId();
  const [act, setAct] = useState<"revoke" | "deposit">("revoke");
  const [amount, setAmount] = useState("25");
  const usdc = payOn(activeChain.id);
  const ok = /^\d{1,9}(\.\d{1,6})?$/.test(amount);
  if (!usdc) return <Unread>USDC isn&apos;t on this network.</Unread>;
  const other: Address = "0x000000000000000000000000000000000000dEaD";
  const s =
    act === "revoke"
      ? { fn: "approve", what: "Take back a spender's permission to move USDC", data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [other, 0n] }) }
      : { fn: "transfer", what: `Deposit ${ok ? amount : "an amount of"} USDC into Compute Credits`, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [other, ok ? parseUnits(amount, 6) : 0n] }) };
  return (
    <div className="pv pv--agent">
      <div className="pv__acts" role="radiogroup" aria-label="Action">
        {(["revoke", "deposit"] as const).map((a) => (
          <label key={a} className={act === a ? "on" : ""}>
            <input type="radio" name={`${id}-act`} checked={act === a} onChange={() => setAct(a)} />
            {a[0].toUpperCase() + a.slice(1)}
          </label>
        ))}
        {act === "deposit" && <input className="pv__amt" aria-label="USDC amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </div>
      <ol className="pv__plan">
        <li>
          <p className="pv__what">{s.what}</p>
          <p className="pv__to">
            <b className="mono">{s.fn}</b> on <span className="mono">{shortAddr(usdc)}</span>, value 0 OKB
          </p>
          <p className="pv__data mono" aria-label={`Calldata starting ${s.data.slice(0, 10)}`}>
            <b>{s.data.slice(0, 10)}</b>
            {s.data.slice(10)}
          </p>
        </li>
      </ol>
      <p className="pv__src">Encoded in this page against a burn address, so it shows the shape and can&apos;t be used. In the app, the agent reads your real state, simulates the call, and your wallet decides.</p>
    </div>
  );
}
