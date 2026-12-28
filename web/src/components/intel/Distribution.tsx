"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { zeroAddress } from "viem";
import { fmtAmount, fmtPct, type Holder } from "@/lib/intel";
import { Addr } from "./Addr";

const DEAD = "0x000000000000000000000000000000000000dead";
export type HolderKind = "pool" | "burn" | "contract" | "wallet";
export const holderKind = (h: Holder, pools: Set<string>): HolderKind =>
  pools.has(h.address.toLowerCase()) ? "pool" : h.address.toLowerCase() === zeroAddress || h.address.toLowerCase() === DEAD ? "burn" : h.isContract ? "contract" : "wallet";
const KIND_LABEL: Record<HolderKind, string> = { pool: "Pool", burn: "Burn", contract: "Contract", wallet: "Wallet" };

/**
 * Supply strip (one segment per verified top holder, the rest of supply hatched) linked to a
 * cumulative-share curve and the holder table. Hover or focus any of the three to trace one holder.
 */
export function Distribution({ holders, decimals, symbol, pools, complete }: { holders: Holder[]; decimals: number; symbol: string; pools: Set<string>; complete: boolean }) {
  const [hot, setHot] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const cum = useMemo(() => holders.reduce<number[]>((acc, h, i) => (acc.push((acc[i - 1] ?? 0) + h.share), acc), []), [holders]);
  const covered = cum[cum.length - 1] ?? 0;
  const W = 600, H = 200, n = holders.length;
  const px = (i: number) => (n <= 1 ? W : (i / (n - 1)) * W);
  // Scale the y axis to the data so a low-concentration token is still readable; the axis says so.
  const top = Math.min(1, Math.max(0.05, Math.ceil((covered * 1.15) / 0.05) * 0.05));
  const py = (v: number) => H - (v / top) * H;
  const path = cum.map((v, i) => `${i ? "L" : "M"}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join(" ");
  const shown = all ? holders : holders.slice(0, 12);
  const h = hot !== null ? holders[hot] : null;

  return (
    <div className="dist">
      <div className="dist__strip" role="img" aria-label={`Top ${n} holders hold ${fmtPct(covered)} of supply`}>
        {holders.map((x, i) => (
          <span
            key={x.address}
            className={`dist__seg dist__seg--${holderKind(x, pools)} ${hot === i ? "is-hot" : ""}`}
            style={{ "--w": `${x.share * 100}%`, "--i": i } as CSSProperties}
            onMouseEnter={() => setHot(i)}
            onMouseLeave={() => setHot(null)}
          />
        ))}
        <span className="dist__rest" style={{ "--w": `${Math.max(0, 1 - covered) * 100}%` } as CSSProperties}>
          <span>{fmtPct(Math.max(0, 1 - covered), 1)} beyond top {n}</span>
        </span>
      </div>
      <div className="dist__keys">
        {(["wallet", "contract", "pool", "burn"] as HolderKind[]).map((k) => (
          <span key={k} className="dist__key">
            <i className={`dist__sw dist__seg--${k}`} aria-hidden />
            {KIND_LABEL[k]}
          </span>
        ))}
        <span className="dist__key">
          <i className="dist__sw dist__sw--rest" aria-hidden />
          Rest of supply
        </span>
      </div>

      <div className="dist__body">
        <figure className="dist__curve" aria-hidden>
          <svg viewBox={`-8 -8 ${W + 16} ${H + 28}`} onMouseLeave={() => setHot(null)}>
            {[0.25, 0.5, 0.75, 1].map((g) => (
              <g key={g}>
                <line x1={0} x2={W} y1={py(g * top)} y2={py(g * top)} className="dist__grid" />
                <text x={W} y={py(g * top) - 4} className="dist__ax" textAnchor="end">
                  {+(g * top * 100).toFixed(1)}%
                </text>
              </g>
            ))}
            <path d={`${path} L${W} ${H} L0 ${H} Z`} className="dist__area" />
            <path d={path} className="dist__line" pathLength={1} />
            {holders.map((_, i) => (
              <rect key={i} x={px(i) - W / n / 2} y={0} width={W / Math.max(n, 1)} height={H} fill="transparent" onMouseEnter={() => setHot(i)} />
            ))}
            {hot !== null && (
              <g>
                <line x1={px(hot)} x2={px(hot)} y1={0} y2={H} className="dist__cursor" />
                <circle cx={px(hot)} cy={py(cum[hot])} r={5} className="dist__dot" />
              </g>
            )}
            <text x={0} y={H + 18} className="dist__ax">
              Rank 1
            </text>
            <text x={W} y={H + 18} className="dist__ax" textAnchor="end">
              Rank {n}
            </text>
          </svg>
          <figcaption className="dist__read">
            {h ? (
              <>
                <span className="mono">#{(hot ?? 0) + 1}</span> holds <b>{fmtPct(h.share)}</b>. Top {(hot ?? 0) + 1} together: <b>{fmtPct(cum[hot ?? 0])}</b>
              </>
            ) : (
              <>Cumulative share of supply by holder rank{top < 1 ? `, y axis to ${Math.round(top * 100)}%` : ""}. Hover to trace a holder.</>
            )}
          </figcaption>
        </figure>

        <div className="table-wrap">
          <table className="t">
            <caption className="sr-only">Top holders with verified balances</caption>
            <thead>
              <tr>
                <th>#</th>
                <th>Holder</th>
                <th>Type</th>
                <th className="r">{symbol}</th>
                <th className="r">Share</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((x, i) => (
                <tr key={x.address} className={hot === i ? "is-current" : ""} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(i)}>
                  <td className="mono muted">{i + 1}</td>
                  <td>
                    <Addr a={x.address} name={x.name} />
                  </td>
                  <td>
                    <span className={`tag tag--${holderKind(x, pools)}`}>{KIND_LABEL[holderKind(x, pools)]}</span>
                  </td>
                  <td className="r mono" title={x.verified ? "Re-read via balanceOf at the scan block" : "Indexer value; RPC read failed"}>
                    {fmtAmount(x.balance, decimals)}
                    {!x.verified && <span className="muted"> *</span>}
                  </td>
                  <td className="r mono">{fmtPct(x.share)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="row between dist__foot">
        <p className="hint">
          {complete ? `All ${n} holders indexed for this token are shown.` : `Top ${n} holders by the indexer. Holders beyond rank ${n} are not fetched.`} Balances re-read on-chain at the scan block.
        </p>
        {n > 12 && (
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setAll((x) => !x)} aria-expanded={all}>
            {all ? "Show top 12" : `Show all ${n}`}
          </button>
        )}
      </div>
    </div>
  );
}
