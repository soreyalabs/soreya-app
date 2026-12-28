"use client";

import { useEffect } from "react";
import { reportError } from "@/components/ErrorReporter";

/** Shown only if the root layout itself fails. Reports the error and offers a reload, in the site's own words and colours. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportError(error.message || "render error", error.stack), [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", background: "#0a0a0a", color: "#f2f2f2", font: "16px/1.5 system-ui, sans-serif", display: "grid", placeItems: "center" }}>
        <main style={{ padding: 24, maxWidth: 520 }}>
          <h1 style={{ fontWeight: 500, fontSize: 28, margin: "0 0 12px" }}>
            Something broke. <span style={{ color: "#8a8a8a" }}>It has been reported.</span>
          </h1>
          <button onClick={reset} style={{ background: "#55E6A5", color: "#0a0a0a", border: 0, borderRadius: 6, padding: "10px 16px", font: "inherit", cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
