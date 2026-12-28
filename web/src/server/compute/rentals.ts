import "server-only";
import { createHash, createHmac } from "node:crypto";
import { connect } from "node:net";
import { activeChain } from "@/lib/config";
import { DISK_HOUR, PAUSED_HOUR, templateById, TEMPLATES, type Template } from "@/lib/templates";
import { depositBlocks, isTestnet, rentalMarkupBps, usdLimit } from "../credits/config";
import { committedToday, CreditError, holdIn, releaseExpired, settleIn, type Account } from "../credits/ledger";
import { query, tx, type Db } from "../db";
import { BOOT } from "./boot";
import { runpod, RunpodError, type CatalogGpu, type Cloud, type Pod } from "./runpod";

/**
 * GPU rentals. Rules that hold at every step:
 *  - the whole session, paused time included, is reserved before a machine is requested, so a rental can never cost more;
 *  - GPU time is billed from the moment the machine itself answers, not from when the provider calls it running, which
 *    includes downloading the image; it ends the moment a stop was asked for;
 *  - a machine is never forgotten: the shut-off job reconciles our rows with the provider's list and ends strays;
 *  - each machine carries its own limits in its name, so a watchdog with no access to us can end it too;
 *  - no rental starts unless both the shut-off job and the watchdog have reported in within the last few minutes.
 */

const num = (k: string, d: number) => (Number(process.env[k]) > 0 ? Number(process.env[k]) : d);
export const RENT = {
  prefix: "soreya-",
  minMinutes: 30,
  maxMinutes: () => num("RENTAL_MAX_MINUTES", 1440),
  maxRate: () => usdLimit("RENTAL_MAX_HOURLY_USD", 3),
  maxActive: () => num("RENTAL_MAX_ACTIVE", 3),
  perAccount: () => num("RENTAL_PER_ACCOUNT", 2),
  dailyLimit: () => usdLimit("RENTAL_DAILY_LIMIT_USD", 25),
  minBalance: () => usdLimit("RENTAL_MIN_PROVIDER_BALANCE_USD", 10),
  maxPausedMinutes: () => num("RENTAL_MAX_PAUSED_MINUTES", 240),
  startTimeoutMin: 15,
  /** Runpod bills a machine that is still starting; the renter isn't billed. This many may be deleted that way in 24 hours. */
  maxFreeStarts: 5,
  heartbeatSec: 180,
  /** With no machine the jobs report twice each half hour, so this is how old a report may be before renting closes. */
  restSec: 35 * 60,
};
export const DELETED = "Deleted by you.";
type Status = "requested" | "starting" | "running" | "pausing" | "paused" | "stopping" | "stopped" | "failed";
export type Rental = { id: string; account_id: bigint; gpu_id: string; gpu_name: string; cloud: Cloud; rate: bigint; minutes: number; hold_id: string; provider_id: string | null; status: Status; ssh: object | null; reason: string | null; cost: bigint | null; requested_at: Date; billing_from: Date | null; last_seen: Date | null; stop_at: Date | null; closed_at: Date | null; template: string; disk_gb: number; volume_gb: number; web: boolean; idle_rate: bigint; run_secs: number; idle_secs: number; idle_from: Date | null; paused_minutes: number; asked_at: Date | null; metrics: object | null };
const OPEN = "('requested','starting','running','pausing','paused','stopping')";

/** sha256 of the boot script every machine would start with now. */
export const BOOT_SHA = createHash("sha256").update(BOOT).digest("hex");
/** sha256 of a template's own install script, if it has one. */
export const setupSha = (t: Template) => (t.setup ? createHash("sha256").update(t.setup.script).digest("hex") : undefined);
/** A template's real-machine test still describes what would run: same image digest, boot script and install script. */
export const isVerified = (t: Template) => !!t.verified && t.verified.digest === t.digest && t.verified.boot === BOOT_SHA && t.verified.setup === setupSha(t);
/**
 * Templates that may be started: listed by the operator in RENTAL_TESTED_TEMPLATES and, against the real provider, backed
 * by a real-machine test of exactly what would run. The local mock suite (which can never reach a real machine, see
 * rentalBlocks) uses the list alone, so it can exercise every template's start path.
 */
export const testedTemplates = () =>
  [...new Set((process.env.RENTAL_TESTED_TEMPLATES ?? "").split(",").map((s) => s.trim()))].filter((s) => {
    const t = templateById(s);
    return !!t && (process.env.RENTALS_TEST_MODE === "local-mock" || isVerified(t));
  });

