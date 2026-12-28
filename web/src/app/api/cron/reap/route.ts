import { createHash, timingSafeEqual } from "node:crypto";
import { machines, peers, quiet, reap } from "@/server/compute/rentals";
import { dbConfigured } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** The automatic shut-off job. Call it every minute with `Authorization: Bearer CRON_SECRET`. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 24 || !same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!dbConfigured()) return Response.json({ error: "no ledger" }, { status: 503 });
  try {
    if (quiet(await machines())) return Response.json({ quiet: true, active: 0, errors: 0 });
    const r = await reap(true);
    return Response.json({ ...r, ...(await peers()) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
