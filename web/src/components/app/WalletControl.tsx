"use client";

import { useEffect, useRef, useState } from "react";
import { useBalance, useDisconnect, useSwitchChain } from "wagmi";
import { activeChain, explorerAddress } from "@/lib/config";
import { fmtEth, fmtSore, fmtCredit, shortAddr } from "@/lib/format";
import { useClientAccount, useMounted, useTokens } from "@/hooks/useAccountState";
import { ConnectButton } from "@/components/Wallet";

/** Workspace wallet state: connect, wrong network, or a details menu. Disconnecting is never a single stray click. */
export function WalletControl() {
  const { address, isConnected, chainId, connector } = useClientAccount();
  const { disconnect } = useDisconnect();
  const mounted = useMounted();
  const w = useTokens(address);
  const { data: eth } = useBalance({ address });
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      btn.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!mounted || !isConnected || chainId !== activeChain.id) return <ConnectButton />;

  const ex = address ? explorerAddress(address) : undefined;
  return (
    <div className="wctl" ref={root}>
      <button ref={btn} className="wctl__btn" aria-expanded={open} aria-controls="wallet-menu" aria-label={`Wallet ${address}, details`} onClick={() => setOpen((o) => !o)}>
        <span className="dot dot--live" aria-hidden />
        <span className="mono">{shortAddr(address)}</span>
        <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden>
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
      {open && (
        <div id="wallet-menu" className="wctl__menu">
          <p className="mono wctl__addr">{address}</p>
          <dl className="kv">
            <dt>SORE</dt>
            <dd>{fmtSore(w.sore)}</dd>
            <dt>USDC</dt>
            <dd>{fmtCredit(w.usdc)}</dd>
            <dt>OKB for gas</dt>
            <dd>{fmtEth(eth?.value, 5)}</dd>
            <dt>Network</dt>
            <dd>{activeChain.name}</dd>
            {connector && (
              <>
                <dt>Wallet</dt>
                <dd>{connector.name}</dd>
              </>
            )}
          </dl>
          <div className="wctl__acts">
            <button
              className="btn btn--sm"
              onClick={() =>
                navigator.clipboard?.writeText(address ?? "").then(
                  () => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1400);
                  },
                  () => {},
                )
              }
            >
              {copied ? "Copied" : "Copy address"}
            </button>
            {ex && (
              <a className="btn btn--sm" href={ex} target="_blank" rel="noreferrer">
                Explorer
              </a>
            )}
            <button
              className="btn btn--sm btn--danger"
              onClick={() => {
                setOpen(false);
                disconnect();
              }}
            >
              Disconnect
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Shown across the workspace while the wallet is on another chain. Reading keeps working; signing does not. */
export function NetworkBanner() {
  const { isConnected, chainId } = useClientAccount();
  const { switchChain, isPending } = useSwitchChain();
  if (!isConnected || chainId === activeChain.id) return null;
  return (
    <div className="netban" role="alert">
      <p>
        Your wallet is on chain {chainId}. On-chain data still loads, but signing needs {activeChain.name} ({activeChain.id}).
      </p>
      <button className="btn btn--sm" disabled={isPending} onClick={() => switchChain({ chainId: activeChain.id })}>
        {isPending ? "Switching" : "Switch network"}
      </button>
    </div>
  );
}
