/** Anthropic's published API list prices, USD per million tokens, read from platform.claude.com on PRICES_READ. */
export const PRICES_READ = "25 Nov 2026";
export const PRICES_URL = "https://platform.claude.com/docs/en/about-claude/pricing";
/** Shown wherever a model answers. */
export const AI_NOTICE = "Answers come from AI and can be wrong. Check important facts yourself.";
export type Model = { id: string; name: string; input: number; output: number; long?: { over: number; input: number; output: number }; where: string; href: string };
/** Only models SOREYA already runs. */
export const MODELS: Model[] = [
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", input: 2, output: 10, where: "AI Studio, Onchain Agent and Model Arena", href: "/studio" },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", input: 0.1, output: 0.5, long: { over: 100_000, input: 0.5, output: 2.5 }, where: "Model Arena", href: "/arena" },
];
export const modelById = (id: unknown) => MODELS.find((m) => m.id === id);

/** USD, for display. */
export const costOf = (m: Model, input: number, output: number) => {
  const r = m.long && input > m.long.over ? m.long : m;
  return (input * r.input + output * r.output) / 1e6;
};

/**
 * Exact charge in USDC base units (6 decimals). $1 per million tokens is 1 base unit per token, so prices are
 * held as thousandths of a base unit and the total is rounded up once, at the end.
 */
export function chargeFor(m: Model, input: number, output: number, markupBps = 0n): bigint {
  const r = m.long && input > m.long.over ? m.long : m;
  const milli = (usd: number) => BigInt(Math.round(usd * 1000));
  const total = BigInt(input) * milli(r.input) + BigInt(output) * milli(r.output);
  const scaled = total * (10_000n + markupBps);
  const unit = 10_000_000n; // 1000 (milli) * 10_000 (bps)
  return (scaled + unit - 1n) / unit;
}
