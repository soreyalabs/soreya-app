/**
 * Places Anthropic doesn't support, from anthropic.com/supported-countries (effective 12 Nov 2026). Countries are those missing
 * from its list; its Ukraine entry excludes Crimea, Donetsk, Kherson, Luhansk and Zaporizhzhia.
 * shortcut: a hand-kept copy, update it when that page changes.
 */
const COUNTRIES = new Set("AF BY CK CN CU EH HK IR KP MM MO NU RU SY VE XK YE".split(" "));
const UKRAINE = new Set("09 14 23 40 43 65".split(" "));

/** Every route that calls the model. */
export const AI_ROUTES = new Set(["/api/studio", "/api/agent", "/api/arena", "/api/models/chat"]);

/** Reads the location Vercel puts on each request. Without one (local runs, unknown addresses) nothing is blocked. */
export const aiBlocked = (h: Headers) => {
  const c = h.get("x-vercel-ip-country") ?? "";
  return COUNTRIES.has(c) || (c === "UA" && UKRAINE.has((h.get("x-vercel-ip-country-region") ?? "").padStart(2, "0")));
};

/**
 * Indonesia: rupiah is required for payments made there (Law 7/2011, art. 21) and a stablecoin can't be a means of payment (Law 4/2026,
 * note to art. 213). Also wherever AI answers are refused: credit couldn't be used there, and the list holds the sanctioned places USDC's terms bar.
 */
export const payBlocked = (h: Headers) => h.get("x-vercel-ip-country") === "ID" || aiBlocked(h);
