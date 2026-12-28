"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { isAddress, type Address } from "viem";
import { activeChain } from "@/lib/config";
import { findLiquidity, intelContext, probeContract, readActivity, readHoldings, readHolders, readTokenIdentity, readTransfers, readWalletProfile } from "@/lib/intel";

const opts = { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } as const;

/** Token Scanner: each section loads on its own so the page fills progressively. */
export function useTokenScan(token?: string) {
  const a = token && isAddress(token) ? (token as Address) : undefined;
  const c = intelContext();
  const identity = useQuery({ queryKey: ["intel", "token", a], queryFn: () => readTokenIdentity(c, a!), enabled: !!a, ...opts });
  const id = identity.data;
  const contract = useQuery({ queryKey: ["intel", "probe", a, id?.block.toString()], queryFn: () => probeContract(c, id!), enabled: !!id?.isContract, ...opts });
  const holders = useQuery({ queryKey: ["intel", "holders", a, id?.block.toString()], queryFn: () => readHolders(c, id!), enabled: !!id?.isErc20, ...opts });
  const liquidity = useQuery({ queryKey: ["intel", "liq", a, id?.block.toString()], queryFn: () => findLiquidity(c, id!, holders.data!.holders), enabled: !!id && !!holders.data, ...opts });
  const transfers = useQuery({ queryKey: ["intel", "transfers", a], queryFn: () => readTransfers(c, a!), enabled: !!id?.isErc20, ...opts });
  return { address: a, identity, contract, holders, liquidity, transfers };
}

export function useWalletIntel(address?: string) {
  const a = address && isAddress(address) ? (address as Address) : undefined;
  const c = intelContext();
  const profile = useQuery({ queryKey: ["intel", "wallet", a], queryFn: () => readWalletProfile(c, a!), enabled: !!a, ...opts });
  const p = profile.data;
  const holdings = useQuery({ queryKey: ["intel", "holdings", a, p?.block.toString()], queryFn: () => readHoldings(c, p!.address, p!.block), enabled: !!p, ...opts });
  const activity = useQuery({ queryKey: ["intel", "activity", a], queryFn: () => readActivity(c, a!), enabled: !!a, ...opts });
  return { address: a, profile, holdings, activity };
}

export type IndexCoverage = { from: string | null; to: string | null; complete: boolean; capped: boolean; percent: number; note: string };

/**
 * Keeps SOREYA's indexer working on this token or wallet while the page is open, about 20 s per round, and refreshes
 * the sections it feeds. Stops when history is complete or capped, when the page closes, or after about ten minutes.
 */
export function useIndexing(kind: "token" | "wallet", address?: string) {
  const qc = useQueryClient();
  const [cov, setCov] = useState<IndexCoverage | null>(null);
  const a = address && isAddress(address) ? address.toLowerCase() : undefined;
  useEffect(() => {
    setCov(null);
    if (!a) return;
    let stop = false;
    (async () => {
      for (let round = 0; round < 30 && !stop; round++) {
        const r = (await fetch("/api/indexer/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, address: a }) })
          .then((x) => (x.ok ? x.json() : null))
          .catch(() => null)) as IndexCoverage | null;
        if (stop || !r) return;
        setCov(r);
        const done = r.complete || r.capped;
        const k = (q: string) => qc.invalidateQueries({ predicate: (x) => x.queryKey[0] === "intel" && x.queryKey[1] === q && String(x.queryKey[2]).toLowerCase() === a });
        if (kind === "token") await Promise.all([k("transfers"), ...(done ? [k("token"), k("holders")] : [])]);
        else await Promise.all([k("activity"), k("holdings"), ...(done ? [k("wallet")] : [])]);
        if (done) return;
        if (r.from === null) await new Promise((res) => setTimeout(res, 5000)); // the indexer was busy; try again shortly
      }
    })();
    return () => {
      stop = true;
    };
  }, [kind, a, qc]);
  return cov;
}

/** Recently inspected addresses, per viewer (a convenience only; safe when storage is blocked). */
export function useRecent(kind: "token" | "wallet") {
  const key = `soreya.intel.recent.${kind}.${activeChain.id}`;
  const [list, setList] = useState<{ address: string; label: string }[]>([]);
  useEffect(() => {
    try {
      setList(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      setList([]);
    }
  }, [key]);
  const push = (address: string, label: string) => {
    setList((cur) => {
      const next = [{ address, label }, ...cur.filter((x) => x.address.toLowerCase() !== address.toLowerCase())].slice(0, 6);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {}
      return next;
    });
  };
  return { list, push };
}
