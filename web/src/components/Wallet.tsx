"use client";

import { useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { activeChain } from "@/lib/config";
import { shortAddr } from "@/lib/format";
import { useClientAccount, useMounted } from "@/hooks/useAccountState";

export function ConnectButton() {
  const { address, isConnected, chainId } = useClientAccount();
  const { connect, connectors, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const mounted = useMounted();

  if (!mounted)
    return (
      <button className="btn btn--sm" disabled>
        Connect wallet
      </button>
    );

  if (isConnected && chainId !== activeChain.id) {
    return (
      <button className="btn btn--sm" disabled={switching} onClick={() => switchChain({ chainId: activeChain.id })}>
        <span className="dot dot--warn" aria-hidden />
        {switching ? "Switching" : `Switch to ${activeChain.name}`}
      </button>
    );
  }
  if (isConnected) {
    return (
      <button className="btn btn--sm mono" onClick={() => disconnect()} aria-label={`Connected as ${address}. Disconnect`} title="Disconnect">
        <span className="dot dot--live" aria-hidden />
        {shortAddr(address)}
      </button>
    );
  }
  const injected = connectors[0];
  return (
    <div className="row connect" style={{ gap: 6 }}>
      <button className="btn btn--sm btn--primary" disabled={isPending || !injected} onClick={() => connect({ connector: injected, chainId: activeChain.id })}>
        {isPending ? "Connecting" : "Connect wallet"}
      </button>
      {error && (
        <span role="alert" className="connect__err">
          {error.message.includes("Provider not found")
            ? "No browser wallet found. Install a wallet extension such as MetaMask, then reload."
            : error.message.includes("rejected")
              ? "Connection request was rejected in your wallet."
              : "Couldn't connect to your wallet. Try again."}
        </span>
      )}
    </div>
  );
}
