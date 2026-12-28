import { report } from "@/server/monitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Browser errors from this site (the middleware refuses other origins). Small, capped, never trusted as more than text. */
const recent = new Map<string, number[]>();

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const now = Date.now();
  const mine = (recent.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (mine.length >= 10) return Response.json({ ok: false }, { status: 429 });
  recent.set(ip, [...mine, now]);
  if (recent.size > 5000) recent.clear();
  const raw = await req.text();
  if (raw.length > 8000) return Response.json({ ok: false }, { status: 413 });
  let b: { message?: unknown; stack?: unknown; path?: unknown } = {};
  try {
    b = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  if (typeof b.message !== "string" || !b.message) return Response.json({ ok: false }, { status: 400 });
  await report({ source: "client", message: b.message, stack: typeof b.stack === "string" ? b.stack : undefined, path: typeof b.path === "string" ? b.path : undefined });
  return Response.json({ ok: true });
}
