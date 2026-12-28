import { isAddress } from "viem";
import { dbConfigured } from "@/server/db";
import { IndexerBusy, sync } from "@/server/indexer/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

/** Continues indexing one token or wallet for up to about 20 s, then reports how far it got. Read-only on the chain. */
export async function POST(req: Request) {
  if (!dbConfigured()) return Response.json({ error: "no ledger" }, { status: 503 });
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return Response.json({ error: "cross-origin" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { kind?: string; address?: string };
  if ((b.kind !== "token" && b.kind !== "wallet") || !b.address || !isAddress(b.address)) return Response.json({ error: "bad request" }, { status: 400 });
  try {
    return Response.json(await sync(b.kind, b.address, 20_000));
  } catch (e) {
    return Response.json({ error: e instanceof IndexerBusy ? e.message : "Indexer error" }, { status: 503 });
  }
}
