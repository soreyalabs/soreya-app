import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { DISK_HOUR, PAUSED_HOUR, templateById, TEMPLATES, type Template } from "@/lib/templates";
import { query, tx } from "../db";
import { accessKey, meter, podEntry, podEnv, podName, podPorts, RENT, withMarkup, type Rental } from "./rentals";
import { runpod, RunpodError, type CatalogGpu, type Cloud, type Pod } from "./runpod";

/**
 * One real machine, for the operator, to prove a template works. It is not a rental and opens nothing to the public.
 *
 * Nothing can start without RUNPOD_TRIAL, which names the exact GPU, the highest hourly price and the time limit, expires,
 * and starts one machine. A definite refusal by the provider leaves it usable; a start that isn't answered uses it up,
 * because a machine may exist. All trials together may never commit more than $3. A guard that runs on the server is confirmed alive
 * before a machine is requested. It deletes the machine at the deadline, or when the operator's test goes silent, and if it
 * can't hand over to its successor it deletes the machine rather than leave it unwatched.
 */

const CEIL = { hourly: 0.8, minutes: 45, total: 3_000_000n, minBalance: 1 };
/** GB that survives a pause: the smallest a renter could choose. */
const disk = (t: Template) => t.volume.min;
const local = () => /^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.RUNPOD_API_BASE ?? "");
const T = () => (local() ? { shift: 5_000, tick: 400, silent: 4, unknown: 3, hello: 4_000 } : { shift: 190_000, tick: 8_000, silent: 180, unknown: 90, hello: 12_000 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const micro = (usd: number) => BigInt(Math.ceil(usd * 1e6 - 1e-6));
const usd = (v: bigint) => (Number(v) / 1e6).toFixed(4);

type Approval = { gpu: string; cloud: Cloud; template: Template; hourly: number; minutes: number; expires: number; hash: string };
export class Refusal extends Error {}
const priceOf = (g: CatalogGpu, cloud: Cloud) => (cloud === "SECURE" ? g.secure && g.price.secure : g.community && g.price.community) || 0;

/** The most one trial can cost: both disks and the GPU for the whole limit plus five minutes of grace. */
const worstOf = (t: Template, hourly: number, minutes: number) => ((micro(hourly) + DISK_HOUR * BigInt(t.diskGb + disk(t))) * BigInt(minutes + 5) + 59n) / 60n + PAUSED_HOUR * BigInt(disk(t));

export function approval(): Approval {
  const raw = process.env.RUNPOD_TRIAL?.trim();
  if (!raw) throw new Refusal("No trial has been approved.");
  let a: Record<string, unknown>;
  try {
    a = JSON.parse(raw);
  } catch {
    throw new Refusal("The approval can't be read.");
  }
  const t = templateById(a.template);
  const hourly = Number(a.maxHourly), minutes = Number(a.minutes), expires = Date.parse(String(a.expires));
  if (!t || typeof a.gpu !== "string" || (a.cloud !== "COMMUNITY" && a.cloud !== "SECURE")) throw new Refusal("The approval must name a template, a GPU and a cloud.");
  if (!(hourly > 0 && hourly <= CEIL.hourly)) throw new Refusal(`The approved price must be at most $${CEIL.hourly} an hour.`);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > CEIL.minutes) throw new Refusal(`The time limit must be 5 to ${CEIL.minutes} minutes.`);
  if (!(expires > Date.now()) || expires > Date.now() + 24 * 3_600_000) throw new Refusal("The approval has expired, or lasts longer than a day.");
  return { gpu: a.gpu, cloud: a.cloud, template: t, hourly, minutes, expires, hash: createHash("sha256").update(raw).digest("hex") };
}

/** Read-only: what a trial of each template would cost right now. */
export async function plan() {
  const out = [];
  for (const t of TEMPLATES) {
    const gpus = (await Promise.all((["SECURE", "COMMUNITY"] as const).map(async (cloud) => (await runpod.catalog(cloud, t.cuda)).map((g) => ({ ...g, cloud, hourly: priceOf(g, cloud) }))))).flat().filter((g) => g.hourly > 0 && g.hourly <= CEIL.hourly && g.memory >= t.minVram && g.availability && g.availability !== "NONE").sort((a, b) => a.hourly - b.hourly);
    out.push({ template: t.id, imageGb: t.imageGb, options: gpus.slice(0, 6).map((g) => ({ gpu: g.id, cloud: g.cloud, name: g.name, memory: g.memory, hourly: g.hourly, stock: g.availability, most: { 30: usd(worstOf(t, g.hourly, 30)), 40: usd(worstOf(t, g.hourly, 40)) } })) });
  }
  const [balance, pods, spent] = await Promise.all([runpod.balance(), runpod.list(), query<{ s: bigint }>("select coalesce(sum(worst),0)::bigint as s from trials")]);
  let approved: object | string;
  try {
    const a = approval();
    approved = { gpu: a.gpu, cloud: a.cloud, template: a.template.id, maxHourly: a.hourly, minutes: a.minutes, expires: new Date(a.expires), most: usd(worstOf(a.template, a.hourly, a.minutes)) };
  } catch (e) {
    approved = (e as Error).message;
  }
  return { at: new Date(), balance, machines: pods.length, committedSoFar: usd(spent[0].s), cap: usd(CEIL.total), approved, plans: out };
}

type Row = { id: string; pod_id: string | null; status: "starting" | "live" | "deleting" | "deleted" | "failed"; gpu: string; template: string; hourly: bigint; worst: bigint; minutes: number; deadline: Date; beat_at: Date; guard_at: Date | null; created_at: Date; ended_at: Date | null; note: string | null };
const rowOf = async (id: string) => (await query<Row>("select * from trials where id=$1", [id]))[0];
const OPEN = "('starting','live','deleting')";

/** Deletes the machine and proves it is gone. Safe to repeat, and works without the database. */
async function remove(id: string, podId: string | null): Promise<boolean> {
  const mine = (p: Pod) => p.status !== "TERMINATED" && (p.id === podId || p.name.startsWith(RENT.prefix + id));
  for (let n = 0; n < 6; n++) {
    try {
      if (podId) await runpod.terminate(podId);
      const left = (await runpod.list()).filter(mine);
      if (left.length === 0) return true;
      for (const p of left) await runpod.terminate(p.id);
      if ((await runpod.list()).filter(mine).length === 0) return true;
    } catch {}
    await sleep(Math.min(1500 * 2 ** n, 12_000) / (local() ? 20 : 1));
  }
  return false;
}
export async function end(id: string, note: string): Promise<boolean> {
  const r = (await query<Row>(`update trials set status='deleting', note=coalesce(note, $2) where id=$1 and status in ${OPEN} returning *`, [id, note]))[0] ?? (await rowOf(id));
  if (!r) return false;
  if (r.status === "deleted" || r.status === "failed") return true;
  const gone = await remove(r.id, r.pod_id);
  if (gone) await query("update trials set status='deleted', ended_at=now() where id=$1 and status='deleting'", [id]);
  return gone;
}

/** One shift of the guard. Returns false when its successor must take over. */
export async function guard(id: string): Promise<boolean> {
  const t = T(), t0 = Date.now();
  let known: { pod: string | null; deadline: number } | null = null, blind = 0;
  while (Date.now() - t0 < t.shift) {
    try {
      const r = (await query<Row>("update trials set guard_at=now() where id=$1 returning *", [id]))[0];
      if (!r) return true;
      known = { pod: r.pod_id, deadline: r.deadline.getTime() };
      blind = 0;
      if (r.status === "deleted" || r.status === "failed") return true;
      const now = Date.now();
      const why = r.status === "deleting" ? "Deleting." : now > r.deadline.getTime() ? "Time limit reached." : now - r.beat_at.getTime() > t.silent * 1000 ? "The test went silent." : !r.pod_id && now - r.created_at.getTime() > t.unknown * 1000 ? "The provider never confirmed the machine." : null;
      if (why && (await end(id, why))) return true;
    } catch {
      // The ledger is unreachable. After a minute, or past the deadline, delete without it.
      blind ||= Date.now();
      if (Date.now() - blind > (local() ? 2_000 : 60_000) || (known && Date.now() > known.deadline)) await remove(id, known?.pod ?? null);
    }
    await sleep(t.tick);
  }
  return false;
}

/** Starts a guard shift in its own function call and returns once it has reported, or false. */
async function callGuard(id: string, self: string): Promise<boolean> {
  const before = (await rowOf(id))?.guard_at?.getTime() ?? 0;
  void fetch(`${self}/api/ops/trial`, { method: "POST", headers: { authorization: `Bearer ${process.env.OPS_SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ action: "guard", id }), signal: AbortSignal.timeout(T().hello) }).catch(() => {});
  for (const t0 = Date.now(); Date.now() - t0 < T().hello; await sleep(250)) if (((await rowOf(id))?.guard_at?.getTime() ?? 0) > before) return true;
  return false;
}
/** A shift ended with the machine still there: hand over, and if nobody answers, delete it. */
export async function handOver(id: string, self: string) {
  for (let n = 0; n < 3; n++) if (await callGuard(id, self).catch(() => false)) return;
  await end(id, "No guard could take over.").catch(async () => remove(id, (await rowOf(id).catch(() => undefined))?.pod_id ?? null));
}

export async function start(sshKey: string, self: string) {
  const a = approval();
  if (!/^ssh-ed25519 [A-Za-z0-9+/]{40,200}={0,3}$/.test(sshKey)) throw new Refusal("Send a bare ed25519 public key.");
  const [balance, pods, gpus] = await Promise.all([runpod.balance(), runpod.list(), runpod.catalog(a.cloud, a.template.cuda)]);
  if (pods.some((p) => p.status !== "TERMINATED")) throw new Refusal("The account already has a machine.");
  if (balance < CEIL.minBalance) throw new Refusal(`The Runpod balance is $${balance.toFixed(2)}.`);
  const g = gpus.find((x) => x.id === a.gpu);
  if (!g || !priceOf(g, a.cloud)) throw new Refusal("That GPU isn't offered on that cloud.");
  if (priceOf(g, a.cloud) > a.hourly + 1e-9) throw new Refusal(`It now costs $${priceOf(g, a.cloud)} an hour, more than approved.`);
  if (!g.availability || g.availability === "NONE") throw new Refusal("That GPU has no stock right now.");
  if (g.memory < a.template.minVram) throw new Refusal("That GPU is too small for the template.");
  const worst = worstOf(a.template, a.hourly, a.minutes), id = randomUUID();
  await tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(774415)");
    if ((await c.query("select 1 from trials where approval=$1", [a.hash])).rowCount) throw new Refusal("That approval has been used.");
    if ((await c.query(`select 1 from trials where status in ${OPEN}`)).rowCount) throw new Refusal("A trial is already running.");
    const s = (await c.query("select coalesce(sum(worst),0)::bigint as s from trials")).rows[0] as { s: bigint };
    if (s.s + worst > CEIL.total) throw new Refusal("All trials together would pass $3.");
    await c.query("insert into trials(id, approval, gpu, template, hourly, worst, minutes, deadline) values($1,$2,$3,$4,$5,$6,$7, now() + make_interval(mins => $7))", [id, a.hash, a.gpu, a.template.id, micro(a.hourly), worst, a.minutes]);
  });
  // No guard, no machine.
  if (!(await callGuard(id, self))) {
    await query("update trials set status='failed', note='The guard did not report, so nothing was started.', ended_at=now() where id=$1", [id]);
    throw new Refusal("The deletion guard didn't report, so nothing was started.");
  }
  try {
    const p = await runpod.create({ name: podName(id, a.minutes, 0), gpuId: g.id, cloud: a.cloud, image: a.template.image, diskGb: a.template.diskGb, volumeGb: disk(a.template), mount: a.template.mount, cuda: a.template.cuda, ports: podPorts(a.template, true), env: podEnv(a.template, id, sshKey, true), entry: podEntry(a.template), maxSeconds: a.minutes * 60 });
    await query("update trials set pod_id=$2, status=case when status='starting' then 'live' else status end where id=$1", [id, p.id]);
    if ((await rowOf(id)).status !== "live") {
      await remove(id, p.id);
      throw new Refusal("The guard ended it while it was starting.");
    }
    if (p.cost > a.hourly + 1e-6) {
      await end(id, `It costs $${p.cost} an hour, more than approved.`);
      throw new Refusal("The machine's price was above the approval, so it was deleted.");
    }
    return { id, cost: p.cost, worst: usd(worst), deadline: (await rowOf(id)).deadline };
  } catch (e) {
    if (e instanceof Refusal) throw e;
    if (e instanceof RunpodError && e.kind !== "unknown") {
      await query("update trials set status='failed', note=$2, ended_at=now(), worst=0, approval='refused:' || id where id=$1 and pod_id is null and status='starting'", [id, `Refused: ${e.kind} ${e.status}`]);
      throw new Refusal(`The provider refused it (${e.kind}, ${e.status}). Nothing was started.`);
    }
    // It may still appear. The row stays open with no machine id, so the guard keeps watch and then deletes it by name.
    await query("update trials set note='The provider did not answer the start.' where id=$1 and status='starting'", [id]);
    throw new Refusal(`The provider didn't answer. The guard deletes anything it made. Trial ${id}.`);
  }
}

/** Rehearses the guard with a machine id that can't exist: nothing is requested, created or billed. */
export async function drill(self: string) {
  const id = randomUUID();
  await query("insert into trials(id, approval, gpu, template, hourly, worst, minutes, deadline, status, pod_id, note) values($1,$2,'drill','pytorch',1,0,8, now() + interval '8 minutes','live',$3,null)", [id, `drill:${id}`, `zz${id.replaceAll("-", "").slice(0, 18)}`]);
  const guarded = await callGuard(id, self);
  if (!guarded) await query("update trials set status='failed', note='The guard did not report.', ended_at=now() where id=$1", [id]);
  return { id, guarded };
}

/** Called by the test every few seconds. It doubles as a sign of life, and checks that the guard is alive in turn. */
export async function look(id: string, self: string) {
  const r = (await query<Row>("update trials set beat_at=now() where id=$1 returning *", [id]))[0];
  if (!r) throw new Refusal("No such trial.");
  const open = r.status === "starting" || r.status === "live" || r.status === "deleting";
  if (open && (!r.guard_at || Date.now() - r.guard_at.getTime() > (local() ? 2_500 : 45_000)) && !(await callGuard(id, self))) await end(id, "The guard stopped answering.");
  let pod: Pod | null = null;
  if (r.pod_id && open) pod = await runpod.get(r.pod_id).catch(() => null);
  const t = templateById(r.template)!;
  return {
    id, status: r.status, note: r.note, deadline: r.deadline, worst: usd(r.worst), guardAge: r.guard_at ? Date.now() - r.guard_at.getTime() : null,
    pod: pod && { status: pod.status, cost: pod.cost, startedAt: pod.startedAt, ssh: pod.ssh?.direct ?? null, proxy: !!pod.ssh?.proxy, runtime: pod.runtime ?? null },
    web: pod?.status === "RUNNING" ? t.web.map((a) => ({ id: a.id, url: `https://${r.pod_id}-${a.port}.proxy.runpod.net`, key: accessKey(id, a.id) })) : [],
  };
}

export async function act(id: string, action: "stop" | "start") {
  const r = await rowOf(id);
  if (!r?.pod_id || r.status !== "live") throw new Refusal("The machine isn't live.");
  const p = await runpod.action(r.pod_id, action);
  if (action === "start" && p && p.cost > Number(r.hourly) / 1e6 + 1e-6) {
    await end(id, "The price rose above the approval on resume.");
    throw new Refusal("The price rose above the approval, so it was deleted.");
  }
  return { status: p?.status };
}
/** What the machine really cost, from the provider's own billing, once it appears there, beside what a renter's meter would read from `ready` on. Touches no ledger. */
export async function bill(id: string, ready?: string) {
  const r = await rowOf(id), from = new Date(ready ?? NaN);
  const t = r && templateById(r.template), rate = t ? withMarkup(r.hourly + DISK_HOUR * BigInt(t.diskGb + disk(t))) : 0n;
  const m = r?.ended_at && from >= r.created_at ? meter({ billing_from: from, idle_from: null, run_secs: 0, idle_secs: 0, rate, idle_rate: 0n } as Rental, r.ended_at) : null;
  return { meter: m && { seconds: Math.ceil(m.run), rate: usd(rate), charge: usd(m.cost) }, pod: r?.pod_id ? await runpod.billed(r.pod_id).catch(() => null) : null, balance: await runpod.balance(), machines: (await runpod.list()).filter((p) => p.status !== "TERMINATED").length };
}
