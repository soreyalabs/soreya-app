import type { Metadata } from "next";

export const metadata: Metadata = { title: "Models", description: "What each model request costs, and the Claude models already answering inside SOREYA." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