/** Why rentals are closed. Every item is required; none can be skipped in production. */
export async function rentalBlocks(noPay = false): Promise<string[]> {
  const out = depositBlocks({ noPay });
  if (!process.env.RUNPOD_API_KEY) out.push("The GPU provider account isn't connected.");
  if (process.env.RENTALS_APPROVED !== "yes") out.push("Rentals haven't been approved yet.");
  if (testedTemplates().length === 0) out.push("No template has passed a test on a real machine yet.");
  if (!accessSecret()) out.push("Machine access keys aren't configured.");
  if (isTestnet && process.env.RENTALS_TEST_MODE !== "local-mock") out.push("Test credits can't rent real machines.");
  if (process.env.RENTALS_TEST_MODE === "local-mock" && !/^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.RUNPOD_API_BASE ?? "")) out.push("Test mode only works against a local mock provider.");
  if (out.length === 0) {
    const hb = await query<{ name: string }>("select name from heartbeats where name in ('reaper','watchdog') and at > now() - make_interval(secs => $1)", [RENT.restSec]).catch(() => []);
    const alive = hb.map((x) => x.name);
    if (!alive.includes("reaper")) out.push("The automatic shut-off job isn't running.");
    if (!alive.includes("watchdog")) out.push("The independent shut-off watchdog isn't reporting.");
    if (out.length === 0 && !(await providerReady())) out.push("The provider account can't confirm prices and funds.");
  }
  return out;
}

/** The key must be able to read prices and funds, or every start would fail at the last step. Remembered for a minute. */
let ready: { at: number; ok: boolean } | null = null;
async function providerReady(): Promise<boolean> {
  if (!ready || Date.now() - ready.at > (ready.ok ? 60_000 : 10_000)) {
    const ok = await Promise.all([catalog("SECURE"), runpod.balance()]).then(([g, b]) => g.length > 0 && Number.isFinite(b) && micro(b) >= RENT.minBalance(), () => false);
    ready = { at: Date.now(), ok };
  }
  return ready.ok;
}

// ── access ──
const accessSecret = () => {
  const s = process.env.ACCESS_SECRET || process.env.OPS_SECRET || "";
  return s.length >= 24 ? s : null;
};
/** Web log-ins are derived per machine and app, never stored, and worthless once the machine is gone. */
export const accessKey = (rentalId: string, app: string) => createHmac("sha256", accessSecret()!).update(`${app}:${rentalId}`).digest("hex").slice(0, 40);
const PROVIDER_ID = /^[a-z0-9]{6,40}$/i;

export function podEnv(t: Template, id: string, sshKey: string, web: boolean): Record<string, string> {
  if (/[{}]/.test(sshKey)) throw new Error("unsafe key"); // the provider expands {{ … }}
  // The provider puts a key into every machine's environment, and the container's first process keeps it whatever our
  // command does. Setting the name ourselves replaced it there on a real machine, and the
  // renter isn't root, so can't read that process.
  const env: Record<string, string> = { PUBLIC_KEY: sshKey, RUNPOD_API_KEY: "removed" };
  for (const a of t.web)
    // ComfyUI won't start without a password, so it always gets one. Jupyter starts only when asked for.
    if (web || a.id === "comfyui") env[a.env] = accessKey(id, a.id);
  if (!web) Object.assign(env, t.envOff ?? {});
  return env;
}
export const podPorts = (t: Template, web: boolean) => ["22/tcp", ...(web ? t.web.map((a) => `${a.port}/http`) : [])];
/**
 * Every machine starts through SOREYA's boot (boot.ts): the renter is an unprivileged user and root is locked. The
 * image's own wrapper runs first where it has one; its start script does not run as root.
 */
export const podEntry = (t: Template) => [...t.pre, "/bin/bash", "-c", BOOT, "soreya-boot", t.boot, t.mount, ...(t.setup ? [t.id, t.setup.script] : [])];

// ── price ──
const micro = (usd: number) => BigInt(Math.ceil(usd * 1_000_000 - 1e-6));
export const withMarkup = (v: bigint) => (v * (10_000n + rentalMarkupBps()) + 9_999n) / 10_000n;
/** What the user pays per running hour: provider price, both disks, and any markup. */
export const rateFor = (g: CatalogGpu, cloud: Cloud, gb: number): bigint | null => {
  const p = cloud === "SECURE" ? (g.secure ? g.price.secure : null) : g.community ? g.price.community : null;
  return typeof p === "number" && p > 0 ? withMarkup(micro(p) + DISK_HOUR * BigInt(gb)) : null;
};
export const costFor = (rate: bigint, seconds: number) => (rate * BigInt(Math.max(0, Math.ceil(seconds))) + 3_599n) / 3_600n;

