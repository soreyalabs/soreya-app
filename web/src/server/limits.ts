import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac, randomUUID } from "node:crypto";
import { dbConfigured, query, tx, type Db } from "./db";

/**
 * Server-side usage limits for AI Studio, protecting a shared Anthropic credit pool.
 *
 * Layers (all enforced on the server; the browser cannot raise them):
 *  1. Kill switch: STUDIO_DISABLED=1 stops all model calls immediately.
 *  2. Per-answer caps: input size, model rounds, tool reads, output tokens and an input-token ceiling.
 *  3. Per-visitor quotas: questions per 10 minutes and per UTC day, keyed by client IP.
 *  4. Daily budget: questions and tokens per UTC day across all visitors.
 *  5. Running at once: per visitor and in total.
 *
 * A stopped or broken answer keeps the question it used and counts the most it could have cost, so stopping is never
 * a way around a limit.
 *
 * Layers 3 to 5 live in the ledger's database, so every server instance enforces the same numbers. If the database is
 * missing or down, each instance falls back to counting in its own memory. The hard ceiling on spend is the workspace
 * spend limit configured for the API key in the Anthropic Console.
 *
 * Visitors are known only by a keyed hash of their address, kept for two days.
 */

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

export const LIMITS = {
  disabled: process.env.STUDIO_DISABLED === "1",
  // per answer
  messageChars: 2000,
  historyTurns: 12,
  historyChars: 24_000,
  maxRounds: 4,
  maxToolReads: 4,
  maxOutputTokens: num(process.env.STUDIO_MAX_OUTPUT_TOKENS, 3000),
  maxInputTokensPerAnswer: num(process.env.STUDIO_MAX_INPUT_TOKENS_PER_ANSWER, 60_000),
  // per visitor
  perIp10Min: num(process.env.STUDIO_PER_IP_10MIN, 5),
  perIpDay: num(process.env.STUDIO_PER_IP_DAY, 25),
  perIpActive: num(process.env.STUDIO_PER_IP_ACTIVE, 3),
  // all visitors
  active: num(process.env.STUDIO_ACTIVE, 20),
  dailyQuestions: num(process.env.STUDIO_DAILY_QUESTIONS, 150),
  dailyTokens: num(process.env.STUDIO_DAILY_TOKENS, 1_500_000),
  // Model Arena (one run = two answers, no tools, one round each)
  arenaMaxOutputTokens: num(process.env.ARENA_MAX_OUTPUT_TOKENS, 1500),
};

/** One admitted answer. Both stores, database and memory, hold exactly this. */
type Row = { who: string; units: number; tokens: number; at: number; running: boolean };
export type Slot = { id: string; inDb: boolean; units: number };
export type Denied = { code: string; message: string; retryAfter: number };

const g = globalThis as unknown as { __soreyaRuns?: Map<string, Row>; __soreyaOpen?: { n: number } };
const memory = (g.__soreyaRuns ??= new Map());
const open = (g.__soreyaOpen ??= { n: 0 });
const TEN_MIN = 10 * 60_000;
const SLOT_MS = 130_000; // a slot can't outlive the longest possible run, even if its owner vanished
const midnight = () => Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
const visitor = (ip: string) => createHmac("sha256", process.env.OPS_SECRET || "soreya-local").update(ip).digest("hex").slice(0, 32);
/** Counted for an answer until its real usage is known, and kept if it never is. */
const assumed = (units: number) => units * (LIMITS.maxOutputTokens + 8_000);

/** The one place limits are decided. `rows` is everything admitted since midnight UTC or in the last ten minutes. */
function decide(rows: Row[], who: string, units: number): Denied | null {
  const now = Date.now(), start = midnight();
  const today = rows.filter((r) => r.at >= start), mine = rows.filter((r) => r.who === who);
  const sum = (x: Row[]) => x.reduce((n, r) => n + r.units, 0);
  const toMidnight = Math.ceil((start + 86_400_000 - now) / 1000);
  if (sum(today) + units > LIMITS.dailyQuestions || today.reduce((n, r) => n + r.tokens, 0) >= LIMITS.dailyTokens) return { code: "daily_budget", message: "AI Studio has used today's shared budget. It resets at 00:00 UTC.", retryAfter: toMidnight };
  if (sum(mine.filter((r) => r.at >= start)) + units > LIMITS.perIpDay) return { code: "ip_day", message: `You have asked ${LIMITS.perIpDay} questions today, the daily limit. It resets at 00:00 UTC.`, retryAfter: toMidnight };
  const recent = mine.filter((r) => now - r.at < TEN_MIN && r.units > 0);
  if (sum(recent) + units > LIMITS.perIp10Min) {
    const wait = Math.max(1, Math.ceil((Math.min(now, ...recent.map((r) => r.at)) + TEN_MIN - now) / 1000));
    return { code: "ip_burst", message: `Limit of ${LIMITS.perIp10Min} answers per 10 minutes reached (an Arena run uses 2). Try again in ${Math.ceil(wait / 60)} min.`, retryAfter: wait };
  }
  const live = (r: Row) => r.running && now - r.at < SLOT_MS;
  if (mine.filter(live).length >= LIMITS.perIpActive) return { code: "busy", message: `You have ${LIMITS.perIpActive} answers running. Wait for one to finish or stop it.`, retryAfter: 5 };
  if (rows.filter(live).length >= LIMITS.active) return { code: "busy", message: "Many answers are running right now. Try again in a moment.", retryAfter: 10 };
  return null;
}

