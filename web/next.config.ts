import type { NextConfig } from "next";

/**
 * Security headers for every response. The browser may only load code, styles and fonts from this site, and may only
 * talk to this site and the X Layer RPCs. Wallets are injected by the browser extension, so they need no network rule.
 * Inline scripts and styles stay allowed: Next streams its page data in inline scripts, and the design uses inline styles.
 */
const rpc = [process.env.NEXT_PUBLIC_RPC_URL, "https://testrpc.xlayer.tech", "https://rpc.xlayer.tech"]
  .map((u) => {
    try {
      return u ? new URL(u).origin : null;
    } catch {
      return null;
    }
  })
  .filter((u): u is string => !!u);
const dev = process.env.NODE_ENV !== "production";
const https = !!process.env.VERCEL; // local test builds run over plain http on localhost

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${[...new Set(rpc)].join(" ")}${dev ? " ws: http://localhost:* http://127.0.0.1:*" : ""}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(https ? ["upgrade-insecure-requests"] : []),
].join("; ");

const security = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: security }];
  },
  // Earn is disabled indefinitely. Old links land on the overview.
  async redirects() {
    return [
      { source: "/earn", destination: "/", permanent: false },
      { source: "/app/earn", destination: "/app", permanent: false },
    ];
  },
};

export default nextConfig;