const cats = new Map<string, { at: number; gpus: CatalogGpu[] }>();
export async function catalog(cloud: Cloud, cuda?: string): Promise<CatalogGpu[]> {
  const k = `${cloud} ${cuda ?? ""}`;
  let c = cats.get(k);
  if (!c || Date.now() - c.at > 30_000) cats.set(k, (c = { at: Date.now(), gpus: await runpod.catalog(cloud, cuda) }));
  return c.gpus;
}

/** Seconds of GPU time and paused time up to `until`. */
export function meter(r: Rental, until: Date = new Date()) {
  const since = (d: Date | null) => (d ? Math.max(0, (until.getTime() - d.getTime()) / 1000) : 0);
  const run = r.run_secs + since(r.billing_from), idle = r.idle_secs + since(r.idle_from);
  return { run, idle, cost: costFor(r.rate, run) + costFor(r.idle_rate, idle) };
}

export type Refused = { ok: false; status: number; code: string; message: string };
export type Ask = { id: string; gpuId: string; cloud: Cloud; minutes: number; sshKey: string; template: string; volumeGb: number; web: boolean; quote: bigint };
const no = (status: number, code: string, message: string): Refused => ({ ok: false, status, code, message });

export async function start(account: Account, o: Ask): Promise<{ ok: true; rental: Rental } | Refused> {
  const prior = (await query<Rental>("select * from rentals where id=$1", [o.id]))[0];
  if (prior) return prior.account_id === account.id ? { ok: true, rental: prior } : no(409, "conflict", "That request id is taken.");
  const t = templateById(o.template);
  if (!t) return no(400, "template", "Choose a template.");
  if (!testedTemplates().includes(t.id)) return no(409, "template", "That template hasn't passed a test on a real machine yet.");
  if (!Number.isInteger(o.minutes) || o.minutes < RENT.minMinutes || o.minutes > RENT.maxMinutes()) return no(400, "minutes", `Choose ${RENT.minMinutes} to ${RENT.maxMinutes()} minutes.`);
  if (!Number.isInteger(o.volumeGb) || o.volumeGb < t.volume.min || o.volumeGb > t.volume.max) return no(400, "disk", `Choose ${t.volume.min} to ${t.volume.max} GB.`);
  let gpus: CatalogGpu[], balance: number;
  try {
    [gpus, balance] = await Promise.all([catalog(o.cloud, t.cuda), runpod.balance()]);
  } catch {
    return no(502, "provider", "The GPU provider isn't answering.");
  }
  const g = gpus.find((x) => x.id === o.gpuId);
  const rate = g && rateFor(g, o.cloud, t.diskGb + o.volumeGb);
  if (!g || rate === null || rate === undefined) return no(400, "gpu", "That GPU isn't offered on that cloud.");
  if (g.memory < t.minVram) return no(400, "gpu", `${t.name} needs at least ${t.minVram} GB of GPU memory.`);
  if (!g.availability || g.availability === "NONE") return no(409, "capacity", "None of those are free on that cloud right now.");
  if (rate > RENT.maxRate()) return no(400, "rate", `SOREYA caps rentals at ${(Number(RENT.maxRate()) / 1e6).toFixed(2)} USDC an hour.`);
  // What the user agreed to on screen is the most the server may use, whatever the catalogue says by now.
  if (rate > o.quote) return no(409, "price", `The price is now ${usd(rate)} USDC an hour. Nothing was started.`);
  const idleRate = withMarkup(PAUSED_HOUR * BigInt(o.volumeGb)), paused = RENT.maxPausedMinutes();
  const amount = costFor(rate, o.minutes * 60) + costFor(idleRate, paused * 60);

  try {
    await tx(async (c) => {
      await c.query("select pg_advisory_xact_lock(774412)"); // one admission at a time, so every cap is exact
      const n = (await c.query(`select count(*) as n, count(*) filter (where account_id=$1) as mine from rentals where status in ${OPEN}`, [account.id])).rows[0] as { n: bigint; mine: bigint };
      if (n.mine >= BigInt(RENT.perAccount())) throw new CreditError("conflict", `You can have ${RENT.perAccount()} machines at once. Delete one first.`);
      if (n.n >= BigInt(RENT.maxActive())) throw new CreditError("conflict", "All rental places are taken right now.");
      const free = (await c.query("select count(*) as n from rentals where account_id=$1 and status='failed' and provider_id is not null and reason=$2 and requested_at > now() - interval '24 hours'", [account.id, DELETED])).rows[0] as { n: bigint };
      if (free.n >= BigInt(RENT.maxFreeStarts)) throw new CreditError("conflict", "You deleted several machines before they started. Try again tomorrow.");
      if ((await committedToday(c, "gpu")) + amount > RENT.dailyLimit()) throw new CreditError("conflict", "SOREYA has reached today's rental limit. It resets at 00:00 UTC.");
      const cap = await capIn(c, account.id);
      if (cap.daily !== null && cap.used + amount > cap.daily) throw new CreditError("conflict", `Your own daily limit is ${usd(cap.daily)} USDC and ${usd(cap.used)} is already used or reserved today.`);
      // Every open session must be payable from the provider account, with a margin, before another one starts.
      const owed = (await c.query("select coalesce(sum(amount),0)::bigint as s from holds where purpose='gpu' and status='open'")).rows[0] as { s: bigint };
      if (micro(balance) < owed.s + amount + RENT.minBalance()) throw new CreditError("conflict", "The provider account can't cover another session right now.");
      const h = await holdIn(c, account.id, "gpu", o.id, amount, null);
      if (!h.created) throw new CreditError("conflict", "That request was already made.");
      await c.query("insert into rentals(id, account_id, gpu_id, gpu_name, cloud, rate, minutes, hold_id, template, disk_gb, volume_gb, web, idle_rate, paused_minutes, asked_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())", [o.id, account.id, g.id, g.name, o.cloud, rate, o.minutes, h.id, t.id, t.diskGb, o.volumeGb, o.web, idleRate, paused]);
    });
  } catch (e) {
    if (e instanceof CreditError) return no(e.code === "insufficient" ? 402 : 409, e.code, e.code === "insufficient" ? `This session reserves ${usd(amount)} USDC, more than your available credit.` : e.message);
    throw e;
  }

  let pod: Pod;
  try {
    pod = await runpod.create({ name: podName(o.id, o.minutes, paused), gpuId: g.id, cloud: o.cloud, image: t.image, diskGb: t.diskGb, volumeGb: o.volumeGb, mount: t.mount, cuda: t.cuda, ports: podPorts(t, o.web), env: podEnv(t, o.id, o.sshKey, o.web), entry: podEntry(t), maxSeconds: o.minutes * 60 + RENT.startTimeoutMin * 60 });
  } catch (e) {
    const kind = e instanceof RunpodError ? e.kind : "unknown";
    // It may exist. Leave the reservation in place and let the shut-off job look for it by name.
    if (kind === "unknown") return { ok: true, rental: (await query<Rental>("update rentals set reason='Waiting for the provider to confirm.' where id=$1 returning *", [o.id]))[0] };
    const why = kind === "capacity" ? "None of those are free right now." : kind === "rate" ? "The provider is busy. Try again in a minute." : "The provider refused the request.";
    await close(o.id, "failed", null, why);
    return no(kind === "capacity" || kind === "rate" ? 409 : 502, kind, why);
  }
  await query("update rentals set provider_id=$2, status='starting' where id=$1 and status='requested'", [o.id, pod.id]);
  // The provider must not charge more than we quoted. If it would, end it now and charge nothing.
  if (withMarkup(micro(pod.cost) + DISK_HOUR * BigInt(t.diskGb + o.volumeGb)) > rate) {
    await stop(o.id, "The provider's price rose above the quote, so it was cancelled.", false);
    return no(409, "price", "The price changed before the machine started. Nothing was charged.");
  }
  return { ok: true, rental: (await query<Rental>("select * from rentals where id=$1", [o.id]))[0] };
}
const usd = (v: bigint) => (Number(v) / 1e6).toFixed(2);

