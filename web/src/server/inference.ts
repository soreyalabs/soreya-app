import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { chargeFor, type Model } from "@/lib/models";
import { markupBps, usdLimit } from "./credits/config";
import { committedToday, CreditError, holdIn, releaseExpired, settleIn, type Account } from "./credits/ledger";
import { query, tx } from "./db";
import { apiError } from "./loop";

/**
 * Paid answers. The full possible cost is reserved before the model is called, the real cost is charged from the
 * provider's own usage record, and the rest is returned. Nothing is called when credit can't cover the worst case.
 */

export const PAID = { maxMessages: 40, maxChars: 60_000, minOut: 64, maxOut: 8_000, defaultOut: 2_000, perAccount: 2, ttl: 600 };
export type ChatTurn = { role: "user" | "assistant"; text: string };
export type PaidEvent =
  | { type: "reserved"; amount: string }
  | { type: "text"; delta: string }
  | { type: "done"; stopReason: string | null; input: number; output: number; cost: string; available: string; estimated: boolean }
  | { type: "error"; code: string; message: string };

const SYSTEM = "You are a capable assistant inside SOREYA. Be accurate and concise. If you are not sure, say so. You have no tools and cannot read the chain, sign or send anything; for on-chain facts, point the user to SOREYA's AI Studio. Do not give investment advice or price predictions.";
const client = () => new Anthropic({ maxRetries: 1, timeout: 110_000 });
const toApi = (t: ChatTurn[]): Anthropic.MessageParam[] => t.map((m) => ({ role: m.role, content: m.text }));

class Refuse extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export type Started = { kind: "ok"; holdId: string; reserved: bigint; inputTokens: number } | { kind: "refused"; status: number; code: string; message: string };

/** Counts the input exactly, checks every limit and reserves the most this request could cost. */
export async function reserve(account: Account, id: string, model: Model, turns: ChatTurn[], maxOut: number): Promise<Started> {
  await releaseExpired().catch(() => {});
  const seen = await query<{ status: string }>("select status from requests where account_id=$1 and id=$2", [account.id, id]);
  if (seen.length) return { kind: "refused", status: 409, code: "duplicate", message: "This request was already sent. It won't be charged again." };

  let inputTokens: number;
  try {
    inputTokens = (await client().messages.countTokens({ model: model.id, system: SYSTEM, messages: toApi(turns) })).input_tokens;
  } catch (e) {
    const err = apiError(e);
    return { kind: "refused", status: 502, code: err.code, message: err.message };
  }
  // A small margin covers the difference between counting and billing; what isn't used is returned.
  const amount = chargeFor(model, Math.ceil(inputTokens * 1.02) + 64, maxOut, markupBps());
  try {
    const h = await tx(async (c) => {
      // Admission is serialised, so neither the shared daily cap nor the per-account limit can be raced past.
      await c.query("select pg_advisory_xact_lock(774413)");
      const n = (await c.query("select count(*) as n from requests where account_id=$1 and status='running' and created_at > now() - interval '10 minutes'", [account.id])).rows[0] as { n: bigint };
      if (n.n >= BigInt(PAID.perAccount)) throw new Refuse(429, "busy", "Two answers are already running. Wait for one to finish.");
      if ((await committedToday(c, "inference")) + amount > usdLimit("PAID_DAILY_LIMIT_USD", 10)) throw new Refuse(429, "daily_limit", "SOREYA has reached today's limit for paid answers. It resets at 00:00 UTC.");
      const h = await holdIn(c, account.id, "inference", `${account.id}:${id}`, amount, PAID.ttl);
      if (!h.created) throw new CreditError("conflict", "This request was already sent. It won't be charged again.");
      await c.query("insert into requests(id, account_id, model, hold_id) values($1,$2,$3,$4)", [id, account.id, model.id, h.id]);
      return h;
    });
    return { kind: "ok", holdId: h.id, reserved: h.amount, inputTokens };
  } catch (e) {
    if (e instanceof Refuse) return { kind: "refused", status: e.status, code: e.code, message: e.message };
    if (e instanceof CreditError) return { kind: "refused", status: e.code === "insufficient" ? 402 : 409, code: e.code, message: e.code === "insufficient" ? `This request could cost up to ${(Number(amount) / 1e6).toFixed(4)} USDC, more than your available credit.` : e.message };
    throw e;
  }
}

/** Marks one of the account's own running answers to stop. The function producing it sees this within a second. */
export async function stopRequest(account: Account, id: string): Promise<boolean> {
  return (await query("update requests set stop=true where account_id=$1 and id=$2 and status='running' returning id", [account.id, id])).length > 0;
}

