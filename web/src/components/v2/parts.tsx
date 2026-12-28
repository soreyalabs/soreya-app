"use client";

import type { CSSProperties, ReactNode } from "react";
import { Split } from "@/components/Split";
import { RigGpu } from "@/components/app/RigGpu";
import { useGpus } from "@/hooks/useGpus";
import { inStock } from "@/lib/compute";
import { useReveal } from "@/lib/motion";
import { part, type Part } from "@/lib/v2";

export function Page({ children }: { children: ReactNode }) {
  const root = useReveal<HTMLDivElement>();
  return (
    <div ref={root} className="home">
      {children}
    </div>
  );
}

export function Opener({ title, id, children }: { title: string; id: Part["id"]; children: ReactNode }) {
  const p = part(id);
  return (
    <header className="wrap open">
      <Split as="h1" className="display film__h1" text={title} />
      <div className="open__side rise">
        {children}
        <p className="open__state">
          Today: <b className={p.live ? "is-live" : ""}>{p.state}</b>.
        </p>
      </div>
    </header>
  );
}

export function Head({ title, children, id }: { title: string; children?: ReactNode; id?: string }) {
  return (
    <header className="v2h">
      <Split id={id} className="statement" text={title} />
      {children && <p className="lede reveal">{children}</p>}
    </header>
  );
}

export function Path({ steps }: { steps: [string, string][] }) {
  return (
    <ol className="path reveal" style={{ "--n": steps.length } as CSSProperties}>
      {steps.map(([t, d]) => (
        <li key={t}>
          <b>{t}</b>
          <span>{d}</span>
        </li>
      ))}
    </ol>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {rows.map(([k, v]) => (
        <div key={k} className="reveal">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The signature card. Its fans turn only while the provider reports at least one machine free. */
export function StockGpu() {
  const { data } = useGpus();
  const free = data?.gpus.filter(inStock).length ?? 0;
  return (
    <div className="gpuplate">
      <RigGpu spinning={free > 0} slots={Math.min(4, Math.ceil(free / 4))} powered={free > 0} />
    </div>
  );
}