/** `soreya-<id>-<longest run, minutes>-<last moment it may exist, unix>`. The watchdog acts on this and nothing else. */
export const podName = (id: string, minutes: number, paused: number) => `${RENT.prefix}${id}-${minutes}-${Math.floor(Date.now() / 1000) + (minutes + paused + RENT.startTimeoutMin + 30) * 60}`;
const rentalIdOf = (name: string) => name.slice(RENT.prefix.length, RENT.prefix.length + 36);

// ── the user's own spending limit ──
async function capIn(c: Db, accountId: bigint): Promise<{ daily: bigint | null; used: bigint }> {
  const r = (await c.query("select (select daily from gpu_caps where account_id=$1) as daily, coalesce((select -sum(amount) from entries where account_id=$1 and kind='gpu' and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'),0)::bigint + coalesce((select sum(amount) from holds where account_id=$1 and purpose='gpu' and status='open'),0)::bigint as used", [accountId])).rows[0] as { daily: bigint | null; used: bigint };
  return r;
}
export const cap = (accountId: bigint) => tx((c) => capIn(c, accountId));
export async function setCap(accountId: bigint, daily: bigint | null) {
  if (daily === null) await query("delete from gpu_caps where account_id=$1", [accountId]);
  else await query("insert into gpu_caps(account_id, daily) values($1,$2) on conflict (account_id) do update set daily=excluded.daily", [accountId, daily]);
}

