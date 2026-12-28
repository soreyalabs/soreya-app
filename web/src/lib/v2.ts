import type { Address } from "viem";

/**
 * The only deposit asset: Circle's own USDC on X Layer, from Circle's contract list, read on-chain
 * (symbol USDC, 6 decimals). The bridged USDC.e also found there is a different token and is never credited.
 */
export const PAY = {
  symbol: "USDC",
  mainnet: "0xB6CEceAB302E2E4948951eE7843FC24E92933061" as Address,
  testnet: "0xDec90b78111Ba2fc6FC6d84d8B9ec159A2d4b9B3" as Address,
  decimals: 6,
};
export const payOn = (chainId: number): Address | undefined => (chainId === 196 ? PAY.mainnet : chainId === 1952 ? PAY.testnet : undefined);

export type Part = { id: "compute" | "models" | "intelligence"; name: string; href: string; state: string; live: boolean };
/** The one place that says what is open. Every page reads it. */
export const PARTS: Part[] = [
  { id: "compute", name: "GPU Cloud", href: "/compute", state: "Live prices. Renting is gated", live: false },
  { id: "models", name: "Models", href: "/models", state: "Free in the tools. Paid answers wait for deposits", live: true },
  { id: "intelligence", name: "Intelligence", href: "/intelligence", state: "Open", live: true },
];
export const part = (id: Part["id"]) => PARTS.find((p) => p.id === id)!;
