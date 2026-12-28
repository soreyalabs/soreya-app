import { isMainnet } from "@/lib/config";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { Wordmark } from "@/components/Wordmark";
import { Footer } from "@/components/footer/Footer";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="disclosure" role="note">
        <div className="wrap">
          <strong>{isMainnet ? "Preview." : "Testnet preview."}</strong>
          <span>Some parts are closed and say what they are waiting for. No reward is promised.</span>
          <Link href="/docs#risks">Read the risks</Link>
        </div>
      </div>
      <Nav brand={<Wordmark />} />
      <main id="main" className="main">
        {children}
      </main>
      <Footer />
    </>
  );
}
