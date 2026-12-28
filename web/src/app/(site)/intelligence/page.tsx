"use client";

import { Intelligence } from "@/components/home/Intelligence";
import { Split } from "@/components/Split";
import { Facts, Opener, Page } from "@/components/v2/parts";
import { activeChain } from "@/lib/config";

export default function IntelligencePage() {
  return (
    <Page>
      <Opener id="intelligence" title={"Read the chain.\n~See the working."}>
        <p>Five instruments for tokens, wallets and transactions. They are open to anyone, need no deposit, and mark where each number came from.</p>
      </Opener>
      <Intelligence />
      <section className="slab" aria-labelledby="rules">
        <div className="wrap duo">
          <div>
            <Split id="rules" className="statement" text={"Four things\n~they won't do."} />
          </div>
          <Facts
            rows={[
              ["Score risk", "No grades and no safe or unsafe verdicts. You get the readings."],
              ["Guess a price", "If a figure isn't in the reading, the answer says it isn't available."],
              ["Fill gaps", "A source that fails is shown as failed, never replaced with an estimate."],
              ["Touch your keys", "The server has none. A plan is unsigned until your own wallet signs it."],
            ]}
          />
        </div>
      </section>
      <section className="wrap section">
        <p className="plain">
          All five read {activeChain.name}. The Onchain Agent prepares two actions: depositing USDC, and revoking a token approval.
        </p>
      </section>
    </Page>
  );
}
