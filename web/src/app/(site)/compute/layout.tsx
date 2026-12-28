import type { Metadata } from "next";

export const metadata: Metadata = { title: "GPU Cloud", description: "Live GPU prices and stock, checked templates for rendering, image and video generation and model training, and how a session is billed and ended." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
