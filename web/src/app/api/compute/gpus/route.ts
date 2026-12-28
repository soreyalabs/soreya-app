import type { GpuFeed, GpuType } from "@/lib/compute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QUERY = "query{gpuTypes{id displayName manufacturer memoryInGb secureCloud communityCloud securePrice communityPrice lowestPrice(input:{gpuCount:1}){uninterruptablePrice stockStatus}}}";
const TTL = 60_000;
let cache: GpuFeed | null = null;
let pending: Promise<GpuFeed> | null = null;

type Raw = { id: string; displayName: string; manufacturer: string; memoryInGb: number; secureCloud: boolean; communityCloud: boolean; securePrice: number; communityPrice: number; lowestPrice: { uninterruptablePrice: number | null; stockStatus: string | null } | null };
const price = (offered: boolean, p: number) => (offered && typeof p === "number" && p > 0 ? p : null);

/**
 * The catalogue fills clouds it doesn't offer with placeholder prices, and "lowest price" can return one of them.
 * A live price counts only if it matches a cloud that is offered; otherwise the cheapest offered price is used.
 */
function livePrice(low: number | null, offered: number[]): number | null {
  if (low === null || offered.length === 0) return null;
  return offered.some((p) => Math.abs(p - low) < 0.005) ? low : Math.min(...offered);
}

/** Runpod's public catalogue. No key, no account data, read-only. */
async function read(): Promise<GpuFeed> {
  const r = await fetch("https://api.runpod.io/graphql", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: QUERY }), signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!r.ok) throw new Error(`provider ${r.status}`);
  const rows = ((await r.json()) as { data?: { gpuTypes?: Raw[] } }).data?.gpuTypes;
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("provider returned no catalogue");
  const gpus = rows
    .filter((g) => g.memoryInGb > 0 && g.id !== "unknown")
    .map((g): GpuType => {
      const secure = price(g.secureCloud, g.securePrice), community = price(g.communityCloud, g.communityPrice);
      const now = livePrice(g.lowestPrice?.uninterruptablePrice ?? null, [secure, community].filter((p) => p !== null));
      return { id: g.id, name: g.displayName, maker: g.manufacturer, memoryGb: g.memoryInGb, secure, community, now, stock: now === null ? null : (g.lowestPrice?.stockStatus ?? null) };
    })
    .filter((g) => g.secure !== null || g.community !== null)
    .sort((a, b) => b.memoryGb - a.memoryGb || a.name.localeCompare(b.name));
  return { at: Date.now(), provider: "Runpod", gpus };
}

export async function GET() {
  try {
    if (!cache || Date.now() - cache.at > TTL) {
      pending ??= read().finally(() => {
        pending = null;
      });
      cache = await pending;
    }
    return Response.json(cache, { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=120" } });
  } catch {
    // A short outage may show the last reading, with its real time. Anything older is not shown as a price.
    if (cache && Date.now() - cache.at < 10 * 60_000) return Response.json(cache, { headers: { "cache-control": "no-store" } });
    return Response.json({ error: "The GPU provider didn't answer." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
