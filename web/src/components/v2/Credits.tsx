"use client";

import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { erc20Abi, parseUnits, type Hex } from "viem";
import { useSwitchChain, useWriteContract } from "wagmi";
import { Sk } from "@/components/ui";
import { ConnectButton } from "@/components/Wallet";
import { useClientAccount, useTokens } from "@/hooks/useAccountState";
import { api, useMyCredits, useSignIn, type Credits, type Entry } from "@/hooks/useCredits";
import { activeChain, explorerTx } from "@/lib/config";
import { fmtCredit, friendlyError } from "@/lib/format";
import { OPERATOR } from "@/lib/legal";
import { PAY } from "@/lib/v2";

const KIND: Record<Entry["kind"], string> = { deposit: "Deposit", inference: "Model answer", gpu: "GPU time", refund: "Refund", adjustment: "Adjustment" };

/** Connect, then sign in, then whatever is inside. */
export function NeedsAccount({ children, why }: { children: ReactNode; why: string }) {
  const { address } = useClientAccount();
  const { me, other, data, isPending } = useMyCredits();
  const { signIn, busy, error } = useSignIn();
  if (me) return <>{children}</>;
  return (
    <div className="gate">
      <p className="plain">{data && !data.ledger ? "Accounts aren't available yet: the credit ledger isn't connected." : !address ? why : other ? "You're signed in with another wallet. Sign in with this one to continue." : `${why} Signing in is a message, not a transaction.`}</p>
      {data && !data.ledger ? null : !address ? (
        <ConnectButton />
      ) : (
        <button className="btn btn--primary btn--sm" onClick={signIn} disabled={busy || isPending}>
          {busy ? "Check your wallet" : "Sign in with wallet"}
        </button>
      )}
      {error && (
        <p className="gate__err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Closed({ blocks, what }: { blocks: string[]; what: string }) {
  if (blocks.length === 0) return null;
  return (
    <div className="closed" role="note">
      <p>{what}</p>
      <ul>
        {blocks.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
    </div>
  );
}

export function CreditsPage() {
  const { data, me, isError } = useMyCredits();
  const { signOut } = useSignIn();
  const test = data?.network.testnet;
  return (
    <div className="v2app">
      <header className="v2app__head">
        <h1>
          Compute Credits. <span>{me ? `${(Math.floor(Number(me.available) / 10_000) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })} USDC free to use.` : "One USDC balance."}</span>
        </h1>
        <p>{test ? "Deposits here are Circle's test USDC on X Layer Testnet. It has no value." : "Deposits are USDC on X Layer. Every charge is a line in the ledger below."}</p>
      </header>
      {isError && <p className="plain">Credits didn&apos;t load. Check your connection and try again.</p>}
      {data && <Closed blocks={data.deposits.blocks} what="Deposits aren't open." />}
      <NeedsAccount why="Connect the wallet you deposit from to see its credit.">
        {me && data && (
          <>
            <dl className="nums">
              <div>
                <dt>Free to use</dt>
                <dd>{fmtCredit(me.available)}</dd>
              </div>
              <div>
                <dt>Reserved</dt>
                <dd>{fmtCredit(me.held)}</dd>
              </div>
              <div>
                <dt>Total</dt>
                <dd>{fmtCredit(me.balance)}</dd>
              </div>
            </dl>
            <div className="v2cols">
              <section aria-labelledby="cr-dep">
                <h2 id="cr-dep">Deposit USDC</h2>
                {data.deposits.open ? <Deposit c={data} /> : <p className="plain">Opens when the items above are settled.</p>}
              </section>
              <section aria-labelledby="cr-ref">
                <h2 id="cr-ref">Refund unused credit</h2>
                <Refund available={me.available} refunds={me.refunds} />
              </section>
            </div>
            <section aria-labelledby="cr-led">
              <h2 id="cr-led">Ledger</h2>
              <Ledger entries={me.entries} />
            </section>
            <button type="button" className="v2go" style={{ background: "none", border: 0, borderBottom: "1px solid #6c6c6c", justifySelf: "start", cursor: "pointer" }} onClick={signOut}>
              Sign out
            </button>
          </>
        )}
      </NeedsAccount>
    </div>
  );
}

type Claim = { state: "pending"; have: number; need: number } | { state: "credited"; amount: string; already: boolean } | { state: "rejected"; reason: string };
const KEY = `soreya.deposit.pending.${activeChain.id}`;


function Deposit({ c }: { c: Credits }) {
  const id = useId();
  const qc = useQueryClient();
  const { address, chainId } = useClientAccount();
  const { usdc } = useTokens(address);
  const { switchChain, isPending: switching } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const [amount, setAmount] = useState("");
  const [hash, setHash] = useState("");
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err" | "wait"; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const claim = async (h: string) => {
    clearTimeout(timer.current);
    try {
      const r = await api<Claim>("/api/credits/deposit", { hash: h });
      if (r.state === "credited") {
        setMsg({ tone: "ok", text: r.already ? "Already credited earlier." : `${fmtCredit(r.amount)} USDC credited.` });
        setHash("");
        try {
          localStorage.removeItem(KEY);
        } catch {}
        qc.invalidateQueries({ queryKey: ["credits"] });
      } else if (r.state === "rejected") {
        setMsg({ tone: "err", text: r.reason });
        setHash("");
        try {
          localStorage.removeItem(KEY);
        } catch {}
      } else {
        setMsg({ tone: "wait", text: r.have === 0 ? "Waiting for the chain to see it." : `${r.have} of ${r.need} confirmations.` });
        timer.current = setTimeout(() => claim(h), 4000);
      }
    } catch (e) {
      setMsg({ tone: "err", text: friendlyError(e) });
      timer.current = setTimeout(() => claim(h), 10_000);
    }
  };
  // A deposit sent before a reload is picked up again.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved && /^0x[0-9a-f]{64}$/i.test(saved)) {
        setHash(saved);
        claim(saved);
      }
    } catch {}
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!c.token.address || !c.deposits.address) return;
    if (!/^\d{1,9}(\.\d{1,6})?$/.test(amount.trim())) return setMsg({ tone: "err", text: "Enter an amount with at most six decimals." });
    const v = parseUnits(amount.trim(), PAY.decimals);
    if (v < 1_000_000n) return setMsg({ tone: "err", text: "The smallest deposit is 1 USDC." });
    if (usdc !== undefined && v > usdc) return setMsg({ tone: "err", text: `This wallet holds ${fmtCredit(usdc)} USDC.` });
    setBusy(true);
    setMsg({ tone: "wait", text: "Confirm the transfer in your wallet." });
    try {
      const h: Hex = await writeContractAsync({ address: c.token.address, abi: erc20Abi, functionName: "transfer", args: [c.deposits.address, v], chainId: activeChain.id });
      try {
        localStorage.setItem(KEY, h);
      } catch {}
      setHash(h);
      setAmount("");
      claim(h);
    } catch (err) {
      setMsg({ tone: "err", text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  };
  const wrong = chainId !== undefined && chainId !== activeChain.id;

  return (
    <div className="cform">
      <form onSubmit={send} noValidate>
        <label htmlFor={`${id}-a`}>Amount in USDC{usdc !== undefined && `, ${fmtCredit(usdc)} in this wallet`}</label>
        <div className="cform__row">
          <input id={`${id}-a`} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="25" />
          {wrong ? (
            <button type="button" className="btn btn--sm" disabled={switching} onClick={() => switchChain({ chainId: activeChain.id })}>
              {switching ? "Switching" : `Switch to ${activeChain.name}`}
            </button>
          ) : (
            <button className="btn btn--primary btn--sm" disabled={busy || !amount.trim() || !!hash}>
              {busy ? "Check your wallet" : "Send deposit"}
            </button>
          )}
        </div>
      </form>
      <p className={`cform__msg ${msg ? `is-${msg.tone}` : ""}`} role="status">
        {msg?.text}{" "}
        {hash && explorerTx(hash) && (
          <a href={explorerTx(hash)} target="_blank" rel="noreferrer">
            Transaction
          </a>
        )}
      </p>
      <p className="mk__note">
        Goes to <span className="mono">{c.deposits.address}</span>. Only USDC on {activeChain.name} counts, from this wallet. Other tokens sent there create no credit.
        {OPERATOR && (
          <>
            {" "}
            By depositing you accept the <Link href="/terms">Terms</Link> and <Link href="/refunds">Refund Policy</Link>.
          </>
        )}
      </p>
      <details className="cform__more">
        <summary>I already sent it</summary>
        <form
          className="cform__row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^0x[0-9a-f]{64}$/i.test(manual.trim())) return setMsg({ tone: "err", text: "That isn't a transaction hash." });
            setMsg({ tone: "wait", text: "Checking the chain." });
            claim(manual.trim());
          }}
        >
          <input aria-label="Transaction hash" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="0x transaction hash" spellCheck={false} autoComplete="off" className="mono" />
          <button className="btn btn--sm">Check</button>
        </form>
      </details>
    </div>
  );
}