async function close(account: Account, id: string, holdId: string, status: "done" | "stopped" | "failed", model: Model, input: number, output: number, cost: bigint, exposure: bigint, estimated: boolean) {
  // Settling is idempotent, so a dropped connection is simply tried again.
  for (let n = 0; ; n++) {
    try {
      return await closeOnce(account, id, holdId, status, model, input, output, cost, exposure, estimated);
    } catch (e) {
      if (e instanceof CreditError || n >= 4) throw e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** n));
    }
  }
}
async function closeOnce(account: Account, id: string, holdId: string, status: "done" | "stopped" | "failed", model: Model, input: number, output: number, cost: bigint, exposure: bigint, estimated: boolean) {
  return tx(async (c) => {
    const h = await settleIn(c, holdId, cost, "inference", { model: model.id, input, output, estimated });
    const charged = h.charged ?? 0n;
    await c.query("update requests set status=$3, input_tokens=$4, output_tokens=$5, cost=$6, exposure=$7 where account_id=$1 and id=$2", [account.id, id, status, input, output, charged, exposure]);
    const a = (await c.query("select balance - held as available from accounts where id=$1", [account.id])).rows[0] as { available: bigint };
    return { charged, available: a.available };
  });
}

/** Tokens in a partial answer. The count includes a few tokens of message framing, which are not charged. */
async function countText(model: Model, text: string): Promise<number> {
  try {
    const n = (await client().messages.countTokens({ model: model.id, messages: [{ role: "user", content: text }] }, { timeout: 8_000, maxRetries: 0 })).input_tokens;
    return Math.max(0, n - 8);
  } catch {
    return Math.floor(text.length / 5);
  }
}

export async function run(account: Account, id: string, model: Model, turns: ChatTurn[], maxOut: number, s: Extract<Started, { kind: "ok" }>, emit: (e: PaidEvent) => void, reader: AbortSignal) {
  const stopper = new AbortController();
  const signal = AbortSignal.any([reader, stopper.signal]);
  emit({ type: "reserved", amount: s.reserved.toString() });
  let input = 0, text = "";
  const stream = client().messages.stream({ model: model.id, max_tokens: maxOut, system: SYSTEM, messages: toApi(turns), output_config: { effort: "low" } } as Anthropic.MessageStreamParams, { signal });
  stream.on("streamEvent", (e) => {
    if (e.type === "message_start") input = e.message.usage.input_tokens + (e.message.usage.cache_read_input_tokens ?? 0) + (e.message.usage.cache_creation_input_tokens ?? 0);
  });
  // A host may not tell a running function that its reader left, so a stop is also recorded in the ledger and read here.
  const watch = setInterval(() => {
    query<{ stop: boolean }>("select stop from requests where account_id=$1 and id=$2", [account.id, id])
      .then((r) => r[0]?.stop && stopper.abort())
      .catch(() => {});
  }, 700);
  stream.on("text", (d) => {
    text += d;
    emit({ type: "text", delta: d });
  });
  let m: Anthropic.Message;
  try {
    m = await stream.finalMessage();
    clearInterval(watch);
  } catch (e) {
    clearInterval(watch);
    // Stopped or broken mid-answer: the provider's final count never arrives. Charge the input it accepted plus the
    // delivered text, counted by the provider's own tokenizer. If nothing was delivered, charge nothing. The daily
    // cap assumes the worst unless the provider refused before it started.
    const out = text && input > 0 ? await countText(model, text) : 0;
    const cost = text && input > 0 ? chargeFor(model, input, out, markupBps()) : 0n;
    const refused = input === 0 && !signal.aborted && e instanceof Anthropic.APIError && typeof e.status === "number";
    const r = await close(account, id, s.holdId, signal.aborted ? "stopped" : "failed", model, input, out, cost, refused ? 0n : s.reserved, true);
    if (signal.aborted) emit({ type: "done", stopReason: "stopped", input, output: out, cost: r.charged.toString(), available: r.available.toString(), estimated: true });
    else emit(apiError(e));
    return;
  }
  // Outside the catch: a ledger problem here must never turn a finished answer into an estimated one.
  const i = m.usage.input_tokens + (m.usage.cache_read_input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0);
  const o = m.usage.output_tokens;
  // A refusal that produced no answer costs the user nothing.
  const declined = m.stop_reason === "refusal" && !text.trim();
  const r = await close(account, id, s.holdId, declined ? "failed" : "done", model, i, o, declined ? 0n : chargeFor(model, i, o, markupBps()), chargeFor(model, i, o), false);
  if (m.stop_reason === "refusal") emit({ type: "error", code: "refusal", message: declined ? "The model declined to answer this. You weren't charged." : "The model stopped because it declined to continue. You were charged for what it wrote." });
  if (declined) return;
  emit({ type: "done", stopReason: m.stop_reason, input: i, output: o, cost: r.charged.toString(), available: r.available.toString(), estimated: false });
}
