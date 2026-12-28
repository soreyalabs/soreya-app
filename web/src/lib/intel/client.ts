import { createPublicClient, http, type Abi, type Address, type PublicClient } from "viem";
import { activeChain } from "@/lib/config";

/**
 * Data context for the intel modules: one public RPC client and an optional Blockscout v2 base URL.
 * Pass a different context to point the same functions at another network or run them server-side.
 */
export type IntelContext = { client: PublicClient; indexer?: string; chainId: number; explorer?: string };

const MULTICALL3 = (process.env.NEXT_PUBLIC_MULTICALL3 ?? "0xcA11bde05977b3631167028862bE2a173976CA11") as Address;

function defaultIndexer() {
  if (process.env.NEXT_PUBLIC_INDEXER_API) return process.env.NEXT_PUBLIC_INDEXER_API.replace(/\/$/, "");
  // SOREYA's own index of Transfer logs (/api/indexer), built from public RPC. X Layer's explorer API needs a key.
  if (typeof window !== "undefined") return `${window.location.origin}/api/indexer/v2`;
  const self = process.env.INDEXER_SELF_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : `http://localhost:${process.env.PORT ?? 3000}`);
  return `${self.replace(/\/$/, "")}/api/indexer/v2`;
}

let ctx: IntelContext | undefined;
export function intelContext(): IntelContext {
  if (ctx) return ctx;
  const rpc = process.env.NEXT_PUBLIC_RPC_URL || activeChain.rpcUrls.default.http[0];
  const client = createPublicClient({
    chain: { ...activeChain, contracts: { multicall3: { address: MULTICALL3 } } },
    transport: http(rpc, { batch: { batchSize: 10, wait: 16 }, retryCount: 2, timeout: 20_000 }),
  }) as PublicClient;
  ctx = { client, indexer: defaultIndexer(), chainId: activeChain.id, explorer: activeChain.blockExplorers?.default.url };
  return ctx;
}

export type Call = { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] };
export type CallResult = { ok: true; value: unknown } | { ok: false };

/**
 * Batched reads that never throw: Multicall3 when available, otherwise one eth_call each
 * (still JSON-RPC batched). A failed call is reported as { ok: false }, never as a default value.
 */
export async function multiRead(c: IntelContext, calls: Call[], blockNumber?: bigint): Promise<CallResult[]> {
  if (calls.length === 0) return [];
  try {
    const res = (await c.client.multicall({ contracts: calls as never, allowFailure: true, blockNumber })) as { status: string; result?: unknown }[];
    return res.map((r) => (r.status === "success" ? { ok: true, value: r.result } : { ok: false }));
  } catch {
    return Promise.all(
      calls.map((x) =>
        c.client
          .readContract({ ...x, blockNumber } as never)
          .then((value) => ({ ok: true as const, value }))
          .catch(() => ({ ok: false as const })),
      ),
    );
  }
}

export const val = <T>(r: CallResult | undefined): T | undefined => (r && r.ok ? (r.value as T) : undefined);
