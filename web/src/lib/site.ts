/** The public address search engines and links should use. Other hosts (the vercel.app test address, previews) still work but aren't indexed. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://soreya.run").replace(/\/$/, "");
export const CANONICAL_HOST = new URL(SITE_URL).host;
export const SITE_NAME = "SOREYA";
export const SITE_DESCRIPTION = "Live GPU prices, Claude models that cite the chain, and open on-chain instruments on X Layer. SOREYA opens in stages.";
