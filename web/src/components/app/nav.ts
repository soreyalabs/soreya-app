export type AppLink = { href: string; label: string; short?: string; glyph: string };

export const OVERVIEW: AppLink = { href: "/app", label: "Overview", glyph: "overview" };
export const APP_GROUPS: { title: string; links: AppLink[] }[] = [
  {
    title: "Use",
    links: [
      { href: "/app/cloud", label: "GPU Cloud", glyph: "compute" },
      { href: "/app/models", label: "Models", glyph: "models" },
      { href: "/app/credits", label: "Credits", glyph: "credits" },
    ],
  },
  {
    title: "Intelligence",
    links: [
      { href: "/scanner", label: "Token Scanner", glyph: "scanner" },
      { href: "/wallet", label: "Wallet Intelligence", glyph: "wallet" },
      { href: "/studio", label: "AI Studio", glyph: "studio" },
      { href: "/arena", label: "Model Arena", glyph: "arena" },
      { href: "/agent", label: "Onchain Agent", glyph: "agent" },
    ],
  },
];
/** Phone dock: four places people return to. The rest opens from the sheet. */
export const DOCK: AppLink[] = [
  OVERVIEW,
  { href: "/app/cloud", label: "GPU Cloud", glyph: "compute" },
  { href: "/app/models", label: "Models", glyph: "models" },
  { href: "/app/credits", label: "Credits", glyph: "credits" },
];
