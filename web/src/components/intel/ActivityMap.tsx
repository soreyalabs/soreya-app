"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { Activity } from "@/lib/intel";

const WEEKS = 26;
const DAY = 86_400_000;
const lvl = (n: number) => (n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 9 ? 3 : 4);
const DOW = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

/**
 * 26 weeks of UTC days as a die map: each cell is one day, lit by transaction count.
 * Days older than the fetched sample are hatched ("not sampled"), never shown as zero.
 */
export function ActivityMap({ a }: { a: Activity }) {
  const [hot, setHot] = useState<{ d: string; n: number | null } | null>(null);
  const cells = useMemo(() => {
    const today = new Date();
    const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const endDow = (new Date(end).getUTCDay() + 6) % 7; // Mon=0
    const start = end - (WEEKS * 7 - 1 - (6 - endDow)) * DAY;
    const sampleStart = a.complete || a.first === null ? -Infinity : Date.UTC(new Date(a.first).getUTCFullYear(), new Date(a.first).getUTCMonth(), new Date(a.first).getUTCDate());
    const out: { x: number; y: number; d: string; n: number | null; future: boolean }[] = [];
    for (let t = start, i = 0; i < WEEKS * 7; t += DAY, i++) {
      const d = new Date(t).toISOString().slice(0, 10);
      out.push({ x: Math.floor(i / 7), y: i % 7, d, n: t < sampleStart ? null : (a.days[d] ?? 0), future: t > end });
    }
    return out;
  }, [a]);
  const months = useMemo(() => {
    const seen: { x: number; m: string }[] = [];
    cells.forEach((c) => {
      if (c.y === 0 && Number(c.d.slice(8)) <= 7) seen.push({ x: c.x, m: new Date(c.d).toLocaleString("en-US", { month: "short", timeZone: "UTC" }) });
    });
    return seen;
  }, [cells]);
  const peak = Math.max(1, ...a.hours);
  const S = 14, G = 3;
  const active = cells.filter((c) => (c.n ?? 0) > 0).length;

  return (
    <div className="amap">
      <div className="amap__scroll">
        <svg className="amap__grid" viewBox={`-30 -18 ${WEEKS * (S + G) + 30} ${7 * (S + G) + 18}`} role="img" aria-label={`${active} active days in the last ${WEEKS} weeks`} onMouseLeave={() => setHot(null)}>
          {months.map((m) => (
            <text key={`${m.x}${m.m}`} x={m.x * (S + G)} y={-6} className="amap__ax">
              {m.m}
            </text>
          ))}
          {DOW.map((d, i) => (
            <text key={i} x={-6} y={i * (S + G) + S - 3} className="amap__ax" textAnchor="end">
              {d}
            </text>
          ))}
          {cells.map((c, i) =>
            c.future ? null : (
              <rect
                key={c.d}
                x={c.x * (S + G)}
                y={c.y * (S + G)}
                width={S}
                height={S}
                rx={2}
                className={c.n === null ? "amap__c amap__c--na" : `amap__c amap__c--${lvl(c.n)}`}
                style={{ "--i": c.x } as CSSProperties}
                onMouseEnter={() => setHot({ d: c.d, n: c.n })}
                data-i={i}
              >
                <title>{c.n === null ? `${c.d}: before the fetched sample` : `${c.d}: ${c.n} transaction${c.n === 1 ? "" : "s"}`}</title>
              </rect>
            ),
          )}
        </svg>
      </div>
      <div className="amap__foot">
        <p className="amap__read mono" aria-live="polite">
          {hot ? (hot.n === null ? `${hot.d} · not sampled` : `${hot.d} · ${hot.n} tx`) : `${active} active day${active === 1 ? "" : "s"} · ${WEEKS} weeks · UTC`}
        </p>
        <span className="amap__legend" aria-hidden>
          <span className="muted">Less</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`amap__c amap__c--${l}`} />
          ))}
          <span className="muted">More</span>
          {!a.complete && (
            <>
              <i className="amap__c amap__c--na" />
              <span className="muted">Not sampled</span>
            </>
          )}
        </span>
      </div>

      <div className="hours" aria-label="Transactions by hour of day, UTC">
        {a.hours.map((n, h) => (
          <div key={h} className="hours__col" title={`${String(h).padStart(2, "0")}:00 UTC · ${n} tx`}>
            <span className="hours__bar" style={{ "--h": n / peak } as CSSProperties} />
            {h % 6 === 0 && <span className="hours__ax mono">{String(h).padStart(2, "0")}</span>}
          </div>
        ))}
      </div>
      <p className="hint">Hour of day (UTC) across the same sample.</p>
    </div>
  );
}
