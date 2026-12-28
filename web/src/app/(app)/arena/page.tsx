import type { Metadata } from "next";
import { Suspense } from "react";
import { ArenaView } from "@/components/arena/ArenaView";

export const metadata: Metadata = {
  title: "Model Arena",
  description: "Claude Sonnet 5.5 and Claude Haiku 5.5 answer the same question on the same verified X Layer report, side by side, with measured latency and real token usage.",
};

export default function ArenaPage() {
  return (
    <Suspense fallback={<div className="wrap page" />}>
      <ArenaView />
    </Suspense>
  );
}