/**
 * Admits a request costing `units` model answers (an Arena run costs 2) or explains which limit stopped it.
 * Counts the units and takes a running slot when admitted; the caller must give the slot back with `leave`.
 */
export async function admit(ip: string, units = 1): Promise<{ slot: Slot } | { denied: Denied }> {
  if (LIMITS.disabled) return { denied: { code: "disabled", message: "AI Studio is paused by the operator.", retryAfter: 3600 } };
  const who = visitor(ip);
  if (dbConfigured()) {
    try {
      return await tx(async (c) => {
        await c.query("select pg_advisory_xact_lock(774414)"); // one admission at a time, across every instance
        const denied = decide(await recentRows(c), who, units);
        if (denied) return { denied };
        const id = (await c.query("insert into free_runs(who, units, tokens) values($1,$2,$3) returning id", [who, units, assumed(units)])).rows[0].id as string;
        await c.query("delete from free_runs where at < now() - interval '2 days'");
        return { slot: { id, inDb: true, units } };
      });
    } catch {
      // Fall through: the tools keep working on this instance's own count.
    }
  }
  const floor = Math.min(midnight(), Date.now() - TEN_MIN);
  for (const [k, r] of memory) if (r.at < floor) memory.delete(k);
  const denied = decide([...memory.values()], who, units);
  if (denied) return { denied };
  const id = randomUUID();
  memory.set(id, { who, units, tokens: assumed(units), at: Date.now(), running: true });
  return { slot: { id, inDb: false, units } };
}

async function recentRows(c: Db): Promise<Row[]> {
  const r = await c.query("select who, units, tokens::text as tokens, (extract(epoch from at) * 1000)::bigint::text as at, ended_at is null as running from free_runs where at >= least(date_trunc('day', now() at time zone 'utc') at time zone 'utc', now() - interval '10 minutes')");
  return r.rows.map((x: { who: string; units: number; tokens: string; at: string; running: boolean }) => ({ who: x.who, units: x.units, tokens: Number(x.tokens), at: Number(x.at), running: x.running }));
}

type Meter = { tokens: number; refunded: boolean };
const meters = new AsyncLocalStorage<Meter>();
/** Runs one admitted answer. However it ends, its slot is given back and its real token use replaces the assumed one. */
export async function metered(slot: Slot, work: () => Promise<void>): Promise<void> {
  const m: Meter = { tokens: 0, refunded: false };
  try {
    await meters.run(m, work);
  } finally {
    await leave(slot, m);
  }
}
async function leave(slot: Slot, m: Meter) {
  const units = m.refunded ? 0 : slot.units;
  if (!slot.inDb) {
    const r = memory.get(slot.id);
    if (r) Object.assign(r, { running: false, tokens: m.tokens, units });
    return;
  }
  for (let n = 0; n < 3; n++) {
    try {
      await query("update free_runs set ended_at=now(), tokens=$2, units=$3 where id=$1 and ended_at is null", [slot.id, m.tokens, units]);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300 * 2 ** n));
    }
  }
  // Still unreachable: the slot frees itself after SLOT_MS and the assumed tokens stay counted.
}

/** Gives the answers back for a request that ended before any model was called. */
export function refund() {
  const m = meters.getStore();
  if (m) m.refunded = true;
}

/** Adds model usage to the running answer. */
export function recordTokens(n: number) {
  const m = meters.getStore();
  if (m) m.tokens += n;
}

/** A model call that never reported its usage: counts its input plus everything it was allowed to write. */
export function recordUnfinished(input: number | null, promptChars: number, maxOut: number) {
  recordTokens((input ?? Math.ceil(promptChars / 3)) + maxOut);
}

/** Tracks one open model call. Call the result exactly when that call has ended, however it ended. */
export function trackUpstream(): () => void {
  open.n++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    open.n--;
  };
}
export const openUpstream = () => open.n;
