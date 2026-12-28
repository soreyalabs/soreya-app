import { isAddress } from "viem";
import { ARENA_LANES, ARENA_SETTINGS, runArena, type ArenaEvent } from "@/server/arena";
import { admit, LIMITS, refund } from "@/server/limits";
import { streamRun } from "@/server/stream";
import { studioConfigured } from "@/server/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const QUESTION_CHARS = 600;
const bad = (status: number, code: string, message: string, headers?: Record<string, string>) => Response.json({ error: { code, message } }, { status, headers });

/** Arena configuration. Never reveals the key. */
export function GET() {
  const ok = studioConfigured();
  return Response.json(
    { configured: ok, paused: LIMITS.disabled, missing: ok ? [] : ["ANTHROPIC_API_KEY"], lanes: ARENA_LANES.map(({ lane, model, label }) => ({ lane, model, label })), settings: ARENA_SETTINGS, limits: { answersPer10Min: LIMITS.perIp10Min, answersPerDay: LIMITS.perIpDay, unitsPerRun: 2, questionChars: QUESTION_CHARS } },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(req: Request) {
  if (!studioConfigured()) return bad(503, "not_configured", "The Arena has no AI provider configured on this server. Missing: ANTHROPIC_API_KEY.");
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return bad(403, "origin", "Cross-origin requests are not allowed.");
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return bad(415, "content_type", "Send JSON.");
  if (Number(req.headers.get("content-length") ?? 0) > 8_000) return bad(413, "too_large", "Request is too large.");

  let b: { kind?: unknown; address?: unknown; question?: unknown };
  try {
    b = await req.json();
  } catch {
    return bad(400, "json", "Request body must be JSON.");
  }
  if (b.kind !== "token" && b.kind !== "wallet") return bad(400, "kind", "Choose a token or wallet report.");
  if (typeof b.address !== "string" || !isAddress(b.address, { strict: false })) return bad(400, "address", "Enter a valid 0x address.");
  const question = typeof b.question === "string" ? b.question.trim() : "";
  if (!question) return bad(400, "empty", "Ask a question first.");
  if (question.length > QUESTION_CHARS) return bad(400, "too_long", `Arena questions are limited to ${QUESTION_CHARS} characters.`);

  // One run asks two models, so it costs two answers from the shared budget.
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const entry = await admit(ip, 2);
  if ("denied" in entry) return bad(entry.denied.code === "disabled" ? 503 : 429, entry.denied.code, entry.denied.message, { "retry-after": String(entry.denied.retryAfter) });

  const kind = b.kind;
  const address = b.address;
  return streamRun<ArenaEvent>(
    req,
    "arena",
    entry.slot,
    async (emit, signal) => {
      // Only a failed read gives the answers back. Stopping doesn't.
      if ((await runArena({ kind, address, question, emit, signal })) === 0 && !signal.aborted) refund();
    },
    { type: "error", code: "server", message: "The Arena hit an internal error. Try again." },
  );
}