// ── ending ──
/** Ends the books: charges time used, returns the rest. Safe to repeat. `until` null charges nothing. */
async function close(id: string, status: "stopped" | "failed", until: Date | null, reason: string | null) {
  await tx(async (c) => {
    const ref = (await c.query("select account_id from rentals where id=$1", [id])).rows[0] as { account_id: bigint } | undefined;
    if (!ref) return;
    await c.query("select 1 from accounts where id=$1 for update", [ref.account_id]);
    const r = (await c.query("select * from rentals where id=$1 for update", [id])).rows[0] as Rental;
    if (r.status === "stopped" || r.status === "failed") return;
    const m = until ? meter(r, until) : { run: 0, idle: 0, cost: 0n };
    const h = await settleIn(c, r.hold_id, m.cost, "gpu", { gpu: r.gpu_name, cloud: r.cloud, template: r.template, seconds: Math.ceil(m.run), paused: Math.ceil(m.idle), rate: r.rate.toString() });
    await c.query("update rentals set status=$2, cost=$3, reason=coalesce($4, reason), closed_at=now(), ssh=null, metrics=null, run_secs=$5, idle_secs=$6, billing_from=null, idle_from=null where id=$1", [id, status, h.charged ?? 0n, reason, m.run, m.idle]);
  });
}

/** Asks for the machine and its disk to be deleted. Billing stops at the first ask, even if the provider is slow. */
export async function stop(id: string, reason: string | null, bill = true): Promise<void> {
  const r = (await query<Rental & { used: boolean }>(`update rentals set status='stopping', stop_at=coalesce(stop_at, now()), reason=coalesce($2, reason) where id=$1 and status in ${OPEN} returning *`, [id, reason]))[0];
  if (!r) return;
  if (!r.provider_id) return; // still unknown to us; the shut-off job finds it by name and finishes
  const used = !!r.billing_from || r.run_secs > 0;
  try {
    if (await runpod.terminate(r.provider_id)) await close(id, used ? "stopped" : "failed", bill && used ? r.stop_at : null, reason);
  } catch {
    // stays 'stopping'; the shut-off job keeps trying
  }
}

// ── pausing ──
/** Stops the GPU and keeps the disk. GPU billing ends now; the cheaper disk rate starts. */
export async function pause(id: string, reason: string | null = null): Promise<boolean> {
  const r = (await query<Rental>("update rentals set status='pausing', run_secs = run_secs + greatest(0, extract(epoch from now() - billing_from)), billing_from=null, idle_from=now(), ssh=null, metrics=null, reason=$2 where id=$1 and status='running' and billing_from is not null returning *", [id, reason]))[0];
  if (!r) return false;
  await settlePause(r);
  return true;
}
async function settlePause(r: Rental) {
  try {
    const p = await runpod.action(r.provider_id!, "stop");
    if (p?.status === "EXITED") await query("update rentals set status='paused' where id=$1 and status='pausing'", [r.id]);
  } catch {
    // stays 'pausing'; the shut-off job looks again
  }
}
export async function resume(account: Account, id: string): Promise<{ ok: true } | Refused> {
  const r = (await query<Rental>("select * from rentals where id=$1 and account_id=$2", [id, account.id]))[0];
  if (!r) return no(404, "not_found", "No such machine.");
  if (r.status !== "paused" || !r.provider_id) return no(409, "state", "That machine isn't paused.");
  if (r.run_secs > r.minutes * 60 - 300) return no(409, "time", "Less than five minutes of its session are left.");
  const won = await query("update rentals set status='starting', asked_at=now(), reason=null where id=$1 and status='paused' returning id", [id]);
  if (!won.length) return no(409, "state", "That machine isn't paused.");
  try {
    const p = await runpod.action(r.provider_id, "start");
    if (p && withMarkup(micro(p.cost) + DISK_HOUR * BigInt(r.disk_gb + r.volume_gb)) > r.rate) {
      await backToPause(id, "Its price rose above the quote, so it was paused again.");
      return no(409, "price", "The price rose above the quote, so it stays paused.");
    }
    return { ok: true };
  } catch (e) {
    if (e instanceof RunpodError && e.kind !== "unknown") {
      await query("update rentals set status='paused', reason='Its GPU is taken right now. Try again, or delete it.' where id=$1 and status='starting'", [id]);
      return no(409, "capacity", "Its GPU is taken right now. Try again, or delete it.");
    }
    return { ok: true }; // unknown; the shut-off job looks again
  }
}
async function backToPause(id: string, reason: string) {
  const r = (await query<Rental>("update rentals set status='pausing', reason=$2, run_secs = run_secs + coalesce(greatest(0, extract(epoch from now() - billing_from)),0), billing_from=null, idle_from=coalesce(idle_from, now()), ssh=null, metrics=null where id=$1 and status in ('starting','running') returning *", [id, reason]))[0];
  if (r) await settlePause(r);
}

