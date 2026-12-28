import { isAddress } from "viem";
import { runStudio, STUDIO_MODEL, studioConfigured, type StudioEvent, type StudioPin, type StudioPrior, type StudioTurn } from "@/server/studio";
import { admit, LIMITS } from "@/server/limits";
import { streamRun } from "@/server/stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const CAP = { message: LIMITS.messageChars, turns: LIMITS.historyTurns, turnChars: 8000, totalChars: LIMITS.historyChars, pins: 3 };

/** Configuration status and the public limits. Never reveals the key, only whether one is set. */
export function GET() {
  const ok = studioConfigured();
  return Response.json(
    { configured: ok, model: ok ? STUDIO_MODEL : null, missing: ok ? [] : ["ANTHROPIC_API_KEY"], paused: LIMITS.disabled, limits: { perVisitor10Min: LIMITS.perIp10Min, perVisitorDay: LIMITS.perIpDay, messageChars: LIMITS.messageChars, readsPerAnswer: LIMITS.maxToolReads } },
    { headers: { "cache-control": "no-store" } },
  );
}

const bad = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

export async function POST(req: Request) {
  if (!studioConfigured()) return bad(503, "not_configured", "AI Studio has no AI provider configured on this server. Missing: ANTHROPIC_API_KEY.");
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return bad(403, "origin", "Cross-origin requests are not allowed.");
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.includes("application/json")) return bad(415, "content_type", "Send JSON.");
  if (Number(req.headers.get("content-length") ?? 0) > 64_000) return bad(413, "too_large", "Request is too large.");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return bad(400, "json", "Request body must be JSON.");
  }
  const b = body as { message?: unknown; history?: unknown; pins?: unknown; prior?: unknown };
  const message = typeof b.message === "string" ? b.message.trim() : "";
  if (!message) return bad(400, "empty", "Ask a question first.");
  if (message.length > CAP.message) return bad(400, "too_long", `Questions are limited to ${CAP.message} characters.`);

  const history: StudioTurn[] = [];
  if (Array.isArray(b.history)) {
    for (const t of b.history.slice(-CAP.turns)) {
      const turn = t as { role?: unknown; text?: unknown };
      if ((turn.role === "user" || turn.role === "assistant") && typeof turn.text === "string" && turn.text.trim()) history.push({ role: turn.role, text: turn.text.slice(0, CAP.turnChars) });
    }
  }
  // The API needs alternating turns that start with the user.
  while (history.length && history[0].role !== "user") history.shift();
  const clean: StudioTurn[] = [];
  for (const t of history) {
    if (clean.length && clean[clean.length - 1].role === t.role) clean[clean.length - 1] = t;
    else clean.push(t);
  }
  if (clean.length && clean[clean.length - 1].role === "user") clean.pop();
  if (clean.reduce((s, t) => s + t.text.length, 0) > CAP.totalChars) return bad(400, "history", "This conversation is too long. Start a new one.");

  const pins: StudioPin[] = [];
  if (Array.isArray(b.pins)) {
    for (const p of b.pins.slice(0, CAP.pins)) {
      const pin = p as { kind?: unknown; address?: unknown };
      if ((pin.kind === "token" || pin.kind === "wallet") && typeof pin.address === "string" && isAddress(pin.address, { strict: false })) pins.push({ kind: pin.kind, address: pin.address });
    }
  }

  const prior: StudioPrior[] = [];
  if (Array.isArray(b.prior)) {
    for (const p of b.prior.slice(0, 8)) {
      const x = p as { kind?: unknown; address?: unknown; title?: unknown };
      if ((x.kind === "token" || x.kind === "wallet") && typeof x.address === "string" && isAddress(x.address, { strict: false }))
        prior.push({ kind: x.kind, address: x.address, title: typeof x.title === "string" ? x.title.replace(/[^\w .()…$-]/g, "").slice(0, 60) : "" });
    }
  }

  const entry = await admit(ip);
  if ("denied" in entry) return Response.json({ error: { code: entry.denied.code, message: entry.denied.message } }, { status: entry.denied.code === "disabled" ? 503 : 429, headers: { "retry-after": String(entry.denied.retryAfter) } });

  return streamRun<StudioEvent>(req, "studio", entry.slot, (emit, signal) => runStudio({ history: clean, message, pins, prior, emit, signal }), { type: "error", code: "server", message: "The studio hit an internal error. Try again." });
}
