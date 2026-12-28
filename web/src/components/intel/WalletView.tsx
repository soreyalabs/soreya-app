"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { DataHead, Notice, Panel } from "@/components/ui";
import { useIndexing, useRecent, useWalletIntel } from "@/hooks/useIntel";
import { useClientAccount } from "@/hooks/useAccountState";
import { activeChain, explorerAddress, explorerTx } from "@/lib/config";
import { fmtAgo, fmtAmount, fmtInt, fmtPct, fmtUtc, has, type Activity } from "@/lib/intel";
import { methodName } from "@/lib/intel/methods";
import { fmtEth, shortAddr } from "@/lib/format";
import { ActivityMap } from "./ActivityMap";
import { Addr } from "./Addr";
import { AddressForm } from "./AddressForm";
import { Fv, Prov, ProvLegend } from "./Prov";
import { SkBlock, Unavail } from "./ScannerView";
import { TraceMap } from "./TraceMap";

const KIND = { eoa: "Externally owned account", contract: "Smart contract", delegated: "EOA with EIP-7702 delegation" } as const;

export function WalletView() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const address = params.get("address") ?? undefined;
  const w = useWalletIntel(address);
  const cov = useIndexing("wallet", w.address);
  const recent = useRecent("wallet");
  const { address: me } = useClientAccount();
  const p = w.profile.data;
  const act = w.activity.data && has(w.activity.data.activity) ? w.activity.data.activity.value : undefined;
  const holdings = w.holdings.data && has(w.holdings.data) ? w.holdings.data.value : undefined;
  const nonce = p && has(p.nonce) ? p.nonce.value : undefined;
  const sentIndexed = act?.sent;
  const coverage = nonce !== undefined && sentIndexed !== undefined && nonce > 0 ? Math.min(1, sentIndexed / nonce) : undefined;

  useEffect(() => {
    if (p) recent.push(p.address, shortAddr(p.address));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.address]);

  const picks = [...(me ? [{ address: me, label: "My wallet" }] : []), ...recent.list.filter((r) => r.address.toLowerCase() !== me?.toLowerCase())];
  const go = (a: string) => router.push(`${path}?address=${a}`, { scroll: false });

  return (
    <div className="wrap page intel">
      <DataHead
        label="Wallet Intelligence"
        sentence={
          !w.address ? (
            <>
              Read any address on <b>{activeChain.name}</b>: balances, holdings, history and who it deals with. <span>Read-only. Nothing is signed.</span>
            </>
          ) : !p ? undefined : (
            <>
              <b>{shortAddr(p.address)}</b> is {has(p.kind) && p.kind.value === "eoa" ? "a wallet" : has(p.kind) && p.kind.value === "contract" ? "a contract" : "an address"} holding <b>{has(p.ethBalance) ? fmtEth(p.ethBalance.value, 4) : "?"} OKB</b>
              {holdings ? (
                <>
                  {" "}
                  and <b>{holdings.length}</b> token{holdings.length === 1 ? "" : "s"}
                </>
              ) : null}
              . It has sent <b>{nonce !== undefined ? fmtInt(nonce) : "?"}</b> transaction{nonce === 1 ? "" : "s"}
              {act?.last ? (
                <>
                  ; the latest indexed one was <b>{fmtAgo(act.last)}</b>
                </>
              ) : null}
              .
            </>
          )
        }
        figure={!w.address ? null : p ? (has(p.ethBalance) ? fmtEth(p.ethBalance.value, 4) : "N/A") : undefined}
        unit="OKB"
        figLabel="balance at the latest block, read over RPC"
      >
        <AddressForm initial={address} onSubmit={go} label="Wallet or contract address" placeholder="Paste any address, 0x…" cta="Analyze" picks={picks} busy={w.profile.isFetching} />
      </DataHead>

      {cov && !cov.complete && (
        <Notice tone={cov.capped ? "warn" : "info"}>
          {cov.capped ? cov.note : cov.from === null ? "SOREYA is starting to index this address's token transfers from X Layer logs." : `Indexing this address's token transfers from X Layer logs, ${cov.percent}% so far. ${cov.note}`}
        </Notice>
      )}
      {w.profile.isError && <Notice tone="danger">The RPC did not respond. Check your connection and try again.</Notice>}
      {address && !w.address && <Notice tone="danger">The address in the link is not valid.</Notice>}

      {!w.address && (
        <section className="intel-empty" aria-labelledby="what-w">
          <div className="stack" style={{ gap: 18 }}>
            <h2 id="what-w" className="statement" style={{ fontSize: "clamp(24px, 3vw, 40px)" }}>
              The chain says what an address did. <span className="dim">SOREYA only counts it, and tells you what it could not see.</span>
            </h2>
          </div>
          <ol className="instr">
            {[
              ["Profile", "account type, OKB balance and nonce over RPC at one block"],
              ["Holdings", "ERC-20 balances discovered by the indexer, each re-read on-chain"],
              ["Activity", "a die map of active days, hours, methods and fees from indexed history"],
              ["Counterparties", "the addresses it deals with most, drawn as traces from its die"],
            ].map(([t, d]) => (
              <li key={t}>
                <b>{t}</b>
                <span className="muted">{d}</span>
              </li>
            ))}
          </ol>
          <ProvLegend />
        </section>
      )}

      {p && (
        <>
          <div className="strip strip--5 intel-strip">
            <div>
              <span className="label">
                Account <Prov s={has(p.kind) ? "verified" : "unavailable"} short />
              </span>
              <span className="readout__value readout__value--sm">{has(p.kind) ? KIND[p.kind.value] : "Unknown"}</span>
            </div>
            <div>
              <span className="label">
                Sent (nonce) <Prov s="verified" short />
              </span>
              <span className="readout__value">{nonce !== undefined ? fmtInt(nonce) : "–"}</span>
            </div>
            <div>
              <span className="label">
                History coverage <Prov s="derived" short />
              </span>
              <span className="readout__value">{coverage !== undefined ? fmtPct(coverage, 0) : act ? "–" : "…"}</span>
              <span className="readout__sub">{act ? `${act.sent} of ${nonce ?? "?"} sent tx indexed${act.complete ? "" : " (latest only)"}` : ""}</span>
            </div>
            <div>
              <span className="label">
                Gas fees paid <Prov s="derived" short />
              </span>
              <span className="readout__value">{act ? fmtEth(act.feesPaid, 6) : "…"}</span>
              <span className="readout__sub">OKB, across sampled sent tx</span>
            </div>
            <div>
              <span className="label">
                Indexer flag <Prov s={has(p.flagged) ? "indexed" : "unavailable"} short />
              </span>
              <span className="readout__value readout__value--sm">{has(p.flagged) ? (p.flagged.value ? "Marked as scam" : "None") : "Unavailable"}</span>
            </div>
          </div>

          {has(p.kind) && p.kind.value === "contract" && (
            <Notice tone="info">
              This address is a contract{has(p.proxy) && p.proxy.value && p.proxy.value.kind !== "none" ? ` (${p.proxy.value.kind} proxy)` : ""}.{" "}
              <Link className="inline-link" href={`/scanner?token=${p.address}`}>
                Scan it as a token
              </Link>{" "}
              to read its supply, holders and admin functions.
            </Notice>
          )}
          {coverage !== undefined && coverage < 1 && (
            <Notice tone="warn">
              The indexer returned {act?.sent} of the {nonce} transactions this address has sent. Activity figures below cover the indexed ones only.
            </Notice>
          )}

          <div className="intel-grid">
            <div className="span-3 askbar">
              <p className="hint">Want this explained? AI Studio reads the same report and answers with citations.</p>
              <Link className="btn btn--sm" href={`/studio?address=${p.address}`}>
                Ask AI Studio about this wallet <span className="arrow" aria-hidden>→</span>
              </Link>
            </div>
            <Panel title="Die map" className="span-2">
              {!w.activity.data ? <SkBlock rows={4} /> : act ? act.sample === 0 ? <div className="empty">No indexed transactions for this address yet.</div> : <ActivityMap a={act} /> : <Unavail reason={has(w.activity.data.activity) ? "" : w.activity.data.activity.reason} />}
            </Panel>

            <Panel title="Readout">
              {act ? (
                <dl className="kv kv--prov">
                  <dt>First seen in sample</dt>
                  <dd>{act.first ? fmtUtc(act.first) : "–"}</dd>
                  <dt>Last seen</dt>
                  <dd>{act.last ? fmtUtc(act.last) : "–"}</dd>
                  <dt>Sent / received</dt>
                  <dd>
                    {act.sent} / {act.received}
                  </dd>
                  <dt>Failed</dt>
                  <dd className={act.failed ? "warn" : ""}>{act.failed}</dd>
                  <dt>Contract calls</dt>
                  <dd>{act.contractCalls}</dd>
                  <dt>Contracts deployed</dt>
                  <dd>{act.deployments}</dd>
                  <dt>OKB sent</dt>
                  <dd>{fmtEth(act.ethOut, 6)}</dd>
                  <dt>OKB received</dt>
                  <dd>{fmtEth(act.ethIn, 6)}</dd>
                  <dt>Label</dt>
                  <dd>
                    <Fv f={p.label} render={(v) => v ?? "None"} />
                  </dd>
                  <dt>Net worth in USD</dt>
                  <dd>
                    <Fv f={{ status: "unavailable", reason: "No on-chain USD oracle is read" }} />
                  </dd>
                </dl>
              ) : (
                <SkBlock rows={6} />
              )}
            </Panel>

            <Panel title="Traces" className="span-2">
              {!w.activity.data ? <SkBlock rows={4} /> : act && act.counterparties.length ? <TraceMap cps={act.counterparties} total={act.sample} /> : <div className="empty">No counterparties in the indexed history.</div>}
            </Panel>

            <Panel title="What it calls">
              {act ? <Methods a={act} /> : <SkBlock rows={5} />}
            </Panel>

            <Panel title="Tokens" className="span-3">
              <Holdings h={w.holdings.data} />
            </Panel>

            <Panel title="Recent transactions" className="span-3">
              <TxTable w={w} me={p.address} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

function Methods({ a }: { a: Activity }) {
  const top = a.methods.slice(0, 8);
  const max = Math.max(1, ...top.map((m) => m.count));
  if (!top.length) return <div className="empty">No calls in the sample.</div>;
  return (
    <ul className="bars">
      {top.map((m) => {
        const n = methodName(m.method);
        return (
          <li key={m.method}>
            <span className={`mono ${n.decoded ? "" : "muted"}`} title={n.decoded ? undefined : "Selector not in SOREYA's local dictionary"}>
              {n.name}
            </span>
            <span className="bars__track">
              <span style={{ width: `${(m.count / max) * 100}%` }} />
            </span>
            <span className="mono">{m.count}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Holdings({ h }: { h: ReturnType<typeof useWalletIntel>["holdings"]["data"] }) {
  if (!h) return <SkBlock rows={4} />;
  if (!has(h)) return <Unavail reason={h.reason} />;
  if (!h.value.length) return <div className="empty">No ERC-20 balances found by the indexer.</div>;
  return (
    <div className="table-wrap">
      <table className="t">
        <caption className="sr-only">ERC-20 holdings with on-chain balances</caption>
        <thead>
          <tr>
            <th>Token</th>
            <th className="r">Balance</th>
            <th className="r">Holders</th>
            <th>Source</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {h.value.map((t) => (
            <tr key={t.token}>
              <td>
                <span className="tok">
                  <b>{t.symbol ?? "?"}</b>
                  <span className="muted">{t.name}</span>
                </span>
              </td>
              <td className="r mono">{fmtAmount(t.balance, t.decimals)}</td>
              <td className="r mono muted">{t.holders !== null ? fmtInt(t.holders) : "–"}</td>
              <td>
                <Prov s={t.verified ? "verified" : "indexed"} short />
              </td>
              <td className="r">
                <Link href={`/scanner?token=${t.token}`} className="btn btn--sm btn--ghost">
                  Scan
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TxTable({ w, me }: { w: ReturnType<typeof useWalletIntel>; me: string }) {
  const d = w.activity.data;
  if (!d) return <SkBlock rows={5} />;
  if (!has(d.txs)) return <Unavail reason={d.txs.reason} />;
  const rows = d.txs.value.slice(0, 25);
  if (!rows.length) return <div className="empty">No indexed transactions.</div>;
  return (
    <>
      <div className="table-wrap">
        <table className="t">
          <caption className="sr-only">Latest transactions from the indexer</caption>
          <thead>
            <tr>
              <th>When</th>
              <th>Method</th>
              <th>Dir</th>
              <th>Counterparty</th>
              <th className="r">Value, OKB</th>
              <th className="r">Fee, OKB</th>
              <th>Status</th>
              <th>Tx</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const out = t.from?.hash?.toLowerCase() === me.toLowerCase();
              const other = out ? (t.to ?? t.created_contract) : t.from;
              const m = methodName(t.method);
              return (
                <tr key={t.hash}>
                  <td className="muted" title={fmtUtc(Date.parse(t.timestamp))}>
                    {fmtAgo(Date.parse(t.timestamp))}
                  </td>
                  <td className={`mono ${m.decoded ? "" : "muted"}`}>{t.created_contract ? "deploy" : m.name}</td>
                  <td>
                    <span className={`dir dir--${out ? "out" : "in"}`}>{out ? "Out" : "In"}</span>
                  </td>
                  <td>{other?.hash ? <Addr a={other.hash} name={other.name} /> : "–"}</td>
                  <td className="r mono">{fmtEth(BigInt(t.value ?? "0"), 6)}</td>
                  <td className="r mono muted">{out && t.fee ? fmtEth(BigInt(t.fee.value), 8) : "–"}</td>
                  <td>
                    <span className={`status ${t.status === "error" ? "status--err" : "status--ok"}`}>
                      <span className="dot" aria-hidden />
                      {t.status === "error" ? "Failed" : "OK"}
                    </span>
                  </td>
                  <td>
                    {explorerTx(t.hash) ? (
                      <a className="mono inline-link" href={explorerTx(t.hash)} target="_blank" rel="noreferrer">
                        {t.hash.slice(0, 10)}…
                      </a>
                    ) : (
                      <span className="mono">{t.hash.slice(0, 10)}…</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="hint" style={{ marginTop: 12 }}>
        Showing {rows.length} of {d.txs.value.length} fetched. <Prov s="indexed" short />{" "}
        {explorerAddress(me) && (
          <a className="inline-link" href={explorerAddress(me)} target="_blank" rel="noreferrer">
            Full history on the explorer ↗
          </a>
        )}
      </p>
    </>
  );
}
