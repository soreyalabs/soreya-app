import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getAddress, type Hex } from "viem";
import { generateSiweNonce, parseSiweMessage, validateSiweMessage } from "viem/siwe";
import { activeChain } from "@/lib/config";
import { query } from "./db";
import { accountById, accountFor, type Account } from "./credits/ledger";
import { chainClient } from "./credits/config";

const COOKIE = "soreya_session";
const DAYS = 7;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export const bad = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });

/** Same-origin JSON only. Returns an error response, or null when the request may proceed. */
export function guard(req: Request, maxBytes = 16_000): Response | null {
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== req.headers.get("host")) return bad(403, "origin", "Cross-origin requests are not allowed.");
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return bad(415, "content_type", "Send JSON.");
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return bad(413, "too_large", "Request is too large.");
  return null;
}
export async function body<T>(req: Request): Promise<T | null> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as T) : null;
  } catch {
    return null;
  }
}

export async function newNonce(): Promise<string> {
  const n = generateSiweNonce();
  await query("delete from nonces where expires_at < now()");
  await query("insert into nonces(nonce, expires_at) values($1, now() + interval '10 minutes')", [n]);
  return n;
}

/** Sign-In with Ethereum: the message must name this site, this chain and a nonce we issued and never used. */
export async function signIn(req: Request, message: string, signature: Hex): Promise<Account | string> {
  const m = parseSiweMessage(message);
  if (!m.address || !m.nonce || !m.domain || !m.uri || !m.expirationTime) return "The sign-in message is incomplete.";
  const host = req.headers.get("host") ?? "";
  if (m.chainId !== activeChain.id) return `Sign in on ${activeChain.name}.`;
  if (new URL(m.uri).host !== host) return "The sign-in message is for another site.";
  if (!validateSiweMessage({ message: m, domain: host, nonce: m.nonce, address: m.address })) return "The sign-in message is invalid or expired.";
  // Single use, consumed before the signature is checked.
  const used = await query("delete from nonces where nonce=$1 and expires_at > now() returning nonce", [m.nonce]);
  if (used.length === 0) return "That sign-in request expired. Try again.";
  const ok = await chainClient()
    .verifyMessage({ address: m.address, message, signature })
    .catch(() => false);
  if (!ok) return "The signature doesn't match the wallet.";
  const account = await accountFor(getAddress(m.address));
  const token = randomBytes(32).toString("base64url");
  await query("delete from sessions where expires_at < now()");
  await query("insert into sessions(token_hash, account_id, expires_at) values($1,$2, now() + make_interval(days => $3))", [sha(token), account.id, DAYS]);
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production" && !host.startsWith("localhost"), sameSite: "strict", path: "/", maxAge: DAYS * 86_400 });
  return account;
}

export async function signOut() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await query("delete from sessions where token_hash=$1", [sha(t)]);
  jar.delete(COOKIE);
}

export async function session(): Promise<Account | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const r = await query<{ account_id: bigint }>("select account_id from sessions where token_hash=$1 and expires_at > now()", [sha(t)]);
  return r.length ? ((await accountById(r[0].account_id)) ?? null) : null;
}