function Refund({ available, refunds }: { available: string; refunds: { id: string; amount: string; status: string; at: string }[] }) {
  const id = useId();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const waiting = refunds.find((r) => r.status === "requested");
  const act = async (body: object) => {
    setBusy(true);
    setMsg("");
    try {
      await api("/api/credits/refund", body);
      setAmount("");
      await qc.invalidateQueries({ queryKey: ["credits"] });
    } catch (e) {
      setMsg(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  if (waiting)
    return (
      <div className="cform">
        <p className="plain">{fmtCredit(waiting.amount)} USDC is reserved for your refund. It is paid by hand to this wallet, then proven on-chain before the ledger closes it.</p>
        <button className="btn btn--sm" disabled={busy} onClick={() => act({ cancel: waiting.id })}>
          Cancel refund
        </button>
        <p className="cform__msg is-err" role="status">{msg}</p>
      </div>
    );
  return (
    <form
      className="cform"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^\d{1,9}(\.\d{1,6})?$/.test(amount.trim())) return setMsg("Enter an amount with at most six decimals.");
        act({ amount: parseUnits(amount.trim(), PAY.decimals).toString() });
      }}
    >
      <label htmlFor={`${id}-r`}>Amount in USDC, up to {fmtCredit(available)}</label>
      <div className="cform__row">
        <input id={`${id}-r`} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
        <button className="btn btn--sm" disabled={busy || BigInt(available) === 0n || !amount.trim()}>
          Request refund
        </button>
      </div>
      <p className="cform__msg is-err" role="status">{msg}</p>
    </form>
  );
}

