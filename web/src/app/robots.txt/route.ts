import { CANONICAL_HOST, SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

/** The real address is crawlable; the test address and previews ask crawlers to stay away. */
export async function GET(req: Request) {
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0].trim().toLowerCase();
  const body = host === CANONICAL_HOST ? `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /app/\n\nSitemap: ${SITE_URL}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
