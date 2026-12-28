"use client";

import { useEffect } from "react";

/** Sends uncaught browser errors to /api/errors, at most five per page view. Reports only the message, stack and path. */
let sent = 0;
export function reportError(message: string, stack?: string) {
  if (sent >= 5 || !message) return;
  sent++;
  const body = JSON.stringify({ message: message.slice(0, 500), stack: stack?.slice(0, 2000), path: window.location.pathname });
  fetch("/api/errors", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
}

export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportError(e.message, e.error?.stack);
    const onReject = (e: PromiseRejectionEvent) => {
      const r = e.reason as { message?: string; stack?: string; name?: string } | undefined;
      // A wallet the user declined, or a page left mid-request, isn't a fault.
      if (r?.name === "AbortError" || /user rejected|user denied/i.test(r?.message ?? "")) return;
      reportError(r?.message ?? String(e.reason), r?.stack);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onReject);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onReject);
    };
  }, []);
  return null;
}
