import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import "./styles.css";
import { Providers } from "./providers";
import { ErrorReporter } from "@/components/ErrorReporter";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

// Fonts are self-hosted (Fontsource, OFL) so builds never depend on fetching Google Fonts.
// Display: Unbounded's wide, engineered letterforms read like hardware model plates (used light, large only).
const display = localFont({
  src: [
    { path: "../../node_modules/@fontsource/unbounded/files/unbounded-latin-300-normal.woff2", weight: "300" },
    { path: "../../node_modules/@fontsource/unbounded/files/unbounded-latin-400-normal.woff2", weight: "400" },
  ],
  variable: "--font-display",
  display: "swap",
});
// Body + data: IBM Plex, drawn for engineering/compute contexts, with true tabular figures for on-chain values.
const sans = localFont({
  src: [
    { path: "../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2", weight: "400" },
    { path: "../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2", weight: "500" },
    { path: "../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2", weight: "600" },
  ],
  variable: "--font-sans",
  display: "swap",
});
const mono = localFont({
  src: [
    { path: "../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", weight: "400" },
    { path: "../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2", weight: "500" },
  ],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "SOREYA · GPU Cloud, models and intelligence", template: "%s · SOREYA" },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: { type: "website", siteName: SITE_NAME, url: SITE_URL, title: "SOREYA · GPU Cloud, models and intelligence", description: SITE_DESCRIPTION, locale: "en_US" },
  twitter: { card: "summary_large_image", site: "@soreyarun", title: "SOREYA · GPU Cloud, models and intelligence", description: SITE_DESCRIPTION },
  // Icons and the preview picture come from icon.svg, favicon.ico, apple-icon.png and opengraph-image.png in this folder.
  // Each page's canonical address is sent as an HTTP Link header by the middleware.
};

export const viewport: Viewport = { themeColor: "#080808", colorScheme: "dark" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookie = (await headers()).get("cookie");
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body>
        {/* Marks JS as available so scroll/kinetic effects can start hidden; without JS everything stays visible. */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <ErrorReporter />
        <Providers cookie={cookie}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
