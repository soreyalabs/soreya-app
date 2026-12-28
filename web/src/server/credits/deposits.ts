import "server-only";
import { parseEventLogs, erc20Abi, type Hex } from "viem";
import { activeChain, isMainnet } from "@/lib/config";
import { query, tx } from "../db";
import { chainClient, confirmations, depositAddress, depositStartBlock, tokenVerified, payAddress } from "./config";
import { CreditError, holdIn, post, settleIn, type Account } from "./ledger";

/**
 * On mainnet a deposit also waits until its block is final by the chain's own account (the RPC's "finalized" block),
 * whatever the confirmation count says. If the RPC can't tell, it isn't final yet.
 */
async function finalOnChain(c: ReturnType<typeof chainClient>, block: bigint): Promise<boolean> {
  if (!isMainnet) return true;
  const f = await c.getBlock({ blockTag: "finalized" }).catch(() => null);
  return !!f && block <= f.number;
}

export type DepositResult =
  | { state: "pending"; have: number; need: number }
  | { state: "credited"; amount: bigint; already: boolean }
  | { state: "rejected"; reason: string };

/**
 * Credits USDC this wallet sent to the deposit address in `hash`. The chain is the only source of truth:
 * the caller supplies a hash, never an amount. Each transfer log can be credited once, ever.
 */
export async function claimDeposit(account: Account, hash: Hex): Promise<DepositResult> {
  const to = depositAddress(), token = payAddress;
  if (!to || !token) return { state: "rejected", reason: "Deposits aren't open." };
  if (!(await tokenVerified())) return { state: "rejected", reason: "USDC couldn't be verified on this network. Try again." };
  const c = chainClient();
  const rc = await c.getTransactionReceipt({ hash }).catch(() => null);
  if (!rc) return { state: "pending", have: 0, need: Number(confirmations()) };
  if (rc.status !== "success") return { state: "rejected", reason: "That transaction failed on-chain." };

  const logs = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: rc.logs.filter((l) => l.address.toLowerCase() === token.toLowerCase()) });
  const toUs = logs.filter((l) => l.args.to.toLowerCase() === to.toLowerCase());
  const mine = toUs.filter((l) => l.args.from.toLowerCase() === account.wallet && l.args.value > 0n);
  if (mine.length === 0) return { state: "rejected", reason: toUs.length ? "That deposit came from another wallet. Sign in with the wallet that sent it." : "That transaction didn't send USDC to the deposit address." };
  if (account.wallet === to.toLowerCase()) return { state: "rejected", reason: "The deposit address can't credit itself." };

  if (rc.blockNumber < depositStartBlock()) return { state: "rejected", reason: "That transfer was made before deposits opened." };

  const head = await c.getBlockNumber();
  const have = head - rc.blockNumber + 1n, need = confirmations();
  if (have < need) return { state: "pending", have: Number(have < 0n ? 0n : have), need: Number(need) };
  // The block must still be on the canonical chain.
  const block = await c.getBlock({ blockNumber: rc.blockNumber });
  if (block.hash !== rc.blockHash) return { state: "pending", have: 0, need: Number(need) };
  if (!(await finalOnChain(c, rc.blockNumber))) return { state: "pending", have: Number(need - 1n), need: Number(need) };

  let total = 0n, fresh = 0n;
  await tx(async (db) => {
    for (const l of mine) {
      total += l.args.value;
      const ins = await db.query("insert into deposits(chain_id, tx_hash, log_index, account_id, amount, block_number, block_hash) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing returning 1", [activeChain.id, hash.toLowerCase(), l.logIndex, account.id, l.args.value, rc.blockNumber, rc.blockHash]);
      if (ins.rowCount === 0) continue;
      if (!(await post(db, account.id, "deposit", l.args.value, `${activeChain.id}:${hash.toLowerCase()}:${l.logIndex}`, { tx: hash.toLowerCase() }))) throw new CreditError("conflict", "Deposit was already recorded.");
      fresh += l.args.value;
    }
  });
  return { state: "credited", amount: fresh > 0n ? fresh : total, already: fresh === 0n };
}

export async function requestRefund(account: Account, amount: bigint) {
  if (amount <= 0n) throw new CreditError("invalid", "Enter an amount.");
  return tx(async (c) => {
    const id = (await c.query("select gen_random_uuid() as id")).rows[0].id as string;
    const h = await holdIn(c, account.id, "refund", id, amount, null);
    const open = await c.query("select 1 from refunds where account_id=$1 and status='requested'", [account.id]);
    if (open.rowCount) throw new CreditError("conflict", "A refund is already waiting.");
    await c.query("insert into refunds(id, account_id, hold_id, amount) values($1,$2,$3,$4)", [id, account.id, h.id, amount]);
    return { id, amount };
  });
}

