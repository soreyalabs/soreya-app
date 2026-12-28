import { bad, body, guard, session } from "@/server/auth";
import { cancelRefund, requestRefund } from "@/server/credits/deposits";
import { CreditError } from "@/server/credits/ledger";
import { dbConfigured } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (e: unknown) => (e instanceof CreditError ? bad(e.code === "insufficient" ? 402 : e.code === "not_found" ? 404 : 409, e.code, e.message) : bad(503, "ledger", "The credit ledger isn't answering."));

/** Reserves unused credit for a refund to the wallet that deposited it. The operator pays it and proves it on-chain. Works while deposits are paused. */
export async function POST(req: Request) {
  if (!dbConfigured()) return bad(503, "closed", "The credit ledger isn't connected.");
  const g = guard(req);
  if (g) return g;
  const a = await session();
  if (!a) return bad(401, "signin", "Sign in first.");
  const b = await body<{ amount?: unknown; cancel?: unknown }>(req);
  try {
    if (typeof b?.cancel === "string") {
      if (!/^[0-9a-f-]{36}$/.test(b.cancel)) return bad(400, "id", "Unknown refund.");
      await cancelRefund(a, b.cancel);
      return Response.json({ ok: true });
    }
    if (typeof b?.amount !== "string" || !/^\d{1,15}$/.test(b.amount)) return bad(400, "amount", "Enter an amount.");
    const r = await requestRefund(a, BigInt(b.amount));
    return Response.json({ id: r.id, amount: r.amount.toString() });
  } catch (e) {
    return fail(e);
  }
}
