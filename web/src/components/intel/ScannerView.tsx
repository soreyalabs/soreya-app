"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { DataHead, Notice, Panel, Sk } from "@/components/ui";
import { useIndexing, useTokenScan, useRecent } from "@/hooks/useIntel";
import { useClientAccount } from "@/hooks/useAccountState";
import { activeChain, explorerAddress, explorerTx, TOKEN_ADDRESS } from "@/lib/config";
import { fmtAgo, fmtAmount, fmtInt, fmtNum, fmtPct, fmtSpan, has } from "@/lib/intel";
import { methodName } from "@/lib/intel/methods";
import { shortAddr } from "@/lib/format";
import { Addr } from "./Addr";
import { AddressForm } from "./AddressForm";
import { Distribution } from "./Distribution";
import { ProbeCard } from "./ProbeCard";
import { Fv, Prov, ProvLegend } from "./Prov";

export function ScannerView() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const token = params.get("token") ?? undefined;
  const scan = useTokenScan(token);
  const cov = useIndexing("token", scan.identity.data?.isErc20 ? scan.address : undefined);
  const recent = useRecent("token");
  const { address: me } = useClientAccount();
  const id = scan.identity.data;
  const sym = id && has(id.symbol) ? id.symbol.value : "tokens";
  const dec = id && has(id.decimals) ? id.decimals.value : 18;
  const pools = useMemo(() => new Set(scan.liquidity.data && has(scan.liquidity.data.pools) ? scan.liquidity.data.pools.value.map((p) => p.address.toLowerCase()) : []), [scan.liquidity.data]);
  const conc = scan.holders.data?.concentration;

  useEffect(() => {
    if (id?.isErc20 && has(id.symbol)) recent.push(id.address, id.symbol.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id?.address, id?.isErc20]);

  const picks = [
    ...(/^0x[0-9a-fA-F]{40}$/.test(TOKEN_ADDRESS) ? [{ address: TOKEN_ADDRESS, label: "$SORE" }] : []),
    ...recent.list.filter((r) => r.address.toLowerCase() !== TOKEN_ADDRESS.toLowerCase()).map((r) => ({ address: r.address, label: r.label })),
  ];
  const go = (a: string) => router.push(`${path}?token=${a}`, { scroll: false });

  return (
    <div className="wrap page intel">
      <DataHead
        label="Token Scanner"
        sentence={
          !scan.address ? (
            <>
              Inspect any token on <b>{activeChain.name}</b>. <span>Every figure is read from the chain or SOREYA&apos;s index of its logs, and labelled with where it came from.</span>
            </>
          ) : !id ? undefined : !id.isContract ? (
            <>
              <b>{shortAddr(id.address)}</b> has no contract code. <span>It is a wallet, not a token.</span>{" "}
              <Link href={`/wallet?address=${id.address}`} className="inline-link">
                Open it in Wallet Intelligence
              </Link>
            </>
          ) : !id.isErc20 ? (
            <>
              <b>{shortAddr(id.address)}</b> is a contract that does not answer the ERC-20 <b>decimals</b> and <b>totalSupply</b> calls.
            </>
          ) : (
            <>
              <b>
                {has(id.name) ? id.name.value : "Unnamed"} ({sym})
              </b>{" "}
              has <b>{fmtAmount(has(id.totalSupply) ? id.totalSupply.value : 0n, dec)}</b> supply
              {has(id.holderCount) ? (
                <>
                  {" "}
                  across <b>{fmtInt(id.holderCount.value)}</b> indexed holders
                </>
              ) : null}
              .{" "}
              {conc && has(conc) ? (
                <>
                  The top 10 wallets hold <b>{fmtPct(conc.value.top10, 1)}</b>.
                </>
              ) : null}
            </>
          )
        }
        figure={!scan.address || (id && !id.isErc20) ? null : conc ? (has(conc) ? fmtPct(conc.value.top10, 1) : "N/A") : undefined}
        figLabel="of supply held by the top 10 holders (verified balances)"
      >
        <AddressForm initial={token} onSubmit={go} label="Token contract address" placeholder="Paste a token contract, 0x…" cta="Scan token" picks={picks} busy={scan.identity.isFetching} />
      </DataHead>

      {cov && !cov.complete && (
        <Notice tone={cov.capped ? "warn" : "info"}>
          {cov.capped ? `${cov.note} The holder list needs the full history, so it stays unavailable.` : cov.from === null ? "SOREYA is starting to index this token's transfers from X Layer logs." : `Indexing this token's history from X Layer logs, ${cov.percent}% so far. ${cov.note} The holder list appears when it is complete.`}
        </Notice>
      )}
      {scan.identity.isError && <Notice tone="danger">The RPC did not respond. Check your connection and try again.</Notice>}
      {token && !scan.address && <Notice tone="danger">The address in the link is not valid.</Notice>}

      {!scan.address && (
        <section className="intel-empty" aria-labelledby="what-h">
          <div className="stack" style={{ gap: 18 }}>
            <h2 id="what-h" className="statement" style={{ fontSize: "clamp(24px, 3vw, 40px)" }}>
              Four instruments, one address. <span className="dim">No score, no estimate, no paid API.</span>
            </h2>
          </div>
          <ol className="instr">
            {[
              ["Identity", "name, symbol, decimals and supply via eth_call, pinned to one block"],
              ["Probe card", "proxy slots, owner, and admin function selectors in the executed bytecode"],
              ["Distribution", "top holders from the indexer, every balance re-read on-chain"],
              ["Liquidity", "AMM pools found among holders by probing token0 and token1, reserves read on-chain"],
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

      {id?.isErc20 && (
        <div className="intel-grid">
          <div className="span-3 askbar">
            <p className="hint">Want this explained? AI Studio reads the same report and answers with citations.</p>
            <Link className="btn btn--sm" href={`/studio?token=${id.address}`}>
              Ask AI Studio about {sym} <span className="arrow" aria-hidden>→</span>
            </Link>
          </div>
          <Panel title="Token" className="reveal in">
            <dl className="kv kv--prov">
              <dt>Name</dt>
              <dd>
                <Fv f={id.name} />
              </dd>
              <dt>Symbol</dt>
              <dd>
                <Fv f={id.symbol} />
              </dd>
              <dt>Decimals</dt>
              <dd>
                <Fv f={id.decimals} />
              </dd>
              <dt>Total supply</dt>
              <dd>
                <Fv f={id.totalSupply} render={(v) => `${fmtAmount(v, dec)} ${sym}`} />
              </dd>
              <dt>Burned (0x0 + dead)</dt>
              <dd>
                <Fv f={scan.holders.data?.burned} render={(v) => `${fmtAmount(v, dec)} ${sym}`} />
              </dd>
              <dt>Holders</dt>
              <dd>
                <Fv f={id.holderCount} render={fmtInt} />
              </dd>
              <dt>Transfers, all time</dt>
              <dd>
                <Fv f={id.transferCount} render={fmtInt} />
              </dd>
              <dt>Price in USD</dt>
              <dd>
                <Fv f={{ status: "unavailable", reason: "No on-chain USD oracle is read" }} />
              </dd>
              <dt>Scanned at block</dt>
              <dd>
                <span className="fv">
                  <span className="fv__v">{fmtInt(Number(id.block))}</span>
                  <Prov s="verified" short />
                </span>
              </dd>
              <dt>Contract</dt>
              <dd>
                <Addr a={id.address} />
              </dd>
            </dl>
          </Panel>

          <Panel title="Contract signals" className="span-2">
            {scan.contract.data ? (
              <>
                <p className="hint" style={{ marginBottom: 16 }}>
                  {scan.contract.data.signals.filter((s) => s.state === "present").length} of {scan.contract.data.signals.length} probes found something. Pads are not weighted or scored: a present capability is a fact to read, not a verdict.
                </p>
                <ProbeCard signals={scan.contract.data.signals} />
                <dl className="kv kv--prov" style={{ marginTop: 20 }}>
                  <dt>Proxy</dt>
                  <dd>
                    <Fv f={scan.contract.data.proxy} render={(p) => (p.kind === "none" ? "None" : <>{p.kind} → {p.implementation ? <Addr a={p.implementation} /> : "unresolved"}</>)} />
                  </dd>
                  <dt>Owner</dt>
                  <dd>
                    <Fv f={scan.contract.data.owner} render={(o) => (!o ? "No owner()" : o.renounced ? "Renounced (0x0)" : <Addr a={o.address} />)} />
                  </dd>
                  <dt>Executed bytecode</dt>
                  <dd>
                    <Fv f={scan.contract.data.executedCodeSize} render={(n) => `${fmtInt(n)} bytes`} />
                  </dd>
                  <dt>Creator</dt>
                  <dd>
                    <Fv
                      f={scan.contract.data.creator}
                      render={(c) => (
                        <>
                          <Addr a={c.address} />
                          {c.tx && explorerTx(c.tx) && (
                            <a className="inline-link" href={explorerTx(c.tx)} target="_blank" rel="noreferrer">
                              creation tx
                            </a>
                          )}
                        </>
                      )}
                    />
                  </dd>
                  <dt>Indexer reputation</dt>
                  <dd>
                    <Fv f={id.reputation} />
                  </dd>
                  <dt>Transfer tax</dt>
                  <dd>
                    <Fv f={{ status: "unavailable", reason: "Measuring a fee needs a simulated transfer; not run. See the Fee setter pad." }} />
                  </dd>
                </dl>
              </>
            ) : (
              <SkBlock rows={4} />
            )}
          </Panel>

          <Panel title="Who holds it" className="span-3">
            {!scan.holders.data ? (
              <SkBlock rows={5} />
            ) : has(scan.holders.data.holders) ? (
              <>
                {scan.holders.data.mismatches > 0 && (
                  <Notice tone="info">
                    {scan.holders.data.mismatches} indexer balance{scan.holders.data.mismatches > 1 ? "s" : ""} differed from the chain; the on-chain value is shown.
                  </Notice>
                )}
                {has(scan.holders.data.concentration) && (
                  <div className="strip strip--3" style={{ margin: "8px 0 24px" }}>
                    {(
                      [
                        ["Top holder", scan.holders.data.concentration.value.top1],
                        ["Top 10", scan.holders.data.concentration.value.top10],
                        [`Top ${scan.holders.data.concentration.value.sample}`, scan.holders.data.concentration.value.top50],
                      ] as const
                    ).map(([l, v]) => (
                      <div key={l}>
                        <span className="label">
                          {l} <Prov s="derived" short />
                        </span>
                        <span className="readout__value">{fmtPct(v, 2)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <Distribution holders={scan.holders.data.holders.value} decimals={dec} symbol={sym} pools={pools} complete={scan.holders.data.sampleComplete} />
              </>
            ) : (
              <Unavail reason={scan.holders.data.holders.reason} />
            )}
          </Panel>

          <Panel title="Pools" className="span-2">
            <Liquidity scan={scan} sym={sym} dec={dec} />
          </Panel>

          <Panel title="Recent transfers">
            <Transfers scan={scan} sym={sym} me={me} />
          </Panel>
        </div>
      )}
    </div>
  );
}

function Liquidity({ scan, sym, dec }: { scan: ReturnType<typeof useTokenScan>; sym: string; dec: number }) {
  const l = scan.liquidity.data;
  if (!l) return <SkBlock rows={3} />;
  if (!has(l.pools)) return <Unavail reason={l.pools.reason} />;
  const pools = l.pools.value;
  return (
    <div className="stack" style={{ gap: 14 }}>
      {pools.length === 0 ? (
        <div className="empty">
          <p style={{ margin: 0 }}>No AMM pool holds this token among the top holders.</p>
          <p className="hint">Checked {l.scanned} contract holder{l.scanned === 1 ? "" : "s"} for Uniswap V2 or V3 pool interfaces. A pool outside the top holders would not be found.</p>
        </div>
      ) : (
        <ul className="pools">
          {pools.map((p) => {
            const q = p.quote.symbol ?? shortAddr(p.quote.address);
            return (
              <li key={p.address} className="pool">
                <div className="pool__pair">
                  <span className="display">
                    {sym} <span className="dim">/</span> {q}
                  </span>
                  <span className="tag">
                    {p.kind.toUpperCase()}
                    {p.feeBps !== null ? ` · ${(p.feeBps / 100).toFixed(2)}%` : ""}
                  </span>
                </div>
                <div className="pool__res">
                  <Res label={sym} v={fmtAmount(p.tokenReserve, dec)} />
                  <Res label={q} v={fmtAmount(p.quoteReserve, p.quote.decimals ?? 18)} />
                </div>
                <p className="pool__price mono">
                  {p.price !== null ? (
                    <>
                      1 {sym} = {fmtNum(p.price, 6)} {q} <Prov s="derived" short />
                    </>
                  ) : (
                    <span className="muted">Pool price unavailable</span>
                  )}
                </p>
                <Addr a={p.address} />
              </li>
            );
          })}
        </ul>
      )}
      {has(l.v4Manager) && l.v4Manager.value && (
        <Notice tone="info">
          A Uniswap v4 PoolManager holds {fmtAmount(l.v4Manager.value.balance, dec)} {sym}. v4 keeps every pool in one contract, so the split across v4 pools is not measured.
        </Notice>
      )}
      <p className="hint">Reserves are read on-chain (V2: getReserves; V3: the pool&apos;s token balances, including uncollected fees). Prices are in the paired token only; USD value is not measured.</p>
    </div>
  );
}

function Res({ label, v }: { label: string; v: string }) {
  return (
    <div className="res">
      <span className="label">{label} reserve</span>
      <span className="mono">{v}</span>
    </div>
  );
}

function Transfers({ scan, sym, me }: { scan: ReturnType<typeof useTokenScan>; sym: string; me?: string }) {
  const t = scan.transfers.data;
  if (!t) return <SkBlock rows={4} />;
  if (!has(t.items)) return <Unavail reason={t.items.reason} />;
  const st = has(t.stats) ? t.stats.value : null;
  return (
    <div className="stack" style={{ gap: 12 }}>
      {st && (
        <p className="hint">
          Latest {st.count} transfers span {fmtSpan(st.spanSec)} and touch {st.unique} addresses{st.mints ? `, including ${st.mints} mint${st.mints > 1 ? "s" : ""}` : ""}. <Prov s="indexed" short />
        </p>
      )}
      <ul className="feed">
        {t.items.value.slice(0, 10).map((x) => {
          const kind = x.type === "token_minting" ? "Mint" : x.type === "token_burning" ? "Burn" : "Transfer";
          const mine = me && (x.to?.hash?.toLowerCase() === me.toLowerCase() || x.from?.hash?.toLowerCase() === me.toLowerCase());
          return (
            <li key={`${x.transaction_hash}-${x.from?.hash}-${x.to?.hash}`} className={mine ? "is-mine" : ""}>
              <span className={`feed__k feed__k--${kind.toLowerCase()}`}>{kind}</span>
              <span className="mono">
                {x.total?.value ? fmtAmount(BigInt(x.total.value), Number(x.total.decimals ?? 18)) : "?"} {sym}
              </span>
              <span className="feed__route mono muted">
                {shortAddr(x.from?.hash)} → {shortAddr(x.to?.hash)}
              </span>
              <span className="feed__m mono muted">{methodName(x.method).name}</span>
              <a className="feed__t muted" href={explorerTx(x.transaction_hash)} target="_blank" rel="noreferrer">
                {fmtAgo(Date.parse(x.timestamp))}
              </a>
            </li>
          );
        })}
      </ul>
      {explorerAddress(scan.address ?? "") && (
        <a className="inline-link" href={`${explorerAddress(scan.address ?? "")?.replace("/address/", "/token/")}`} target="_blank" rel="noreferrer">
          Full transfer history on the explorer ↗
        </a>
      )}
    </div>
  );
}

export function SkBlock({ rows = 3 }: { rows?: number }) {
  return (
    <div className="stack" style={{ gap: 12 }} aria-busy>
      {Array.from({ length: rows }).map((_, i) => (
        <Sk key={i} w={`${90 - i * 11}%`} />
      ))}
    </div>
  );
}

export function Unavail({ reason }: { reason: string }) {
  return (
    <div className="empty">
      <Prov s="unavailable" />
      <p style={{ margin: 0 }}>{reason}</p>
    </div>
  );
}