export async function cancelRefund(account: Account, id: string) {
  return tx(async (c) => {
    await c.query("select 1 from accounts where id=$1 for update", [account.id]);
    const r = (await c.query("select * from refunds where id=$1 and account_id=$2 for update", [id, account.id])).rows[0];
    if (!r) throw new CreditError("not_found", "No such refund.");
    if (r.status !== "requested") throw new CreditError("conflict", "That refund is already closed.");
    if (r.paying_at) throw new CreditError("conflict", "This refund is being paid now, so it can't be cancelled.");
    await settleIn(c, r.hold_id, 0n, "refund");
    await c.query("update refunds set status='cancelled', closed_at=now() where id=$1", [id]);
  });
}

/** What the deposit wallet holds on-chain beside what accounts are owed. Holding less means money left that the ledger doesn't know of. */
export async function backing(): Promise<{ holds: string; owed: string; short: string } | null> {
  const wallet = depositAddress();
  if (!wallet || !payAddress) return null;
  const holds = await chainClient().readContract({ address: payAddress, abi: erc20Abi, functionName: "balanceOf", args: [wallet] });
  const { owed } = (await query<{ owed: bigint }>("select coalesce(sum(balance),0)::bigint as owed from accounts where chain_id=$1", [activeChain.id]))[0];
  return { holds: holds.toString(), owed: owed.toString(), short: (owed > holds ? owed - holds : 0n).toString() };
}

/**
 * Operator step, BEFORE paying by hand: from here on the owner can't cancel. Returns exactly what to pay.
 * `on: false` undoes it, only for a payment that was never sent.
 */
export async function markPaying(id: string, on: boolean): Promise<{ wallet: string; amount: string }> {
  const r = (await query<{ amount: bigint; wallet: string }>("update refunds r set paying_at = case when $3 then coalesce(r.paying_at, now()) end from accounts a where a.id=r.account_id and r.id=$1 and a.chain_id=$2 and r.status='requested' returning r.amount, a.wallet", [id, activeChain.id, on]))[0];
  if (!r) throw new CreditError("not_found", "No refund is waiting under that id.");
  return { wallet: r.wallet, amount: r.amount.toString() };
}

/** Operator step, after paying by hand: proves the payment on-chain, then closes the books. Never sends anything. */
export async function confirmRefund(id: string, hash: Hex): Promise<string> {
  const from = depositAddress(), token = payAddress;
  if (!from || !token) throw new CreditError("invalid", "Deposits aren't configured.");
  const r = (await query<{ amount: bigint; status: string; wallet: string; hold_id: string; account_id: bigint }>("select r.amount, r.status, r.hold_id, r.account_id, a.wallet from refunds r join accounts a on a.id=r.account_id where r.id=$1 and a.chain_id=$2", [id, activeChain.id]))[0];
  if (!r) throw new CreditError("not_found", "No such refund.");
  if (r.status !== "requested") throw new CreditError("conflict", `Refund is already ${r.status}.`);
  const c = chainClient();
  const rc = await c.getTransactionReceipt({ hash });
  if (rc.status !== "success") throw new CreditError("invalid", "That transaction failed.");
  if ((await c.getBlockNumber()) - rc.blockNumber + 1n < confirmations()) throw new CreditError("invalid", "Not enough confirmations yet.");
  // An older transfer of the same amount to the same wallet, a rehearsal's for one, pays for nothing here.
  if (rc.blockNumber < depositStartBlock()) throw new CreditError("invalid", "That payment was made before deposits opened.");
  if (!(await finalOnChain(c, rc.blockNumber))) throw new CreditError("invalid", "That payment isn't final on-chain yet.");
  const hit = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: rc.logs.filter((l) => l.address.toLowerCase() === token.toLowerCase()) }).find((l) => l.args.from.toLowerCase() === from.toLowerCase() && l.args.to.toLowerCase() === r.wallet && l.args.value === r.amount);
  if (!hit) throw new CreditError("invalid", "That transaction doesn't pay this refund exactly, from the deposit address to the depositor.");
  const used = await query("select 1 from refunds where paid_tx=$1 and paid_log=$2", [hash.toLowerCase(), hit.logIndex]);
  if (used.length) throw new CreditError("conflict", "That payment already closed another refund.");
  await tx(async (db) => {
    await db.query("select 1 from accounts where id=$1 for update", [r.account_id]);
    const cur = (await db.query("select status from refunds where id=$1 for update", [id])).rows[0];
    if (cur.status !== "requested") throw new CreditError("conflict", "Refund changed while confirming.");
    await settleIn(db, r.hold_id, r.amount, "refund", { tx: hash.toLowerCase() });
    await db.query("update refunds set status='paid', paid_tx=$2, paid_log=$3, closed_at=now() where id=$1", [id, hash.toLowerCase(), hit.logIndex]);
  });
  return `${r.wallet} ${r.amount}`;
}
