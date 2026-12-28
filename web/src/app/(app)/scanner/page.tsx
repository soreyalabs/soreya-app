import type { Metadata } from "next";
import { Suspense } from "react";
import { ScannerView } from "@/components/intel/ScannerView";

export const metadata: Metadata = {
  title: "Token Scanner",
  description: "Inspect any X Layer token: supply, holder distribution, AMM liquidity and contract signals, read from public RPC and the chain's indexer, each labelled by source.",
};

export default function ScannerPage() {
  return (
    <Suspense fallback={<div className="wrap page" />}>
      <ScannerView />
    </Suspense>
  );
}
