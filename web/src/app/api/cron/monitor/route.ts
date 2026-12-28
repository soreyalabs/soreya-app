import { createHash, timingSafeEqual } from "node:crypto";
import { heartbeat, heartbeatAges } from "@/server/compute/rentals";
import { dbConfigured } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/**
 * The watchdog reports here while it runs in dry-run (monitoring-only) mode. It records "watchdog-monitor", which never
 * counts towards opening rentals: a watchdog that won't delete anything is not a safeguard yet.
 */
export async function POST(req: Request) {
  const secret = process.env.WATCHDOG_SECRET;
  if (!secret || secret.length < 24 || secret === process.env.CRON_SECRET || !same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!dbConfigured()) return Response.json({ error: "no ledger" }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { checked?: unknown; errors?: unknown; dryRun?: unknown };
  if (b.dryRun !== true || typeof b.checked !== "number" || b.errors !== 0) return Response.json({ error: "not a clean monitoring run" }, { status: 422 });
  await heartbeat("watchdog-monitor");
  return Response.json({ ok: true, counts: false, heartbeats: await heartbeatAges() });
}
