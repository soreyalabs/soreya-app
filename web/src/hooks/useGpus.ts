"use client";

import { useQuery } from "@tanstack/react-query";
import type { GpuFeed } from "@/lib/compute";

/** Live provider catalogue, through our own route so the browser never talks to the provider. */
export function useGpus() {
  return useQuery<GpuFeed>({
    queryKey: ["gpus"],
    staleTime: 45_000,
    refetchInterval: 60_000,
    retry: 1,
    queryFn: async () => {
      const r = await fetch("/api/compute/gpus");
      if (!r.ok) throw new Error("no feed");
      return r.json();
    },
  });
}