// ── watching ──
/** Refreshes one rental from the provider and applies every limit. Safe to run from several places at once. */
/**
 * Runpod puts a key into every machine that can act on that machine. A renter who reads it could rename the machine (the
 * watchdog reads its limits from the name) or change it at the provider so it costs more than the quote, for example
 * with more or different GPUs. Either is treated as tampering: the machine is ended, and what ran until then is billed.
 */
function tampered(r: Rental, p: Pod): string | null {
  if (!p.name.startsWith(RENT.prefix + r.id)) return "The machine was renamed outside SOREYA, so it was ended.";
  const live = p.status === "RUNNING" || p.status === "STARTING" || p.status === "PROVISIONING";
  if (live && p.cost > 0 && withMarkup(micro(p.cost) + DISK_HOUR * BigInt(r.disk_gb + r.volume_gb)) > r.rate) return "The machine was changed outside SOREYA and now costs more than its quote, so it was ended.";
  return null;
}
const changed = { n: 0 };

async function sync(r: Rental): Promise<void> {
  const age = (Date.now() - (r.asked_at ?? r.requested_at).getTime()) / 60_000;
  if (!r.provider_id) {
    const found = (await runpod.list()).find((p) => p.name.startsWith(RENT.prefix + r.id) && p.status !== "TERMINATED");
    if (found) {
      await query("update rentals set provider_id=$2, status=case when status='requested' then 'starting' else status end, reason=null where id=$1", [r.id, found.id]);
      return sync({ ...r, provider_id: found.id, status: r.status === "stopping" ? "stopping" : "starting" });
    }
    if (age > 5) await close(r.id, "failed", null, "The provider never started this machine. Nothing was charged.");
    return;
  }
  if (r.status === "stopping") return stop(r.id, null);
  const used = !!r.billing_from || r.run_secs > 0;
  let p: Pod;
  try {
    p = await runpod.get(r.provider_id);
  } catch (e) {
    if (e instanceof RunpodError && e.kind === "missing") return close(r.id, used ? "stopped" : "failed", used ? (r.billing_from ? r.last_seen : new Date()) : null, "The machine ended at the provider.");
    throw e; // can't tell; the caller counts it and tries again
  }
  if (p.status === "TERMINATED" || p.status === "ERROR") {
    await query("update rentals set stop_at=coalesce(stop_at, case when billing_from is null then null else last_seen end, now()) where id=$1", [r.id]);
    return stop(r.id, p.status === "ERROR" ? "The machine failed at the provider." : "The machine ended at the provider.", used);
  }
  const over = r.idle_from && r.idle_secs + (Date.now() - r.idle_from.getTime()) / 1000 >= r.paused_minutes * 60;
  if (over) return stop(r.id, "Paused too long, so it was deleted.");
  const why = tampered(r, p);
  if (why) {
    changed.n++;
    return stop(r.id, why, used);
  }

  if (r.status === "pausing" || r.status === "paused") {
    if (p.status === "EXITED") await query("update rentals set status='paused' where id=$1 and status='pausing'", [r.id]);
    else await settlePause(r); // a paused machine must never be running
    return;
  }
  if (p.status === "EXITED") {
    if (r.status === "running") {
      // It stopped by itself. Keep the disk for the paused time so the work isn't lost.
      await query("update rentals set status='paused', run_secs = run_secs + coalesce(greatest(0, extract(epoch from last_seen - billing_from)),0), billing_from=null, idle_from=now(), ssh=null, metrics=null, reason='It stopped at the provider. Its disk is kept for now.' where id=$1 and status='running'", [r.id]);
      return;
    }
    if (r.idle_from) {
      if (age > 3) await query("update rentals set status='paused', reason='Its GPU is taken right now. Try again, or delete it.' where id=$1 and status='starting'", [r.id]);
      return;
    }
    return stop(r.id, "The machine didn't stay up. Nothing was charged.", false);
  }
  // A first real machine reported RUNNING for two minutes while its image downloaded. Another ran for eleven
  // minutes with live readings and never got an SSH address. Until the renter can get in, it is still starting.
  // Nor is it handed over, or billed, until both jobs have reported while it exists, and its SSH answers: the address comes
  // about a minute earlier, and also for a machine whose boot refused to open it.
  const answers = !!p.ssh?.direct && (r.status === "running" || ((await watched()) && (await sshAnswers(p.ssh.direct))));
  if (p.status === "RUNNING" && (answers || r.status === "running")) {
    const ssh = p.ssh?.direct ?? null;
    await query("update rentals set status='running', idle_secs = idle_secs + coalesce(greatest(0, extract(epoch from now() - idle_from)),0), idle_from=null, billing_from=coalesce(billing_from, now()), last_seen=now(), ssh=$2, metrics=$3, reason=null where id=$1 and status in ('requested','starting','running')", [r.id, ssh ? JSON.stringify(ssh) : null, p.runtime ? JSON.stringify(metricsOf(p)) : null]);
    const cur = (await query<{ over: boolean }>("select run_secs + extract(epoch from now() - billing_from) >= minutes * 60 as over from rentals where id=$1", [r.id]))[0];
    if (cur?.over) return stop(r.id, "Time limit reached.");
    return;
  }
  if (age > RENT.startTimeoutMin) return r.idle_from ? backToPause(r.id, "It took too long to start, so it was paused again.") : stop(r.id, "The machine took too long to start. Nothing was charged.", false);
}
/** An SSH server greets first, so its first bytes prove the renter can get in. The mock's addresses lead nowhere, unless local. */
const sshAnswers = ({ host, port }: { host: string; port: number }) =>
  process.env.RENTALS_TEST_MODE === "local-mock" && host !== "127.0.0.1"
    ? Promise.resolve(true)
    : new Promise<boolean>((done) => {
        const s = connect({ host, port });
        const end = (ok: boolean) => { s.destroy(); done(ok); };
        s.setTimeout(5_000, () => end(false));
        s.once("data", (d) => end(d.toString("latin1").startsWith("SSH-"))).once("error", () => end(false)).once("close", () => done(false));
      });
