"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getAddress } from "viem";
import { createSiweMessage } from "viem/siwe";
import { useSignMessage } from "wagmi";
import { activeChain } from "@/lib/config";
import { friendlyError } from "@/lib/format";
import { useClientAccount } from "./useAccountState";

export type Entry = { id: string; kind: "deposit" | "inference" | "gpu" | "refund" | "adjustment"; amount: string; after: string; meta: Record<string, unknown>; at: string };
export type Credits = {
  network: { id: number; name: string; testnet: boolean };
  token: { address: `0x${string}` | null; decimals: number };
  deposits: { open: boolean; blocks: string[]; address: `0x${string}` | null; confirmations: number };
  inference: { open: boolean; blocks: string[]; markupBps: number };
  ledger: boolean;
  account: null | { wallet: string; balance: string; held: string; available: string; entries: Entry[]; refunds: { id: string; amount: string; status: string; at: string }[] };
};

export async function api<T>(path: string, body?: object, method = body ? "POST" : "GET"): Promise<T> {
  const r = await fetch(path, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin" });
  const j = await r.json().catch(() => null);
  if (!r.ok && !(j && "state" in j)) throw new Error(j?.error?.message ?? "The server didn't answer.");
  return j as T;
}

/** Refreshed on a timer only while a balance can change: something is open, or credit is on hold. */
export function useCredits(every = 20_000) {
  return useQuery<Credits>({ queryKey: ["credits"], queryFn: () => api<Credits>("/api/credits"), refetchInterval: (q) => { const d = q.state.data; return !d || d.deposits.open || d.inference.open || (d.account && d.account.held !== "0") ? every : false; }, staleTime: 3_000, retry: 1 });
}

/** Proves wallet ownership with a signed message. It moves nothing and approves nothing. */
export function useSignIn() {
  const { address } = useClientAccount();
  const { signMessageAsync } = useSignMessage();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const signIn = async () => {
    if (!address) return;
    setBusy(true);
    setError("");
    try {
      const { nonce } = await api<{ nonce: string }>("/api/auth");
      const message = createSiweMessage({ address: getAddress(address), chainId: activeChain.id, domain: location.host, uri: location.origin, version: "1", nonce, statement: "Sign in to SOREYA. This does not move funds or grant any approval.", expirationTime: new Date(Date.now() + 10 * 60_000) });
      const signature = await signMessageAsync({ message });
      await api("/api/auth", { message, signature });
      await qc.invalidateQueries({ queryKey: ["credits"] });
      await qc.invalidateQueries({ queryKey: ["rentals"] });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
    await api("/api/auth", undefined, "DELETE").catch(() => {});
    await qc.invalidateQueries({ queryKey: ["credits"] });
    await qc.invalidateQueries({ queryKey: ["rentals"] });
  };
  return { signIn, signOut, busy, error };
}

/** The signed-in account, only while it matches the connected wallet. */
export function useMyCredits() {
  const { address } = useClientAccount();
  const q = useCredits();
  const a = q.data?.account;
  const mine = !!a && !!address && a.wallet === address.toLowerCase();
  return { ...q, me: mine ? a : null, other: !!a && !!address && !mine };
}
