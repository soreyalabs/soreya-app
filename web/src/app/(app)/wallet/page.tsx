import type { Metadata } from "next";
import { Suspense } from "react";
import { WalletView } from "@/components/intel/WalletView";

export const metadata: Metadata = {
  title: "Wallet Intelligence",
  description: "Read any X Layer address: OKB and token balances, transaction history, activity patterns and counterparties, from public RPC and the chain's indexer.",
};

export default function WalletPage() {
  return (
    <Suspense fallback={<div className="wrap page" />}>
      <WalletView />
    </Suspense>
  );
}
