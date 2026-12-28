import type { Metadata } from "next";
import { CreditsPage } from "@/components/v2/Credits";

export const metadata: Metadata = { title: "Credits", description: "Your USDC balance, deposits, refunds and ledger." };

export default function Page() {
  return <CreditsPage />;
}
