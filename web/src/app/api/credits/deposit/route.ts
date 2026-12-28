import { isHash } from "viem";
import { bad, body, guard, session } from "@/server/auth";
import { depositBlocks } from "@/server/credits/config";
import { claimDeposit } from "@/server/credits/deposits";
import { dbConfigured } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Takes a transaction hash and nothing else. The amount, sender and recipient come from the chain. */
export async function POST(req: Request) {
  const a = dbConfigured() ? await session().catch(() => undefined) : null;
  if (a === undefined) return bad(503, "ledger", "The credit ledger isn't answering. Your deposit is safe; try again.");
  // Not checked by country: USDC that was already sent must be credited, so it can be refunded.
  const closed = depositBlocks({ wallet: a?.wallet });
  if (closed.length) return bad(503, "closed", closed[0]);
  const g = guard(req);
  if (g) return g;
  if (!a) return bad(401, "signin", "Sign in with the wallet that sent the deposit.");
  const b = await body<{ hash?: unknown }>(req);
  if (typeof b?.hash !== "string" || !isHash(b.hash)) return bad(400, "hash", "Enter a transaction hash.");
  try {
    const r = await claimDeposit(a, b.hash);
    return Response.json(r.state === "credited" ? { ...r, amount: r.amount.toString() } : r, { status: r.state === "rejected" ? 422 : 200 });
  } catch {
    return bad(503, "chain", "The chain or the ledger didn't answer. Your deposit is safe; try again.");
  }
}
