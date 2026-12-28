import type { Instrumentation } from "next";

export function register() {}

/** Every error Next catches while rendering a page or running a route goes to the monitor. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as Error & { digest?: string };
  const { report } = await import("./server/monitor");
  await report({ source: "server", message: e?.message ?? String(err), stack: e?.stack, digest: e?.digest, path: request.path, method: request.method, kind: `${context.routeType} ${context.routePath}` });
};
