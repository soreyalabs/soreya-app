import { isHex } from "viem";
import { bad, body, guard, newNonce, signIn, signOut } from "@/server/auth";
import { dbConfigured } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const closed = () => bad(503, "closed", "Sign-in isn't available: the credit ledger isn't connected.");

/** A single-use nonce for the sign-in message. */
export async function GET() {
  if (!dbConfigured()) return closed();
  try {
    return Response.json({ nonce: await newNonce() }, { headers: { "cache-control": "no-store" } });
  } catch {
    return bad(503, "ledger", "The credit ledger isn't answering.");
  }
}

export async function POST(req: Request) {
  if (!dbConfigured()) return closed();
  const g = guard(req);
  if (g) return g;
  const b = await body<{ message?: unknown; signature?: unknown }>(req);
  if (typeof b?.message !== "string" || b.message.length > 2000 || typeof b.signature !== "string" || !isHex(b.signature)) return bad(400, "invalid", "Send the signed message.");
  try {
    const r = await signIn(req, b.message, b.signature);
    return typeof r === "string" ? bad(401, "rejected", r) : Response.json({ wallet: r.wallet });
  } catch {
    return bad(503, "ledger", "Sign-in failed. Try again.");
  }
}

export async function DELETE(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== req.headers.get("host")) return bad(403, "origin", "Cross-origin requests are not allowed.");
  if (dbConfigured()) await signOut().catch(() => {});
  return Response.json({ ok: true });
}