const pct = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 100 ? Math.round(v) : null);
const metricsOf = (p: Pod) => ({ gpu: pct(p.runtime?.gpus?.[0]?.util), vram: pct(p.runtime?.gpus?.[0]?.memoryUtil), cpu: pct(p.runtime?.cpu?.util), ram: pct(p.runtime?.memory?.util), uptime: typeof p.runtime?.uptime === "number" ? p.runtime.uptime : null });

export async function syncAccount(accountId: bigint) {
  for (const r of await query<Rental>(`select * from rentals where account_id=$1 and status in ${OPEN}`, [accountId])) await sync(r).catch(() => {});
}

/**
 * With no machine at the provider, the jobs' reports would only keep the database awake: Neon's free plan has 100 compute hours a
 * month and a call a minute uses about 180. The jobs still check the provider every minute; the database is used in the first minute
 * of each hour, or in two minutes of each half hour once rentals are approved, and every minute as soon as there is a machine.
 */
export const quiet = (machines: number) => machines === 0 && (process.env.RENTALS_APPROVED === "yes" ? new Date().getUTCMinutes() % 30 > 1 : new Date().getUTCMinutes() !== 0);
const watched = async () => (await query("select 1 from heartbeats where name in ('reaper','watchdog') and at > now() - make_interval(secs => $1)", [RENT.heartbeatSec])).length === 2;
/** The other job's age, given only when it should be fresh: a rental older than five minutes, or the second report of a half hour. */
export const peers = async () => ((process.env.RENTALS_APPROVED === "yes" && new Date().getUTCMinutes() % 30 === 1) || (await query(`select 1 from rentals where status in ${OPEN} and requested_at < now() - interval '5 minutes' limit 1`)).length ? { heartbeats: await heartbeatAges() } : {});
/** Machines at the provider under any name, since a renter can rename one, without the database. An unreadable list counts as one, so the full job runs. */
export const machines = () => runpod.list().then((l) => l.filter((p) => p.status !== "TERMINATED").length, () => 1);

/** Ids whose machine is meant to exist: open rentals, and the operator's trial, which its own guard ends. */
const claimed = async () => new Set((await query<{ id: string }>(`select id from rentals where status in ${OPEN} union all select id from trials where status in ('starting','live','deleting')`)).map((r) => r.id));

/** The shut-off job: every open rental, every stray machine, every expired reservation. */
export async function reap(beat = true) {
  const rows = await query<Rental>(`select * from rentals where status in ${OPEN}`);
  let errors = 0;
  changed.n = 0;
  for (const r of rows)
    try {
      await sync(r);
    } catch {
      errors++;
    }
  // Anything of ours at the provider that no open row claims is ended.
  let strays = 0, listed = false;
  if (process.env.RUNPOD_API_KEY) {
    try {
      const pods = await runpod.list();
      listed = true;
      const open = await claimed();
      for (const p of pods)
        if (p.name.startsWith(RENT.prefix) && p.status !== "TERMINATED" && !open.has(rentalIdOf(p.name))) {
          await runpod.terminate(p.id);
          strays++;
        }
    } catch {
      errors++;
    }
  }
  const expired = await releaseExpired();
  // Only a run that could actually see the provider counts as alive.
  const alive = listed && errors === 0;
  if (alive && beat) await heartbeat("reaper");
  return { active: rows.length, strays, expired, changed: changed.n, errors, alive, chain: activeChain.id };
}
/**
 * What the shut-off job would do, without doing any of it: no provider call but a read-only list, no ledger change, no
 * heartbeat that opens rentals. Used while the VPS jobs run in monitoring-only mode. Records "reaper-monitor" only.
 */
