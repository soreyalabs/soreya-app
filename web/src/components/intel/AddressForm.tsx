"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { isAddress } from "viem";
import { shortAddr } from "@/lib/format";

/** Address input used by both modules. Validates checksum/format locally before any network call. */
export function AddressForm({
  initial,
  onSubmit,
  label,
  placeholder,
  cta,
  picks,
  busy,
}: {
  initial?: string;
  onSubmit: (a: string) => void;
  label: string;
  placeholder: string;
  cta: string;
  picks?: { address: string; label: ReactNode }[];
  busy?: boolean;
}) {
  const [v, setV] = useState(initial ?? "");
  const [err, setErr] = useState<string | null>(null);
  const id = useId();
  useEffect(() => setV(initial ?? ""), [initial]);
  const submit = (raw: string) => {
    const a = raw.trim();
    if (!isAddress(a, { strict: false })) {
      setErr(a ? "That is not a valid 0x address (40 hex characters)." : "Paste an address first.");
      return;
    }
    setErr(null);
    onSubmit(a);
  };
  return (
    <form
      className="aform"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(v);
      }}
    >
      <label htmlFor={id} className="aform__label">
        {label}
      </label>
      <div className="aform__row">
        <span className="aform__prefix mono" aria-hidden>
          0x
        </span>
        <input
          id={id}
          className="aform__input mono"
          value={v.replace(/^0x/i, "")}
          onChange={(e) => {
            setV(`0x${e.target.value.replace(/^0x/i, "").trim()}`);
            setErr(null);
          }}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text").trim();
            if (isAddress(t, { strict: false })) {
              e.preventDefault();
              setV(t);
              submit(t);
            }
          }}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          aria-invalid={!!err}
          aria-describedby={err ? `${id}-err` : undefined}
          maxLength={42}
        />
        <button className="btn btn--primary aform__go" type="submit" disabled={busy}>
          {busy && <span className="spinner" aria-hidden />}
          {cta}
        </button>
      </div>
      {err && (
        <p id={`${id}-err`} className="tx__msg tx__msg--err" role="alert">
          {err}
        </p>
      )}
      {picks && picks.length > 0 && (
        <div className="aform__picks">
          <span className="label">Try</span>
          {picks.map((p) => (
            <button key={p.address} type="button" className="chip" onClick={() => (setV(p.address), submit(p.address))} title={p.address}>
              {p.label}
              {p.label !== shortAddr(p.address) && <span className="mono muted">{shortAddr(p.address)}</span>}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}
