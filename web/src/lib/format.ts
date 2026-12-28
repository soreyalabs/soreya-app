import { formatEther, formatUnits } from "viem";

export function fmtSore(v?: bigint, digits = 2) {
  if (v === undefined) return "–";
  const n = Number(formatUnits(v, 18));
  if (n >= 1e9) return `${(n / 1e9).toFixed(digits)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(digits)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(digits)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: digits });
}

export function fmtEth(v?: bigint, digits = 6) {
  if (v === undefined) return "–";
  const n = Number(formatEther(v));
  if (n === 0) return "0";
  if (n < 10 ** -digits) return `<${10 ** -digits}`;
  return n.toLocaleString(undefined, { maximumFractionDigits: digits });
}

/** USDC base units (6 decimals) to text. Small charges keep every digit, so a line never reads as zero. */
export function fmtCredit(v?: bigint | string, min = 2) {
  if (v === undefined) return "–";
  const b = BigInt(v), neg = b < 0n, a = neg ? -b : b;
  const s = formatUnits(a, 6);
  const [w, f = ""] = s.split(".");
  const frac = f.padEnd(min, "0");
  return `${neg ? "-" : ""}${Number(w).toLocaleString("en-US")}${frac ? `.${frac}` : ""}`;
}

export function shortAddr(a?: string) {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "–";
}

/** Human-readable wallet and revert messages. */
export function friendlyError(e: unknown): string {
  const msg = (e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? String(e);
  const map: Record<string, string> = {
    ERC20InsufficientBalance: "Not enough of the token in this wallet.",
    "exceeds balance": "Not enough of the token in this wallet.",
    InsufficientFunds: "Not enough of the token in this wallet.",
    "insufficient funds": "Not enough OKB to pay the network fee.",
    "User rejected": "Rejected in wallet.",
  };
  for (const k of Object.keys(map)) if (msg.includes(k)) return map[k];
  return msg.split("\n")[0].slice(0, 180);
}
