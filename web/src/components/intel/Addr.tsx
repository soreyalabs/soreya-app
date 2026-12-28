"use client";

import Link from "next/link";
import { useState } from "react";
import { explorerAddress } from "@/lib/config";
import { shortAddr } from "@/lib/format";

/** An address with in-app routes (Wallet Intelligence, optional Token Scanner), explorer link and copy. */
export function Addr({ a, name, scan, full }: { a: string; name?: string | null; scan?: boolean; full?: boolean }) {
  const [copied, setCopied] = useState(false);
  const ex = explorerAddress(a);
  return (
    <span className="addr">
      <Link href={`/wallet?address=${a}`} className="addr__main mono" title={`Open ${a} in Wallet Intelligence`}>
        {name ? <span className="addr__name">{name}</span> : null}
        <span>{full ? a : shortAddr(a)}</span>
      </Link>
      <span className="addr__acts">
        {scan && (
          <Link href={`/scanner?token=${a}`} className="addr__act" aria-label={`Scan ${a} as a token`} title="Scan as token">
            Scan
          </Link>
        )}
        <button
          type="button"
          className="addr__act"
          aria-label={`Copy ${a}`}
          onClick={() => {
            navigator.clipboard?.writeText(a).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              },
              () => {},
            );
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        {ex && (
          <a href={ex} target="_blank" rel="noreferrer" className="addr__act" aria-label={`${a} on the explorer`}>
            ↗
          </a>
        )}
      </span>
    </span>
  );
}
