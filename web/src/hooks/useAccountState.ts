"use client";

import { useEffect, useState } from "react";
import { useAccount, useReadContracts } from "wagmi";
import { erc20Abi, zeroAddress, type Address } from "viem";
import { activeChain, TOKEN_ADDRESS, TOKEN_CONFIGURED } from "@/lib/config";
import { payOn } from "@/lib/v2";
export { payOn };

/** True after the first client render, so wallet-dependent UI matches between server and client. */
export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

/** useAccount, but reports "disconnected" until mounted so server and first client render match. */
export function useClientAccount() {
  const acct = useAccount();
  const mounted = useMounted();
  return mounted ? acct : { ...acct, address: undefined, isConnected: false, chainId: undefined };
}


/** Token balances read live: SORE, its supply, and the payment asset on the active network, if it has one. */
export function useTokens(address?: Address) {
  const usdc = payOn(activeChain.id);
  // Until $SORE is on this network its reads go to the zero address and fail alone; USDC still loads.
  const sore = TOKEN_CONFIGURED ? TOKEN_ADDRESS : zeroAddress, who = address ?? zeroAddress;
  const { data, refetch } = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: sore, abi: erc20Abi, functionName: "totalSupply" },
      { address: sore, abi: erc20Abi, functionName: "balanceOf", args: [who] },
      { address: usdc ?? zeroAddress, abi: erc20Abi, functionName: "balanceOf", args: [who] },
    ],
    query: { enabled: TOKEN_CONFIGURED || !!address, refetchInterval: 8_000 },
  });
  return {
    refetch,
    supply: data?.[0]?.result as bigint | undefined,
    sore: address ? (data?.[1]?.result as bigint | undefined) : undefined,
    usdc: address && usdc ? (data?.[2]?.result as bigint | undefined) : undefined,
  };
}
