import "server-only";
import { after } from "next/server";
import { metered, openUpstream, type Slot } from "./limits";

/** Longest a free answer may run. Below the functions' own limit, so it always ends on our terms. */
const DEADLINE_MS = Math.min(110_000, Number(process.env.STUDIO_DEADLINE_MS) || 110_000);

/**
 * Streams one admitted free answer and owns its whole life. Whatever ends it (finished, stopped, tab closed, deadline,
 * failure), the model call is aborted, the visitor's slot is given back once, and one line is logged without any
 * content or address.
 */
export function streamRun<E>(req: Request, tool: "studio" | "agent" | "arena", slot: Slot, run: (emit: (e: E) => void, signal: AbortSignal) => Promise<void>, onFail: E): Response {
  const enc = new TextEncoder();
  const ctrl = new AbortController();
  const t0 = Date.now();
  let timedOut = false;
  if (req.signal.aborted) ctrl.abort();
  req.signal.addEventListener("abort", () => ctrl.abort(), { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, DEADLINE_MS);

  let finished: () => void = () => {};
  const ended = new Promise<void>((r) => (finished = r));
  after(() => ended); // a cancelled request may not cut the clean-up short

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      let failed = false;
      const emit = (e: E) => {
        if (!open) return;
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          open = false;
          ctrl.abort();
        }
      };
      try {
        await metered(slot, () => run(emit, ctrl.signal));
      } catch {
        failed = true;
        if (!ctrl.signal.aborted) emit(onFail);
      } finally {
        clearTimeout(timer);
        if (timedOut) emit({ type: "error", code: "deadline", message: "This answer took too long and was ended. Ask a narrower question." } as E);
        const end = timedOut ? "deadline" : ctrl.signal.aborted ? "stopped" : failed ? "failed" : "finished";
        console.log(JSON.stringify({ run: tool, end, ms: Date.now() - t0, upstreamOpen: openUpstream() }));
        open = false;
        try {
          controller.close();
        } catch {}
        finished();
      }
    },
    cancel() {
      ctrl.abort();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
}

/** Resolves with the work, or rejects as soon as the run is stopped, so slow chain reads never hold a stopped run open. */
export function untilStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    work.catch(() => {});
    return Promise.reject(new Stopped());
  }
  return new Promise<T>((ok, no) => {
    const onAbort = () => no(new Stopped());
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(ok, no).finally(() => signal.removeEventListener("abort", onAbort));
  });
}
export class Stopped extends Error {}
