/** One GPU type as the provider lists it. Prices are USD per GPU hour; null means the provider doesn't offer that cloud. */
export type GpuType = { id: string; name: string; maker: string; memoryGb: number; secure: number | null; community: number | null; now: number | null; stock: string | null };
export type GpuFeed = { at: number; provider: "Runpod"; gpus: GpuType[] };

export const bestPrice = (g: GpuType) => g.now ?? (g.secure !== null && g.community !== null ? Math.min(g.secure, g.community) : (g.secure ?? g.community));
export const inStock = (g: GpuType) => g.now !== null;
export const usd = (n: number, digits = 2) => `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
