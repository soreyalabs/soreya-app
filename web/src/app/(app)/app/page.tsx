import type { Metadata } from "next";
import { AppOverview } from "@/components/v2/AppPages";

export const metadata: Metadata = { title: "App", description: "Live GPUs, models and on-chain instruments in one workspace." };

export default function Page() {
  return <AppOverview />;
}
