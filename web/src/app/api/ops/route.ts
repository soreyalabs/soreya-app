import { createHash, timingSafeEqual } from "node:crypto";
import { isHash } from "viem";
import { activeChain } from "@/lib/config";
import { providerCheck } from "@/server/compute/check";
import { backing, confirmRefund, markPaying } from "@/server/credits/deposits";
import { audit, CreditError } from "@/server/credits/ledger";
import { dbConfigured, query } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Operator only, with `Authorization: Bearer OPS_SECRET`. It records refunds already paid by hand; it can't send funds. */
export async function POST(req: Request) {
  const secret = process.env.OPS_SECRET;
  if (!secret || secret.length < 24 || !same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!dbConfigured()) return Response.json({ error: "no ledger" }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { action?: string; id?: string; hash?: string };
  try {
    if (b.action === "audit") return Response.json({ problems: await audit(), backing: await backing().catch(() => "unreadable") });
    // A copy of the books for the operator's own backups. Sign-in tokens and nonces are left out.
    if (b.action === "export") {
      const out: Record<string, unknown[]> = {};
      for (const t of ["schema_version", "accounts", "entries", "holds", "deposits", "refunds", "requests", "rentals", "gpu_caps", "trials", "heartbeats"]) {
        out[t] = (await query(`select * from ${t}`).catch(() => [])).map((r) => JSON.parse(JSON.stringify(r, (_k, v) => (typeof v === "bigint" ? v.toString() : v))));
      }
      return Response.json({ at: new Date().toISOString(), tables: out });
    }
    if (b.action === "heartbeats") return Response.json({ heartbeats: (await query<{ name: string; at: Date; age: number }>("select name, at, extract(epoch from now() - at)::int as age from heartbeats order by name")) });
    if (b.action === "provider") return process.env.RUNPOD_API_KEY ? Response.json(await providerCheck()) : Response.json({ error: "no provider key" }, { status: 503 });
    if (b.action === "rentals") return Response.json({ rentals: (await query<{ id: string; status: string; gpu_name: string; template: string; provider_id: string | null; rate: bigint; requested_at: Date }>("select id, status, gpu_name, template, provider_id, rate, requested_at from rentals where status not in ('stopped','failed') order by requested_at")).map((r) => ({ ...r, rate: r.rate.toString() })) });
    if (b.action === "refunds") return Response.json({ refunds: (await query<{ id: string; amount: bigint; wallet: string; created_at: Date; paying_at: Date | null }>("select r.id, r.amount, a.wallet, r.created_at, r.paying_at from refunds r join accounts a on a.id=r.account_id where r.status='requested' and a.chain_id=$1 order by r.created_at", [activeChain.id])).map((r) => ({ ...r, amount: r.amount.toString() })) });
    if ((b.action === "refund-start" || b.action === "refund-unstart") && b.id && /^[0-9a-f-]{36}$/.test(b.id)) return Response.json({ pay: await markPaying(b.id, b.action === "refund-start") });
    if (b.action === "refund-paid" && b.id && b.hash && isHash(b.hash)) return Response.json({ closed: await confirmRefund(b.id, b.hash) });
    return Response.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e instanceof CreditError ? e.message : "failed" }, { status: e instanceof CreditError ? 409 : 500 });
  }
}
