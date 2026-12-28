"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import type { Counterparty } from "@/lib/intel";
import { fmtAmount } from "@/lib/intel";
import { shortAddr } from "@/lib/format";

/**
 * Counterparties drawn as PCB traces from the wallet's die. Trace weight follows transaction count;
 * square pads are contracts, round pads are wallets. Hover or focus a row or a pad to trace it.
 */
export function TraceMap({ cps, total }: { cps: Counterparty[]; total: number }) {
  const [hot, setHot] = useState<number | null>(null);
  const list = cps.slice(0, 8);
  const W = 640, H = 360, cx = W / 2, cy = H / 2, half = 34;
  const side = (i: number) => (i % 2 === 0 ? -1 : 1);
  const slot = (i: number) => Math.floor(i / 2);
  const rowsPerSide = Math.max(1, Math.ceil(list.length / 2));
  const y = (i: number) => (rowsPerSide === 1 ? cy : 40 + (slot(i) * (H - 80)) / (rowsPerSide - 1));
  const max = Math.max(1, ...list.map((c) => c.txs));

  return (
    <div className="trace">
      <svg viewBox={`0 0 ${W} ${H}`} className="trace__svg" role="img" aria-label={`Top ${list.length} counterparties by transaction count`}>
        {list.map((c, i) => {
          const s = side(i), py = y(i);
          const pinY = cy - half + 10 + ((slot(i) + 0.5) * (2 * half - 20)) / rowsPerSide;
          const x0 = cx + s * half, x1 = cx + s * (half + 40), xp = s < 0 ? 70 : W - 70;
          const dy = py - pinY;
          const x2 = x1 + s * Math.abs(dy);
          const d = `M${x0} ${pinY} H${x1} L${x2} ${py} H${xp}`;
          return (
            <g key={c.address} className={`trace__t ${hot === i ? "is-hot" : ""} ${hot !== null && hot !== i ? "is-dim" : ""}`} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} style={{ "--i": i } as CSSProperties}>
              <path d={d} pathLength={1} className="trace__line" style={{ strokeWidth: 1 + (c.txs / max) * 4 }} />
              {c.isContract ? <rect x={xp - 9} y={py - 9} width={18} height={18} rx={2} className="trace__pad" /> : <circle cx={xp} cy={py} r={9} className="trace__pad" />}
              <text x={xp} y={py + 5} textAnchor="middle" className="trace__num">
                {i + 1}
              </text>
              <text x={xp + (s < 0 ? 16 : -16)} y={py - 4} textAnchor={s < 0 ? "start" : "end"} className="trace__lbl">
                {c.name ?? shortAddr(c.address)}
              </text>
              <text x={xp + (s < 0 ? 16 : -16)} y={py + 12} textAnchor={s < 0 ? "start" : "end"} className="trace__sub">
                {c.txs} tx · {c.out} out / {c.in} in
              </text>
            </g>
          );
        })}
        <g className="trace__die">
          <rect x={cx - half} y={cy - half} width={half * 2} height={half * 2} rx={4} />
          <rect x={cx - half + 12} y={cy - half + 12} width={half * 2 - 24} height={half * 2 - 24} rx={2} className="trace__core" />
          <text x={cx} y={cy + half + 18} textAnchor="middle" className="trace__sub">
            this wallet · {total} tx sampled
          </text>
        </g>
      </svg>
      <ol className="trace__list">
        {list.map((c, i) => (
          <li key={c.address} className={hot === i ? "is-hot" : ""} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)}>
            <span className="trace__key mono muted">{i + 1}</span>
            <Link href={`/wallet?address=${c.address}`} className="trace__link" onFocus={() => setHot(i)} onBlur={() => setHot(null)}>
              <span className="mono">{c.name ?? shortAddr(c.address)}</span>
              <span className="tag">{c.isContract ? "Contract" : "Wallet"}</span>
            </Link>
            <span className="mono">{c.txs}</span>
            <span className="mono muted trace__eth">{c.ethOut > 0n ? `${fmtAmount(c.ethOut, 18, 4)} OKB out` : c.ethIn > 0n ? `${fmtAmount(c.ethIn, 18, 4)} OKB in` : "no OKB moved"}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
