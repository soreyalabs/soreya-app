import "server-only";
import { createPublicClient, erc20Abi, getAddress, http, isAddress, type Address } from "viem";
import { activeChain, isMainnet } from "@/lib/config";
import { PAY, payOn } from "@/lib/v2";
import { dbConfigured } from "../db";

/** X Layer only: 1952 testnet, 196 mainnet. Nothing else can ever be configured. */
export const payAddress: Address | null = payOn(activeChain.id) ?? null;
export const isTestnet = !isMainnet;
const env = (k: string) => process.env[k]?.trim() || "";
const int = (k: string, d: number) => (Number.isFinite(Number(env(k))) && env(k) !== "" && Number(env(k)) >= 0 ? Number(env(k)) : d);

export const depositAddress = (): Address | null => (isAddress(env("DEPOSIT_ADDRESS")) ? getAddress(env("DEPOSIT_ADDRESS")) : null);
/** X Layer makes a block a second. Mainnet deposits also wait for finality, about 1,000 blocks behind the head. */
export const confirmations = () => BigInt(Math.max(1, int("DEPOSIT_CONFIRMATIONS", isTestnet ? 100 : 1000)));
/** Transfers mined before this block are never credited. */
export const depositStartBlock = () => BigInt(Math.floor(int("DEPOSIT_START_BLOCK", 0)));
/** X Layer's heads when SOREYA moved here. An earlier start block is a leftover from another chain and keeps deposits closed. */
const OPENED = BigInt(isMainnet ? 79_680_000 : 49_990_000);
export const markupBps = () => BigInt(int("MARKUP_BPS", 0));
/** GPU rentals can carry their own markup. Runpod bills from creation, the renter from when the machine answers, so 0 loses money. */
export const rentalMarkupBps = () => BigInt(int("RENTAL_MARKUP_BPS", int("MARKUP_BPS", 0)));
export const usdLimit = (k: string, d: number) => BigInt(Math.round(int(k, d) * 1_000_000));

export const chainClient = () => createPublicClient({ chain: activeChain, transport: http(process.env.NEXT_PUBLIC_RPC_URL || activeChain.rpcUrls.default.http[0], { retryCount: 2, timeout: 15_000 }) });

let decimalsOk: boolean | null = null;
/** The token must really be six-decimal USDC on the chain we are on before any deposit is read. */
export async function tokenVerified(): Promise<boolean> {
  if (decimalsOk) return true;
  if (!payAddress) return false;
  try {
    const c = chainClient();
    const [id, dec, sym] = await Promise.all([c.getChainId(), c.readContract({ address: payAddress, abi: erc20Abi, functionName: "decimals" }), c.readContract({ address: payAddress, abi: erc20Abi, functionName: "symbol" })]);
    decimalsOk = id === activeChain.id && dec === PAY.decimals && sym === PAY.symbol;
    return decimalsOk;
  } catch {
    return false;
  }
}

type Who = { wallet?: string; noPay?: boolean };
/**
 * Why a feature is closed, in words that are safe to show anyone. Empty means open. PAYMENTS_TEST_WALLET, once
 * signed in, needs no approval: that is the controlled test on the live site while everyone else stays closed. `noPay` is a visitor
 * from a place payments aren't offered.
 */
export function depositBlocks(who: Who = {}): string[] {
  const out: string[] = [];
  const testing = !!who.wallet && who.wallet.toLowerCase() === env("PAYMENTS_TEST_WALLET").toLowerCase();
  if (who.noPay && !testing) out.push("USDC payments aren't offered where you are.");
  if (!dbConfigured()) out.push("The credit ledger isn't connected.");
  if (!payAddress) out.push("USDC isn't available on this network.");
  if (!depositAddress()) out.push("No deposit address is set.");
  // The approval names the chain it was given for, so one given for another network never opens this one.
  if (!testing && env("PAYMENTS_APPROVED_CHAIN_ID") !== String(activeChain.id)) out.push("Payments haven't been approved on this network.");
  // The testnet deposit wallet must never carry over: mainnet needs its address typed a second time, on purpose.
  if (isMainnet && depositAddress() && env("DEPOSIT_ADDRESS_CONFIRMED").toLowerCase() !== depositAddress()!.toLowerCase()) out.push("The mainnet deposit address hasn't been confirmed.");
  if (depositStartBlock() < OPENED) out.push("The block deposits are counted from isn't set for this network.");
  return out;
}
export function inferenceBlocks(who: Who = {}): string[] {
  const out = depositBlocks(who);
  if (!process.env.ANTHROPIC_API_KEY) out.push("The AI provider isn't connected.");
  if (env("PAID_INFERENCE_DISABLED") === "1") out.push("Paid answers are paused.");
  // Test USDC has no value and a real answer costs real money, so the operator must opt in to that.
  if (isTestnet && env("PAID_ON_TESTNET") !== "yes") out.push("Paid answers aren't enabled for test credits.");
  return out;
}
