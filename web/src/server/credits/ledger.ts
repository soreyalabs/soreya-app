import "server-only";
import { activeChain } from "@/lib/config";
import { query, tx, type Db } from "../db";

/** All money moves here. Lock order is always account, then hold, so transactions can't deadlock. */

export class CreditError extends Error {
  constructor(
    public code: "insufficient" | "not_found" | "conflict" | "invalid",
    message: string,
  ) {
    super(message);
  }
}
export type EntryKind = "deposit" | "inference" | "gpu" | "refund" | "adjustment";
export type Purpose = "inference" | "gpu" | "refund";
export type Account = { id: bigint; wallet: string; balance: bigint; held: bigint };
export type Hold = { id: string; account_id: bigint; purpose: Purpose; ref: string; amount: bigint; charged: bigint | null; status: "open" | "settled" | "released" };

export async function accountFor(wallet: string): Promise<Account> {
  const w = wallet.toLowerCase();
  await query("insert into accounts(chain_id, wallet) values($1, $2) on conflict (chain_id, wallet) do nothing", [activeChain.id, w]);
  return (await query<Account>("select id, wallet, balance, held from accounts where chain_id=$1 and wallet=$2", [activeChain.id, w]))[0];
}
export async function accountById(id: bigint): Promise<Account | undefined> {
  // An account from another network never signs in here.
  return (await query<Account>("select id, wallet, balance, held from accounts where id=$1 and chain_id=$2", [id, activeChain.id]))[0];
}

async function lock(c: Db, id: bigint): Promise<Account> {
  const r = (await c.query("select id, wallet, balance, held from accounts where id=$1 for update", [id])).rows[0] as Account | undefined;
  if (!r) throw new CreditError("not_found", "No such account.");
  return r;
}

/** Adds one entry and moves the balance with it. Returns false if this (kind, ref) was already recorded. */
export async function post(c: Db, accountId: bigint, kind: EntryKind, amount: bigint, ref: string, meta: object = {}): Promise<boolean> {
  if (amount === 0n) return false;
  const a = await lock(c, accountId);
  const after = a.balance + amount;
  if (after < a.held) throw new CreditError("insufficient", "Not enough credit.");
  const ins = await c.query("insert into entries(account_id, kind, amount, balance_after, ref, meta) values($1,$2,$3,$4,$5,$6) on conflict (kind, ref) do nothing returning id", [accountId, kind, amount, after, ref, JSON.stringify(meta)]);
  if (ins.rowCount === 0) return false;
  await c.query("update accounts set balance=$2 where id=$1", [accountId, after]);
  return true;
}

/** Reserves credit. The same (purpose, ref) always returns the same hold and never reserves twice. */
export async function holdIn(c: Db, accountId: bigint, purpose: Purpose, ref: string, amount: bigint, ttlSeconds: number | null): Promise<Hold & { created: boolean }> {
  if (amount <= 0n) throw new CreditError("invalid", "Nothing to reserve.");
  const a = await lock(c, accountId);
  const had = (await c.query("select * from holds where purpose=$1 and ref=$2", [purpose, ref])).rows[0] as Hold | undefined;
  if (had) {
    if (had.account_id !== accountId) throw new CreditError("conflict", "That reference belongs to another account.");
    return { ...had, created: false };
  }
  if (a.balance - a.held < amount) throw new CreditError("insufficient", "Not enough credit.");
  const h = (await c.query("insert into holds(account_id, purpose, ref, amount, expires_at) values($1,$2,$3,$4, case when $5::int is null then null else now() + make_interval(secs => $5::int) end) returning *", [accountId, purpose, ref, amount, ttlSeconds])).rows[0] as Hold;
  await c.query("update accounts set held = held + $2 where id=$1", [accountId, amount]);
  return { ...h, created: true };
}
export const hold = (accountId: bigint, purpose: Purpose, ref: string, amount: bigint, ttl: number | null) => tx((c) => holdIn(c, accountId, purpose, ref, amount, ttl));

