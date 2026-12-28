import { AppShell } from "@/components/app/AppShell";
import { Wordmark } from "@/components/Wordmark";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell brand={<Wordmark />}>{children}</AppShell>;
}
