"use client";

import type { CSSProperties, ReactNode } from "react";

/** Skeleton shown while a real value is loading. Never substitutes a fake number. */
export function Sk({ w }: { w?: string }) {
  return <span className="sk" style={w ? { minWidth: w } : undefined} aria-label="Loading" role="status" />;
}

export function Panel({ title, children, className = "", actions, id, style }: { title?: ReactNode; children: ReactNode; className?: string; actions?: ReactNode; id?: string; style?: CSSProperties }) {
  return (
    <section className={`panel ${className}`} id={id} style={style} aria-labelledby={title && id ? `${id}-title` : undefined}>
      {title && (
        <header className="panel__head">
          <div>
            {title && (
              <h2 className="panel__title" id={id ? `${id}-title` : undefined}>
                {title}
              </h2>
            )}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Readout({ label, value, sub, focal, loading }: { label: string; value: ReactNode; sub?: ReactNode; focal?: boolean; loading?: boolean }) {
  return (
    <div className={`readout ${focal ? "readout--focal" : ""}`}>
      <p className="label">{label}</p>
      <p className="readout__value" style={{ margin: 0 }}>
        {loading ? <Sk w="5em" /> : value}
      </p>
      {sub && <p className="readout__sub" style={{ margin: 0 }}>{sub}</p>}
    </div>
  );
}

export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <h1 className="display ty-1">{title}</h1>
      {children && <p className="lede">{children}</p>}
    </header>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "danger" | "ok"; children: ReactNode }) {
  return (
    <div className={`notice notice--${tone}`} role={tone === "danger" || tone === "warn" ? "alert" : undefined}>
      {children}
    </div>
  );
}

/**
 * App page header: the H1 is a live sentence built from on-chain data, paired with one oversized figure.
 * `sentence` is undefined while data loads (a skeleton is shown, never a placeholder number).
 */
export function DataHead({
  label,
  sentence,
  figure,
  unit,
  figLabel,
  children,
}: {
  label: string;
  sentence: ReactNode | undefined;
  figure: ReactNode | undefined | null;
  unit?: string;
  figLabel: string;
  children?: ReactNode;
}) {
  return (
    <header className="dhead">
      <div className="dhead__left">
        <p className="dhead__name">{label}</p>
        <h1 className="dhead__sentence">
          <span className="sr-only">{label}: </span>
          {sentence === undefined ? <Sk w="14em" /> : sentence}
        </h1>
        {children}
      </div>
      {figure !== null && (
      <div className="dhead__fig">
        <p className="dhead__num">
          {figure === undefined ? <Sk w="2.5em" /> : figure}
          {unit && figure !== undefined && <span className="dhead__unit">{unit}</span>}
        </p>
        <p className="label">{figLabel}</p>
      </div>
      )}
    </header>
  );
}
