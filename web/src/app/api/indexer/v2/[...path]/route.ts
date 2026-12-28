import { isAddress } from "viem";
import { dbConfigured } from "@/server/db";
import * as read from "@/server/indexer/read";
import { IndexerBusy, sync, target, type Kind } from "@/server/indexer/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * SOREYA's own indexer, answering the part of the Blockscout v2 API the intel readers use. Built from public RPC logs.
 * Anything it doesn't index (labels, verification, creators, reputation) answers 404, which the readers show as unavailable.
 */
const nope = () => Response.json({ message: "Not indexed by SOREYA" }, { status: 404 });

/** A short catch-up before reading, if the target is new or more than 30 s behind. The page continues it through /sync. */
async function fresh(k: Kind, a: string) {
  const t = await target(k, a);
  if (t?.synced_at && Date.now() - t.synced_at.getTime() < 30_000) return;
  await sync(k, a, 5_000).catch((e) => {
    if (!(e instanceof IndexerBusy)) throw e;
  });
}

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!dbConfigured()) return nope();
  const [kind, raw, sub, ...rest] = (await params).path;
  if (!raw || !isAddress(raw) || rest.length) return nope();
  const a = raw.toLowerCase();
  const u = new URL(req.url);
  try {
    if (kind === "tokens") {
      await fresh("token", a);
      if (sub === "counters") return Response.json(await read.tokenCounters(a));
      if (sub === "holders") return Response.json(await read.holders(a));
      if (sub === "transfers") return Response.json(await read.tokenTransfers(a));
      return nope(); // /tokens/{a}: name, symbol and supply are read on-chain by the scanner itself
    }
    if (kind === "addresses" && sub) {
      if (!["tabs-counters", "token-balances", "transactions", "token-transfers"].includes(sub)) return nope();
      await fresh("wallet", a);
      if (sub === "tabs-counters") return Response.json(await read.tabCounters(a));
      if (sub === "token-balances") return Response.json(await read.tokenBalances(a));
      if (sub === "token-transfers") return Response.json(await read.addressTransfers(a));
      const b = u.searchParams.get("before_block");
      return Response.json(await read.transactions(a, b && /^\d+$/.test(b) ? BigInt(b) : null));
    }
    return nope();
  } catch (e) {
    return Response.json({ message: e instanceof IndexerBusy ? e.message : "Indexer error" }, { status: 503 });
  }
}
