"use client";

import { useState, type CSSProperties } from "react";
import type { Signal } from "@/lib/intel";
import { Prov } from "./Prov";

const WORD = { clear: "Not found", present: "Present", unknown: "Unknown" } as const;

/**
 * Contract inspection as a probe card: one pad per check, each a single read fact.
 * Deliberately no aggregate score; the pads are not weighted or summed.
 */
export function ProbeCard({ signals }: { signals: Signal[] }) {
  const [sel, setSel] = useState<string | null>(signals.find((s) => s.state === "present")?.id ?? signals[0]?.id ?? null);
  const cur = signals.find((s) => s.id === sel);
  return (
    <div className="probe">
      <div className="probe__grid" role="group" aria-label="Contract probes">
        {signals.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className={`pad pad--${s.state}`}
            style={{ "--i": i } as CSSProperties}
            aria-pressed={sel === s.id}
            onClick={() => setSel(s.id)}
          >
            <span className="pad__chip" aria-hidden>
              <span />
            </span>
            <span className="pad__label">{s.label}</span>
            <span className="pad__state">{s.word ?? WORD[s.state]}</span>
          </button>
        ))}
      </div>
      <div className="probe__detail" aria-live="polite">
        {cur && (
          <>
            <div className="row between">
              <p className="probe__title">
                <span className={`pad__chip pad__chip--sm pad--${cur.state}`} aria-hidden>
                  <span />
                </span>
                {cur.label} · {cur.word ?? WORD[cur.state]}
              </p>
              <Prov s={cur.source} />
            </div>
            <p className="probe__text">{cur.detail}</p>
            {cur.evidence && cur.evidence.length > 0 && (
              <div className="probe__ev">
                <span className="label">Matched signatures</span>
                {cur.evidence.map((e) => (
                  <code key={e}>{e}</code>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