export async function reapPreview() {
  const rows = await query<Rental>(`select * from rentals where status in ${OPEN}`);
  const overdue = rows.filter((r) => r.stop_at && new Date(r.stop_at).getTime() < Date.now()).length;
  let strays = 0, pods = 0, listed = false, errors = 0, wouldEndChanged = 0;
  if (process.env.RUNPOD_API_KEY) {
    try {
      const list = await runpod.list();
      listed = true;
      pods = list.length;
      const open = await claimed();
      strays = list.filter((p) => p.name.startsWith(RENT.prefix) && p.status !== "TERMINATED" && !open.has(rentalIdOf(p.name))).length;
      const byId = new Map(list.map((p) => [p.id, p]));
      wouldEndChanged = rows.filter((r) => r.provider_id && byId.has(r.provider_id) && tampered(r, byId.get(r.provider_id)!)).length;
    } catch {
      errors++;
    }
  }
  const [h] = await query<{ n: number }>("select count(*)::int as n from holds where status='open' and purpose='inference' and expires_at < now()");
  if (listed && errors === 0) await heartbeat("reaper-monitor");
  return { mode: "check", wouldSync: rows.length, overdue, wouldEndStrays: strays, wouldEndChanged, wouldReleaseHolds: h.n, pods, errors, listed, chain: activeChain.id, heartbeats: await heartbeatAges() };
}

/** Seconds since each job last reported, so the VPS jobs can notice when the other one has gone quiet. */
export async function heartbeatAges(): Promise<Record<string, number>> {
  const r = await query<{ name: string; age: number }>("select name, extract(epoch from now() - at)::int as age from heartbeats where name in ('reaper','watchdog','reaper-monitor','watchdog-monitor')");
  return Object.fromEntries(r.map((x) => [x.name, x.age]));
}

/** "reaper" and "watchdog" open rentals; the "-monitor" ones only show that the monitoring-only jobs are running. */
export const heartbeat = (name: "reaper" | "watchdog" | "reaper-monitor" | "watchdog-monitor") => query("insert into heartbeats(name, at) values($1, now()) on conflict (name) do update set at=now()", [name]);

/** Extra help from ordinary traffic, at most once a minute. It never counts as the shut-off job reporting in. */
export async function reapFromTraffic() {
  if (!process.env.RUNPOD_API_KEY) return;
  const due = await query(`insert into heartbeats(name, at) select 'traffic', now() where exists (select 1 from rentals where status in ${OPEN}) on conflict (name) do update set at=now() where heartbeats.at < now() - interval '50 seconds' returning name`);
  if (due.length) await reap(false);
}

export const listFor = (accountId: bigint) => query<Rental>("select * from rentals where account_id=$1 order by (closed_at is null) desc, requested_at desc limit 20", [accountId]);

/** What the owner may see about one machine. Log-ins appear only while it runs. */
export function view(r: Rental) {
  const t = templateById(r.template) ?? TEMPLATES[0];
  const m = r.status === "stopped" || r.status === "failed" ? null : meter(r);
  const running = r.status === "running" && !!r.provider_id && PROVIDER_ID.test(r.provider_id);
  return {
    id: r.id, gpu: r.gpu_name, cloud: r.cloud, rate: r.rate.toString(), idleRate: r.idle_rate.toString(), minutes: r.minutes, pausedMinutes: r.paused_minutes, status: r.status,
    template: r.template, volumeGb: r.volume_gb, reason: r.reason, cost: r.cost?.toString() ?? null,
    run: Math.floor(m ? m.run : r.run_secs), idle: Math.floor(m ? m.idle : r.idle_secs), spent: m ? m.cost.toString() : null, at: new Date(),
    ssh: r.status === "running" ? r.ssh : null,
    web: running && r.web ? t.web.map((a) => ({ label: a.label, url: `https://${r.provider_id}-${a.port}.proxy.runpod.net`, user: a.user, key: accessKey(r.id, a.id) })) : [],
    tunnels: running ? t.web.filter((a) => !r.web && a.id === "comfyui").map((a) => ({ label: a.label, port: a.port, user: a.user, key: accessKey(r.id, a.id) })) : [],
    metrics: r.status === "running" ? r.metrics : null,
    requestedAt: r.requested_at, closedAt: r.closed_at,
  };
}
