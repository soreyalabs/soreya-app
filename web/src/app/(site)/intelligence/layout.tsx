import type { Metadata } from "next";

export const metadata: Metadata = { title: "Intelligence", description: "Five open instruments for tokens, wallets and transactions on X Layer." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
