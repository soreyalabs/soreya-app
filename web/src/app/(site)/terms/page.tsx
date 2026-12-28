import type { Metadata } from "next";
import Link from "next/link";
import { Legal } from "@/components/Legal";
import { AI_NOTICE } from "@/lib/models";

export const metadata: Metadata = { title: "Terms of Service", description: "The rules for using SOREYA and Compute Credits." };

export default function Terms() {
  return (
    <Legal title="Terms of Service." intro="The rules for using SOREYA. By using it you agree to them.">
      {(o) => (
        <>
          <h2>Who can use it</h2>
          <ul>
            <li>You must be at least 18.</li>
            <li>AI answers aren&apos;t available in places the model provider doesn&apos;t support.</li>
            <li>USDC payments aren&apos;t offered in Indonesia, or to anyone under sanctions or living where paying this way is against the law.</li>
          </ul>

          <h2>AI answers</h2>
          <ul>
            <li>{AI_NOTICE} They come from Anthropic&apos;s Claude models.</li>
            <li>Nothing here is financial, legal or medical advice.</li>
            <li>
              Follow Anthropic&apos;s{" "}
              <a href="https://www.anthropic.com/legal/aup" target="_blank" rel="noreferrer">
                Usage Policy
              </a>
              . Don&apos;t resell access, get around limits, or use answers to break the law or harm people.
            </li>
          </ul>

          <h2>Compute Credits</h2>
          <ul>
            <li>Credit is a prepaid balance in US dollars for SOREYA&apos;s own services. You add it by sending USDC on X Layer from the wallet you signed in with, and 1 USDC is 1 dollar of credit.</li>
            <li>It earns nothing, can&apos;t be moved to another person and isn&apos;t an investment or a wallet. It doesn&apos;t expire.</li>
            <li>Before each paid answer you see the most it can cost. You are charged for the tokens it used at the listed price, and every charge is a line in your ledger.</li>
            <li>
              Unused credit is refundable. The <Link href="/refunds">Refund Policy</Link> is part of these Terms.
            </li>
            <li>Send only USDC on X Layer, from your own wallet, to the address shown while deposits are open. We may not be able to recover anything else.</li>
          </ul>

          <h2>Your wallet</h2>
          <p>You control your wallet and approve every transaction in it. We never ask for a private key or recovery phrase, and we can&apos;t reverse a transfer on the blockchain.</p>

          <h2>If something goes wrong</h2>
          <ul>
            <li>SOREYA depends on X Layer, Circle, Anthropic and its hosts, so it can be slow, wrong or down. Circle can freeze USDC.</li>
            <li>If we charge you by mistake, we give the credit back.</li>
            <li>We can suspend an account that breaks these Terms or the law. Its unused credit stays refundable unless the law stops us.</li>
            <li>Nothing in these Terms takes away rights the law gives you.</li>
          </ul>

          <h2>Changes and law</h2>
          <p>
            New versions are posted here with their date and apply to what you do after it. Credit you already hold stays refundable under the terms you bought it on. The law of {o.country} applies, along with any consumer protection you have where you live. Write to us first about a dispute, so
            we can try to settle it.
          </p>
        </>
      )}
    </Legal>
  );
}
