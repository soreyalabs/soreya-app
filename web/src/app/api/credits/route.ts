import { activeChain } from "@/lib/config";
import { payBlocked } from "@/lib/region";
import { PAY } from "@/lib/v2";
import { session } from "@/server/auth";
import { confirmations, depositAddress, depositBlocks, inferenceBlocks, isTestnet, markupBps, payAddress } from "@/server/credits/config";
import { history, releaseExpired } from "@/server/credits/ledger";
import { dbConfigured, query } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const s = (v: bigint) => v.toString();

/** What is open and, for a signed-in wallet, its balance and ledger. Nothing here can move money. */
export async function GET(req: Request) {
  const noPay = payBlocked(req.headers);
  const gates = (wallet?: string) => {
    const deposits = depositBlocks({ wallet, noPay }), inference = inferenceBlocks({ wallet, noPay });
    return {
      deposits: { open: deposits.length === 0, blocks: deposits, address: deposits.length ? null : depositAddress(), confirmations: Number(confirmations()) },
      inference: { open: inference.length === 0, blocks: inference, markupBps: Number(markupBps()) },
    };
  };
  const base = {
    network: { id: activeChain.id, name: activeChain.name, testnet: isTestnet },
    token: { address: payAddress, decimals: PAY.decimals },
    ...gates(),
    ledger: dbConfigured(),
    account: null as null | object,
  };
  if (dbConfigured()) {
    try {
      let a = await session();
      // An answer lost to a crash leaves a reservation behind; looking at the balance is enough to get it back.
      if (a && a.held > 0n && (await releaseExpired())) a = await session();
      if (a) {
        Object.assign(base, gates(a.wallet));
        const [rows, refunds] = await Promise.all([history(a.id), query<{ id: string; amount: bigint; status: string; created_at: Date }>("select id, amount, status, created_at from refunds where account_id=$1 order by created_at desc limit 10", [a.id])]);
        base.account = {
          wallet: a.wallet,
          balance: s(a.balance),
          held: s(a.held),
          available: s(a.balance - a.held),
          entries: rows.map((r) => ({ id: s(r.id), kind: r.kind, amount: s(r.amount), after: s(r.balance_after), meta: r.meta, at: r.created_at })),
          refunds: refunds.map((r) => ({ id: r.id, amount: s(r.amount), status: r.status, at: r.created_at })),
        };
      }
    } catch {
      return Response.json({ ...base, ledger: false, deposits: { ...base.deposits, open: false, blocks: ["The credit ledger isn't answering."], address: null }, inference: { ...base.inference, open: false, blocks: ["The credit ledger isn't answering."] } }, { headers: { "cache-control": "no-store" } });
    }
  }
  return Response.json(base, { headers: { "cache-control": "no-store" } });
}
