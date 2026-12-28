import { after } from "next/server";
import { modelById } from "@/lib/models";
import { payBlocked } from "@/lib/region";
import { bad, body, guard, session } from "@/server/auth";
import { inferenceBlocks } from "@/server/credits/config";
import { dbConfigured } from "@/server/db";
import { PAID, reserve, run, stopRequest, type ChatTurn, type PaidEvent } from "@/server/inference";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export async function POST(req: Request) {
  const a = dbConfigured() ? await session().catch(() => undefined) : null;
  if (a === undefined) return bad(503, "ledger", "The credit ledger isn't answering.");
  const closed = inferenceBlocks({ wallet: a?.wallet, noPay: payBlocked(req.headers) });
  if (closed.length) return bad(503, "closed", closed[0]);
  const g = guard(req, 300_000);
  if (g) return g;
  const b = await body<{ id?: unknown; model?: unknown; messages?: unknown; maxTokens?: unknown; stop?: unknown }>(req);
  if (typeof b?.stop === "string") {
    if (!UUID.test(b.stop)) return bad(400, "id", "Unknown request.");
    try {
      if (!a) return bad(401, "signin", "Sign in first.");
      return Response.json({ stopping: await stopRequest(a, b.stop) });
    } catch {
      return bad(503, "ledger", "The credit ledger isn't answering.");
    }
  }
  const model = modelById(b?.model);
  if (!b || !model) return bad(400, "model", "Choose a model.");
  if (typeof b.id !== "string" || !UUID.test(b.id)) return bad(400, "id", "Send a request id.");
  if (!Array.isArray(b.messages) || b.messages.length === 0 || b.messages.length > PAID.maxMessages) return bad(400, "messages", `Send 1 to ${PAID.maxMessages} messages.`);
  const turns: ChatTurn[] = [];
  for (const m of b.messages as { role?: unknown; text?: unknown }[]) {
    if ((m?.role !== "user" && m?.role !== "assistant") || typeof m.text !== "string" || !m.text.trim()) return bad(400, "messages", "A message is empty or malformed.");
    if (turns.length ? turns[turns.length - 1].role === m.role : m.role !== "user") return bad(400, "messages", "Messages must alternate, starting with yours.");
    turns.push({ role: m.role, text: m.text });
  }
  if (turns[turns.length - 1].role !== "user") return bad(400, "messages", "The last message must be yours.");
  if (turns.reduce((n, t) => n + t.text.length, 0) > PAID.maxChars) return bad(400, "too_long", `Conversations are limited to ${PAID.maxChars.toLocaleString("en-US")} characters.`);
  const maxOut = b.maxTokens === undefined ? PAID.defaultOut : Number(b.maxTokens);
  if (!Number.isInteger(maxOut) || maxOut < PAID.minOut || maxOut > PAID.maxOut) return bad(400, "max_tokens", `Choose ${PAID.minOut} to ${PAID.maxOut} output tokens.`);

  try {
    if (!a) return bad(401, "signin", "Sign in to use credits.");
    const id = b.id;
    const s = await reserve(a, id, model, turns, maxOut);
    if (s.kind === "refused") return bad(s.status, s.code, s.message);

    const enc = new TextEncoder();
    const ctrl = new AbortController();
    req.signal.addEventListener("abort", () => ctrl.abort());
    let finished: () => void = () => {};
    const settled = new Promise<void>((r) => (finished = r));
    after(() => settled); // keeps the function alive until the charge is recorded, even if the reader leaves
    const stream = new ReadableStream<Uint8Array>({
      async start(c) {
        let open = true;
        const emit = (e: PaidEvent) => {
          if (!open) return;
          try {
            c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
          } catch {
            open = false;
          }
        };
        try {
          await run(a, id, model, turns, maxOut, s, emit, ctrl.signal);
        } catch {
          emit({ type: "error", code: "server", message: "Something failed on our side. Unused credit is returned within ten minutes." });
        } finally {
          finished();
          try {
            c.close();
          } catch {}
        }
      },
      cancel() {
        ctrl.abort();
      },
    });
    return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
  } catch {
    return bad(503, "ledger", "The credit ledger isn't answering.");
  }
}
