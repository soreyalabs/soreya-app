import type { MetadataRoute } from "next";
import { OPERATOR } from "@/lib/legal";
import { SITE_URL } from "@/lib/site";

/** Public pages only. The signed-in workspace (/app) and the API are left out. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, number][] = [["/", 1], ["/compute", 0.8], ["/models", 0.8], ["/intelligence", 0.8], ["/docs", 0.7], ["/scanner", 0.6], ["/wallet", 0.6], ["/studio", 0.6], ["/arena", 0.5], ["/agent", 0.5]];
  if (OPERATOR) pages.push(["/terms", 0.3], ["/privacy", 0.3], ["/refunds", 0.3]);
  return pages.map(([p, priority]) => ({ url: `${SITE_URL}${p === "/" ? "" : p}`, changeFrequency: "weekly", priority }));
}
