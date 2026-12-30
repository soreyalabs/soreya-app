"use client";

import { useState } from "react";
import { getAddress } from "viem";
import { TOKEN_ADDRESS, TOKEN_CONFIGURED } from "@/lib/config";

/** The $SORE contract address. The whole line copies it. */
export function CopyCa() {
  const [done, setDone] = useState(false);
  if (!TOKEN_CONFIGURED) return null;
  const ca = getAddress(TOKEN_ADDRESS);
  return (
    <button
      type="button"
      className="ca"
      aria-label={`Copy the $SORE contract address, ${ca}`}
      onClick={() =>
        navigator.clipboard?.writeText(ca).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          },
          () => {},
        )
      }
    >
      <span className="mono">{ca}</span>
      <b role="status">{done ? "Copied" : "Copy"}</b>
    </button>
  );
}
