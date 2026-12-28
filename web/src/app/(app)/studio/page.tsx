import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioView } from "@/components/studio/StudioView";

export const metadata: Metadata = {
  title: "AI Studio",
  description: "Ask about any X Layer token or wallet. Answers are grounded in on-chain reads and cite every source; unavailable metrics are named, never estimated.",
};

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="wrap page" />}>
      <StudioView />
    </Suspense>
  );
}
