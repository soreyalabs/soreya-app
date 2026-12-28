import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { act, bill, drill, end, guard, handOver, look, plan, Refusal, start } from "@/server/compute/trial";
import { dbConfigured } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Operator only. One real machine, within an approval set in the server's settings. See server/compute/trial.ts. */
export async function POST(req: Request) {
  const secret = process.env.OPS_SECRET;
  if (!secret || secret.length < 24 || !same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!dbConfigured() || !process.env.RUNPOD_API_KEY) return Response.json({ error: "not configured" }, { status: 503 });
  // The secret is only ever sent to our own production address, or to this machine in tests.
  const self = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : `http://localhost:${/:(\d+)$/.exec(req.headers.get("host") ?? "")?.[1] ?? "56441"}`;
  const b = (await req.json().catch(() => ({}))) as { action?: string; id?: string; sshKey?: string; ready?: string };
  try {
    if (b.action === "plan") return Response.json(await plan());
    if (b.action === "drill") return Response.json(await drill(self));
    if (b.action === "start") return Response.json(await start(String(b.sshKey ?? ""), self));
    if (typeof b.id !== "string" || !UUID.test(b.id)) return Response.json({ error: "unknown trial" }, { status: 400 });
    const id = b.id;
    if (b.action === "guard") {
      // Runs after the answer, so a caller that has left can't cut it short.
      after(async () => {
        const done = await guard(id).catch(() => false);
        if (!done) await handOver(id, self);
      });
      return Response.json({ guarding: true });
    }
    if (b.action === "look") return Response.json(await look(id, self));
    if (b.action === "stop" || b.action === "resume") return Response.json(await act(id, b.action === "stop" ? "stop" : "start"));
    if (b.action === "bill") return Response.json(await bill(id, b.ready));
    if (b.action === "delete") return Response.json({ deleted: await end(id, "Deleted by the test.") });
    return Response.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    const status = (e as { status?: number }).status;
    return Response.json({ error: e instanceof Refusal ? e.message : `failed${typeof status === "number" ? ` (provider ${status})` : ""}` }, { status: e instanceof Refusal ? 409 : 502 });
  }
}
