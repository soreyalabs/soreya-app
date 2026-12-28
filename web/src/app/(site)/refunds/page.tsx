import type { Metadata } from "next";
import { Legal } from "@/components/Legal";
import { REFUND_DAYS } from "@/lib/legal";

export const metadata: Metadata = { title: "Refund Policy", description: "How to get unused Compute Credits back in USDC." };

export default function Refunds() {
  return (
    <Legal title="Refund Policy." intro="Credit you haven't used is yours to take back.">
      {() => (
        <>
          <h2>What you get back</h2>
          <ul>
            <li>Any unused credit, in full or in part, at any time and for any reason. 1 dollar of credit is 1 USDC.</li>
            <li>We charge no fee and pay the network fee.</li>
            <li>Credit already spent on answers isn&apos;t refunded. If an answer failed before giving you anything, it isn&apos;t charged.</li>
            <li>If you think a charge is wrong, write to us with its date. If it is, we give the credit back.</li>
          </ul>

          <h2>How to ask</h2>
          <ul>
            <li>Sign in on the Credits page, enter an amount and choose Request refund. The amount is set aside at once.</li>
            <li>We pay it in USDC on X Layer within {REFUND_DAYS} days. A person approves each payment, so it isn&apos;t instant.</li>
            <li>You can cancel until we start paying.</li>
          </ul>

          <h2>Where it goes</h2>
          <ul>
            <li>Only to the wallet that made the deposit. If you lost that wallet, write to us before asking for a refund.</li>
            <li>Refunds stay open while deposits are closed.</li>
            <li>If the law or a freeze by Circle stops a payment, we tell you and pay when we can.</li>
          </ul>
        </>
      )}
    </Legal>
  );
}
