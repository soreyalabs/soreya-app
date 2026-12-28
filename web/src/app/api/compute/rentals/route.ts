import { after } from "next/server";
import { payBlocked } from "@/lib/region";
import { templateById } from "@/lib/templates";
import { bad, body, guard, session } from "@/server/auth";
import { cap, DELETED, listFor, pause, reapFromTraffic, RENT, rentalBlocks, resume, setCap, start, stop, syncAccount, testedTemplates, view } from "@/server/compute/rentals";
import { rentalMarkupBps } from "@/server/credits/config";
import { dbConfigured, query } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KEY = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com) [A-Za-z0-9+/]{40,4000}={0,3}( [^\r\n"'\\`$]{0,100})?$/;

export async function GET(req: Request) {
  const blocks = await rentalBlocks(payBlocked(req.headers));
  const limits = { minMinutes: RENT.minMinutes, maxMinutes: RENT.maxMinutes(), maxRate: RENT.maxRate().toString(), pausedMinutes: RENT.maxPausedMinutes(), perAccount: RENT.perAccount(), tested: testedTemplates(), markupBps: Number(rentalMarkupBps()) };
  let rentals: object[] | null = null, mine: { daily: string | null; used: string } | null = null;
  if (dbConfigured()) {
    after(() => reapFromTraffic().catch(() => {}));
    try {
      const a = await session();
      if (a) {
        await syncAccount(a.id);
        const [list, c] = await Promise.all([listFor(a.id), cap(a.id)]);
        rentals = list.map(view);
        mine = { daily: c.daily?.toString() ?? null, used: c.used.toString() };
      }
    } catch {}
  }
  return Response.json({ open: blocks.length === 0, blocks, limits, rentals, cap: mine }, { headers: { "cache-control": "no-store" } });
}

type In = { action?: unknown; id?: unknown; gpuId?: unknown; cloud?: unknown; minutes?: unknown; sshKey?: unknown; template?: unknown; volumeGb?: unknown; web?: unknown; daily?: unknown; quote?: unknown };
export async function POST(req: Request) {
  const g = guard(req);
  if (g) return g;
  if (!dbConfigured()) return bad(503, "closed", "The credit ledger isn't connected.");
  const a = await session().catch(() => null);
  if (!a) return bad(401, "signin", "Sign in first.");
  const b = await body<In>(req);
  try {
    if (b?.action === "cap") {
      if (b.daily !== null && (typeof b.daily !== "string" || !/^[1-9]\d{0,14}$/.test(b.daily))) return bad(400, "amount", "Enter an amount.");
      await setCap(a.id, b.daily === null ? null : BigInt(b.daily as string));
      return Response.json({ ok: true });
    }
    if (typeof b?.id !== "string" || !UUID.test(b.id)) return bad(400, "id", "Send a request id.");
    const id = b.id;
    // Ending, pausing and reading work even when new rentals are closed. All of them are owner-only.
    if (b.action === "stop" || b.action === "pause") {
      const own = await query("select 1 from rentals where id=$1 and account_id=$2", [id, a.id]);
      if (!own.length) return bad(404, "not_found", "No such machine.");
      if (b.action === "stop") await stop(id, DELETED);
      else if (!(await pause(id))) return bad(409, "state", "Only a running machine can be paused.");
      return Response.json({ rentals: (await listFor(a.id)).map(view) });
    }
    if (b.action !== "start" && b.action !== "resume") return bad(400, "action", "Unknown action.");
    // A machine already paid for can still be resumed from anywhere.
    const blocks = await rentalBlocks(b.action === "start" && payBlocked(req.headers));
    if (blocks.length) return bad(503, "closed", blocks[0]);
    if (b.action === "resume") {
      const r = await resume(a, id);
      return r.ok ? Response.json({ rentals: (await listFor(a.id)).map(view) }) : bad(r.status, r.code, r.message);
    }
    if (typeof b.gpuId !== "string" || b.gpuId.length > 100 || (b.cloud !== "SECURE" && b.cloud !== "COMMUNITY")) return bad(400, "gpu", "Choose a GPU and a cloud.");
    const t = templateById(b.template);
    if (!t) return bad(400, "template", "Choose a template.");
    // The provider fills in {{ RUNPOD_SECRET_… }} inside environment values, so a key's free-text comment never reaches it.
    const given = typeof b.sshKey === "string" ? b.sshKey.trim() : "";
    const key = given.split(" ").slice(0, 2).join(" ");
    if (/PRIVATE KEY/.test(given)) return bad(400, "ssh", "That's a private key. Paste the public one, and keep the private key to yourself.");
    if (!KEY.test(given) || /[{}]/.test(given)) return bad(400, "ssh", "Paste an SSH public key, for example one starting with ssh-ed25519.");
    if (typeof b.quote !== "string" || !/^\d{1,12}$/.test(b.quote)) return bad(400, "quote", "Send the hourly price that was shown.");
    const r = await start(a, { id, gpuId: b.gpuId, cloud: b.cloud, minutes: Number(b.minutes), sshKey: key, template: t.id, volumeGb: b.volumeGb === undefined ? t.volume.def : Number(b.volumeGb), web: b.web === true, quote: BigInt(b.quote) });
    return r.ok ? Response.json({ rental: view(r.rental) }) : bad(r.status, r.code, r.message);
  } catch {
    return bad(503, "ledger", "The credit ledger isn't answering.");
  }
}
