import type { Metadata } from "next";
import { AgentView } from "@/components/agent/AgentView";

export const metadata: Metadata = {
  title: "Onchain Agent",
  description: "Read balances and approvals, prepare a USDC deposit or revoke an approval. Plans are verified, and your wallet signs.",
};

export default function AgentPage() {
  return <AgentView />;
}
