import type { Metadata } from "next";
import { Legal } from "@/components/Legal";

export const metadata: Metadata = { title: "Privacy Policy", description: "What SOREYA stores, why, for how long and who else sees it." };

export default function Privacy() {
  return (
    <Legal title="Privacy Policy." intro="What SOREYA stores, why, for how long and who else sees it.">
      {(o) => (
        <>
          <h2>What we store</h2>
          <ul>
            <li>
              <strong>If you sign in:</strong> your wallet address, and a session that ends after 7 days or when you sign out. One cookie keeps you signed in. There are no advertising or tracking cookies.
            </li>
            <li>
              <strong>If you pay:</strong> deposits, charges, refunds and transaction hashes. For each paid answer we keep the model, time, token counts and cost, not the text. We keep these records while your account exists and for as long as the law requires.
            </li>
            <li>
              <strong>If you use the free AI tools:</strong> a scrambled form of your network address and how much you used, for two days, to share the limits fairly.
            </li>
            <li>
              <strong>If you look up a token or wallet:</strong> that public address and its public transfers, not linked to you.
            </li>
            <li>
              <strong>If something breaks:</strong> the error, the page and the time, in our host&apos;s logs.
            </li>
          </ul>

          <h2>What stays in your browser</h2>
          <p>Conversations, recent searches and a deposit waiting to confirm are kept in your browser. Clear the site&apos;s data to delete them.</p>

          <h2>Why we use it</h2>
          <p>To run the service you asked for, keep correct payment records, stop abuse and follow the law. We don&apos;t sell data, show ads or train AI on it. We use the country of your network address to decide where AI answers and payments are offered.</p>

          <h2>Who else sees it</h2>
          <ul>
            <li>Anthropic gets what you type to the AI tools and the chain data they read, to write the answer. Don&apos;t type anything secret.</li>
            <li>Vercel hosts the site and handles your network address. Neon hosts the database.</li>
            <li>Your browser and wallet talk to X Layer&apos;s network directly, so its operators see your network address.</li>
            <li>Transfers on X Layer are public and permanent. Nobody can delete them.</li>
          </ul>
          <p>Some of these companies work in the United States and other countries, so your data can leave {o.country}.</p>

          <h2>Your choices</h2>
          <p>
            Write to us to see, correct or delete your data, or to object to how we use it. We answer within the time the law sets, and may ask you to sign a message to prove the wallet is yours. We keep payment records the law makes us keep. If a leak affects you, we tell you.
          </p>
        </>
      )}
    </Legal>
  );
}