function Ledger({ entries }: { entries: Entry[] }) {
  if (entries.length === 0) return <p className="plain">Nothing yet. Your first deposit will be the first line.</p>;
  const note = (e: Entry) =>
    e.kind === "inference" ? `${String(e.meta.model).replace("claude-", "").replaceAll("-", " ")}, ${Number(e.meta.input).toLocaleString("en-US")} in, ${Number(e.meta.output).toLocaleString("en-US")} out${e.meta.estimated ? ", estimated" : ""}` : e.kind === "gpu" ? `${e.meta.gpu}, ${Math.ceil(Number(e.meta.seconds) / 60)} min` : "";
  return (
    <div className="table-wrap">
      <table className="t">
        <caption className="sr-only">Every credit entry, newest first</caption>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">What</th>
            <th scope="col" className="r">USDC</th>
            <th scope="col" className="r">Balance</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <td>{new Date(e.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
              <td>
                {KIND[e.kind]} <span className="muted">{note(e)}</span>
                {typeof e.meta.tx === "string" && explorerTx(e.meta.tx) && (
                  <a className="inline-link" href={explorerTx(e.meta.tx)} target="_blank" rel="noreferrer">
                    {" "}Transaction
                  </a>
                )}
              </td>
              <td className={`r mono ${e.amount.startsWith("-") ? "" : "mint"}`}>{fmtCredit(e.amount)}</td>
              <td className="r mono">{fmtCredit(e.after)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Small balance line for other pages. */
export function CreditLine() {
  const { me, data } = useMyCredits();
  if (!data) return <Sk w="8em" />;
  if (!me) return <Link className="v2go" href="/app/credits">Set up credits</Link>;
  return (
    <span>
      {fmtCredit(me.available)} USDC free.{" "}
      <Link className="v2go" href="/app/credits">
        Credits
      </Link>
    </span>
  );
}
