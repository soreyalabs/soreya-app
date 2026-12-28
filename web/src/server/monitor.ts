/**
 * Basic error monitoring. Every error becomes one JSON line in the platform log (Vercel keeps these), and, when
 * ERROR_WEBHOOK_URL is set (a Discord webhook, say), a short alert. Alerts are de-duplicated and capped per instance so
 * an error loop can't flood the channel. Nothing secret is sent: no request bodies, cookies, headers or query strings.
 */
type Report = { source: "server" | "client"; message: string; stack?: string; path?: string; method?: string; kind?: string; digest?: string };

const seen = new Map<string, number>();
let sentThisHour = 0, hourStart = Date.now();
const DEDUPE_MS = 10 * 60_000, PER_HOUR = 20;

const clean = (s: unknown, n: number) => String(s ?? "").replace(/Bearer\s+\S+/gi, "Bearer <redacted>").replace(/(secret|key|token|password)=([^&\s]+)/gi, "$1=<redacted>").slice(0, n);
const pathOnly = (p?: string) => (p ? p.split("?")[0].slice(0, 200) : undefined);

export async function report(r: Report) {
  const line = { at: new Date().toISOString(), level: "error", source: r.source, message: clean(r.message, 500), path: pathOnly(r.path), method: r.method, kind: r.kind, digest: r.digest, stack: r.stack ? clean(r.stack, 2000) : undefined };
  console.error(JSON.stringify({ soreyaError: line }));
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  const now = Date.now();
  if (now - hourStart > 3_600_000) (hourStart = now), (sentThisHour = 0);
  const sig = `${line.source}|${line.path}|${line.message.slice(0, 120)}`;
  if ((seen.get(sig) ?? 0) > now - DEDUPE_MS || sentThisHour >= PER_HOUR) return;
  seen.set(sig, now);
  if (seen.size > 500) seen.clear();
  sentThisHour++;
  const text = `SOREYA ${line.source} error${line.path ? ` on ${line.path}` : ""}: ${line.message}`.slice(0, 1900);
  await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: text, text }), signal: AbortSignal.timeout(5000) }).catch(() => {});
}
