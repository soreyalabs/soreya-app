import { NextResponse, type NextRequest } from "next/server";
import { AI_ROUTES, aiBlocked } from "@/lib/region";
import { CANONICAL_HOST, SITE_URL } from "@/lib/site";

/**
 * 1. www → apex: www.<site> answers with a permanent redirect to the same path on the canonical host.
 * 2. Canonical and indexing: every response says where its canonical address is; any other host (the vercel.app test
 *    address, previews) keeps working but asks search engines not to index it.
 * 3. CSRF protection for every state-changing API call. A browser sends the page's origin with each POST, PUT, PATCH or
 *    DELETE; a request made by another site carries that site's origin and is refused here, before any route runs.
 *    The cron and operator routes are exempt: they are called server-to-server (the VPS jobs, the Cloudflare watchdog,
 *    operator scripts, the trial guard calling itself) and need a bearer secret instead.
 * 4. Region: AI requests from places Anthropic doesn't support are refused before the model is called.
 */
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
const BEARER_ONLY = (p: string) => p.startsWith("/api/cron/") || p === "/api/ops" || p.startsWith("/api/ops/");

/** host[:port], lower-case, without the scheme's default port, so https://Site:443 and site match. */
function norm(host: string, scheme: string) {
  const h = host.trim().toLowerCase();
  return h.replace(scheme === "https:" ? /:443$/ : /:80$/, "");
}

export function middleware(req: NextRequest) {
  // Behind a proxy the first forwarded host is the one the browser asked for.
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0];
  const h = norm(host, "https:");
  const path = req.nextUrl.pathname;

  if (h === `www.${CANONICAL_HOST}`) return NextResponse.redirect(`${SITE_URL}${path}${req.nextUrl.search}`, 308);

  if (path.startsWith("/api/") && !SAFE.has(req.method) && !BEARER_ONLY(path)) {
    const origin = req.headers.get("origin");
    // Browsers always send Origin with these methods, so a missing one is refused too.
    let ok = false;
    try {
      if (origin && host) {
        const o = new URL(origin);
        ok = (o.protocol === "https:" || o.protocol === "http:") && norm(o.host, o.protocol) === norm(host, o.protocol);
      }
    } catch {
      ok = false;
    }
    if (!ok) return NextResponse.json({ error: "cross-origin", message: "Cross-origin requests are not allowed." }, { status: 403 });
  }
  if (req.method === "POST" && AI_ROUTES.has(path) && aiBlocked(req.headers))
    return NextResponse.json({ error: { code: "region", message: "AI answers aren't available in your region. The other tools still work." } }, { status: 451 });

  const res = NextResponse.next();
  if (!path.startsWith("/api/")) res.headers.set("Link", `<${SITE_URL}${path === "/" ? "" : path}>; rel="canonical"`);
  if (h !== CANONICAL_HOST) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

// Everything except built assets and the icon.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
