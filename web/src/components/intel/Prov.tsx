"use client";

import type { ReactNode } from "react";
import { PROVENANCE_HELP, PROVENANCE_LABEL, type Fact, type Provenance } from "@/lib/intel";
import { Sk } from "@/components/ui";

/** Small provenance tag. Shape and colour both encode the source, so it reads without colour too. */
export function Prov({ s, short }: { s: Provenance; short?: boolean }) {
  const label = short ? { verified: "RPC", indexed: "IDX", derived: "DER", unavailable: "N/A" }[s] : PROVENANCE_LABEL[s];
  return (
    <span className={`prov prov--${s}`} title={PROVENANCE_HELP[s]}>
      <span className="prov__mark" aria-hidden />
      {label}
    </span>
  );
}

/**
 * Renders a Fact: skeleton while loading, the value with its tag, or "Unavailable" with the reason.
 * Never substitutes a number for an unavailable metric.
 */
export function Fv<T>({ f, render, tag = true }: { f: Fact<T> | undefined; render?: (v: T) => ReactNode; tag?: boolean }) {
  if (!f) return <Sk />;
  if (f.status === "unavailable")
    return (
      <span className="fv fv--na">
        <Prov s="unavailable" short />
        <span className="fv__why">{f.reason}</span>
      </span>
    );
  return (
    <span className="fv" title={f.basis}>
      <span className="fv__v">{render ? render(f.value) : String(f.value)}</span>
      {tag && <Prov s={f.status} short />}
    </span>
  );
}

export function ProvLegend() {
  return (
    <ul className="prov-legend" aria-label="Data sources">
      {(["verified", "indexed", "derived", "unavailable"] as Provenance[]).map((s) => (
        <li key={s}>
          <Prov s={s} />
          <span>{PROVENANCE_HELP[s]}</span>
        </li>
      ))}
    </ul>
  );
}
