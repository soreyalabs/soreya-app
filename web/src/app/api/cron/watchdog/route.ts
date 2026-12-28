import { createHash, timingSafeEqual } from "node:crypto";
import { heartbeat, peers, quiet } from "@/server/compute/rentals";
import { dbConfigured } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** The independent watchdog reports here after it has checked every machine. Its secret differs from the shut-off job's. */
export async function POST(req: Request) {
  const secret = process.env.WATCHDOG_SECRET;
  if (!secret || secret.length < 24 || secret === process.env.CRON_SECRET || !same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!dbConfigured()) return Response.json({ error: "no ledger" }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { checked?: unknown; errors?: unknown };
  // A run that couldn't see the provider, or failed to end something, is not a sign of life.
  if (typeof b.checked !== "number" || b.errors !== 0) return Response.json({ error: "not a clean run" }, { status: 422 });
  if (quiet(b.checked)) return Response.json({ ok: true, quiet: true });
  try {
    await heartbeat("watchdog");
    return Response.json({ ok: true, ...(await peers()) });
  } catch {
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