/** Turns a hold into a charge. Never charges more than was reserved; closing twice is a no-op. */
export async function settleIn(c: Db, holdId: string, actual: bigint, kind: EntryKind, meta: object = {}): Promise<Hold> {
  const ref = (await c.query("select account_id from holds where id=$1", [holdId])).rows[0] as { account_id: bigint } | undefined;
  if (!ref) throw new CreditError("not_found", "No such reservation.");
  await lock(c, ref.account_id);
  const h = (await c.query("select * from holds where id=$1 for update", [holdId])).rows[0] as Hold;
  if (h.status !== "open") return h;
  const charge = actual < 0n ? 0n : actual > h.amount ? h.amount : actual;
  await c.query("update accounts set held = held - $2 where id=$1", [h.account_id, h.amount]);
  if (charge > 0n) await post(c, h.account_id, kind, -charge, h.ref, meta);
  return (await c.query("update holds set status=$2, charged=$3, closed_at=now() where id=$1 returning *", [holdId, charge > 0n ? "settled" : "released", charge])).rows[0] as Hold;
}
export const settle = (holdId: string, actual: bigint, kind: EntryKind, meta: object = {}) => tx((c) => settleIn(c, holdId, actual, kind, meta));
export const release = (holdId: string) => tx((c) => settleIn(c, holdId, 0n, "adjustment"));

/** Inference that never reported back: the reservation is returned and the operator absorbs the cost, which still counts toward the daily cap. */
export async function releaseExpired(): Promise<number> {
  const rows = await query<{ id: string }>("select id from holds where status='open' and purpose='inference' and expires_at < now() limit 200");
  for (const r of rows) {
    await tx(async (c) => {
      const h = await settleIn(c, r.id, 0n, "inference");
      if (h.status === "released") await c.query("update requests set status='failed', cost=0, exposure=$2 where hold_id=$1 and status='running'", [r.id, h.amount]);
    });
  }
  return rows.length;
}

export async function history(accountId: bigint, limit = 50) {
  return query<{ id: bigint; kind: EntryKind; amount: bigint; balance_after: bigint; ref: string; meta: Record<string, unknown>; created_at: Date }>("select id, kind, amount, balance_after, ref, meta, created_at from entries where account_id=$1 order by id desc limit $2", [accountId, limit]);
}

/**
 * Spent today (UTC) plus everything still reserved, so a daily cap holds even while work is running. Paid answers
 * count what they cost at the provider, not what the user paid: a stopped answer is cheap for them, not for us.
 */
export async function committedToday(c: Db, kind: "inference" | "gpu"): Promise<bigint> {
  if (kind === "inference") {
    const i = (await c.query("select coalesce((select sum(exposure) from requests where created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'),0)::bigint + coalesce((select sum(amount) from holds where purpose='inference' and status='open'),0)::bigint as s")).rows[0] as { s: bigint };
    return i.s;
  }
  const r = (await c.query("select coalesce((select -sum(amount) from entries where kind=$1 and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'),0)::bigint + coalesce((select sum(amount) from holds where purpose=$1 and status='open'),0)::bigint as s", [kind])).rows[0] as { s: bigint };
  return r.s;
}

/** The books must always agree. Used by tests and the operator tool. */
export async function audit(): Promise<string[]> {
  const bad = await query<{ wallet: string; balance: bigint; entries: bigint; held: bigint; holds: bigint }>(`
    select a.wallet, a.balance, a.held,
      coalesce((select sum(amount) from entries e where e.account_id=a.id),0)::bigint as entries,
      coalesce((select sum(amount) from holds h where h.account_id=a.id and h.status='open'),0)::bigint as holds
    from accounts a`);
  const out = bad.filter((r) => r.balance !== r.entries || r.held !== r.holds).map((r) => `${r.wallet}: balance ${r.balance} vs entries ${r.entries}, held ${r.held} vs holds ${r.holds}`);
  const d = await query<{ x: bigint; y: bigint }>("select coalesce((select sum(amount) from deposits),0)::bigint as x, coalesce((select sum(amount) from entries where kind='deposit'),0)::bigint as y");
  if (d[0].x !== d[0].y) out.push(`deposits ${d[0].x} vs deposit entries ${d[0].y}`);
  // A deposit only ever credits an account of the chain it was made on.
  const mixed = await query<{ n: bigint }>("select count(*)::bigint as n from deposits d join accounts a on a.id=d.account_id where d.chain_id <> a.chain_id");
  if (mixed[0].n > 0n) out.push(`${mixed[0].n} deposits credited an account of another chain`);
  return out;
}
