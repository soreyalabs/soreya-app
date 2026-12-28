import { isAddress } from "viem";
import { runAgent, type AgentEvent } from "@/server/agent/run";
import { depositBlocks, payAddress } from "@/server/credits/config";
import { admit, LIMITS } from "@/server/limits";
import { streamRun } from "@/server/stream";
import { STUDIO_MODEL, studioConfigured, type StudioTurn } from "@/server/studio";
import { activeChain } from "@/lib/config";
import { payBlocked } from "@/lib/region";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bad = (status: number, code: string, message: string, headers?: Record<string, string>) => Response.json({ error: { code, message } }, { status, headers });

/** Agent configuration: model, chain and what it may prepare. Never reveals the key. */
export function GET(req: Request) {
  const ok = studioConfigured();
  return Response.json(
    { configured: ok, paused: LIMITS.disabled, missing: ok ? [] : ["ANTHROPIC_API_KEY"], model: ok ? STUDIO_MODEL : null, chainId: activeChain.id, network: activeChain.name, usdc: payAddress, deposits: depositBlocks({ noPay: payBlocked(req.headers) }).length === 0, actions: ["deposit", "revoke"] },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(req: Request) {
  if (!studioConfigured()) return bad(503, "not_configured", "The agent has no AI provider configured on this server. Missing: ANTHROPIC_API_KEY.");
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return bad(403, "origin", "Cross-origin requests are not allowed.");
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return bad(415, "content_type", "Send JSON.");
  if (Number(req.headers.get("content-length") ?? 0) > 64_000) return bad(413, "too_large", "Request is too large.");

  let b: { message?: unknown; history?: unknown; account?: unknown; chainId?: unknown };
  try {
    b = await req.json();
  } catch {
    return bad(400, "json", "Request body must be JSON.");
  }
  const message = typeof b.message === "string" ? b.message.trim() : "";
  if (!message) return bad(400, "empty", "Ask something first.");
  if (message.length > LIMITS.messageChars) return bad(400, "too_long", `Messages are limited to ${LIMITS.messageChars} characters.`);
  const history: StudioTurn[] = [];
  if (Array.isArray(b.history))
    for (const t of b.history.slice(-LIMITS.historyTurns)) {
      const x = t as { role?: unknown; text?: unknown };
      if ((x.role === "user" || x.role === "assistant") && typeof x.text === "string" && x.text.trim()) history.push({ role: x.role, text: x.text.slice(0, 8000) });
    }
  while (history.length && history[0].role !== "user") history.shift();
  const clean: StudioTurn[] = [];
  for (const t of history) {
    if (clean.length && clean[clean.length - 1].role === t.role) clean[clean.length - 1] = t;
    else clean.push(t);
  }
  if (clean.length && clean[clean.length - 1].role === "user") clean.pop();
  if (clean.reduce((s, t) => s + t.text.length, 0) > LIMITS.historyChars) return bad(400, "history", "This conversation is too long. Start a new one.");
  const account = typeof b.account === "string" && isAddress(b.account, { strict: false }) ? b.account : null;
  const chainId = typeof b.chainId === "number" && Number.isInteger(b.chainId) ? b.chainId : null;

  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const entry = await admit(ip, 1);
  if ("denied" in entry) return bad(entry.denied.code === "disabled" ? 503 : 429, entry.denied.code, entry.denied.message, { "retry-after": String(entry.denied.retryAfter) });

  return streamRun<AgentEvent>(req, "agent", entry.slot, (emit, signal) => runAgent({ history: clean, message, account, chainId, noPay: payBlocked(req.headers), emit, signal }), { type: "error", code: "server", message: "The agent hit an internal error. Try again." });
}
