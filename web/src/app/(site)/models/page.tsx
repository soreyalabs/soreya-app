"use client";

import Link from "next/link";
import { Split } from "@/components/Split";
import { Facts, Head, Opener, Page } from "@/components/v2/parts";
import { TokenMeter } from "@/components/v2/TokenMeter";
import { useTokenScan } from "@/hooks/useIntel";
import { TOKEN_ADDRESS, TOKEN_CONFIGURED } from "@/lib/config";
import { fmtAmount, has } from "@/lib/intel";

export default function ModelsPage() {
  const s = useTokenScan(TOKEN_ADDRESS);
  const supply = s.identity.data && has(s.identity.data.totalSupply) ? fmtAmount(s.identity.data.totalSupply.value, 18, 0) : null;
  return (
    <Page>
      <Opener id="models" title={"Ask.\n~Pay for that answer."}>
        <p>Claude answers inside SOREYA. The tools are free within daily limits. The paid console charges each request for the tokens it used, from the same USDC balance as everything else.</p>
      </Opener>
      <section className="wrap" aria-labelledby="meter">
        <Head id="meter" title={"What one request costs."}>
          Move the faders. The bars share one scale, so the gap between models is the real gap in price.
        </Head>
        <TokenMeter />
      </section>
      <section className="slab" aria-labelledby="ground">
        <div className="wrap duo">
          <div>
            <Split id="ground" className="statement" text={"An answer is worth\n~what it can show."} />
            <p className="plain">
              Inside SOREYA a model is handed readings from the chain and has to cite them. {TOKEN_CONFIGURED ? <>Ask about $SORE&apos;s supply and it can point to this one: <span className="mono">{supply ?? "reading"}</span>, read just now.</> : "Ask about a token's supply and it points to the reading, and the block it was read at."}
            </p>
            <Link className="v2go" href="/studio">
              Ask in AI Studio
            </Link>
          </div>
          <Facts
            rows={[
              ["Keys stay on the server", "No provider key ever reaches the browser."],
              ["Free limits", "5 answers every 10 minutes and 25 a day for each visitor, with a shared daily ceiling."],
              ["Not resold access", "SOREYA sells answers inside its own tools. It doesn't resell raw API access to any model."],
              ["How a charge works", "The input is counted, the most it could cost is reserved, the real usage is charged, and the rest returns. A failed request with no answer costs nothing."],
              ["More models", "Added when one passes the same evidence tests in the Arena, not to lengthen a list."],
            ]}
          />
        </div>
      </section>
      <section className="wrap endline" aria-label="Compare the models">
        <p className="reveal">
          Compare them yourself. <span>Same words, same evidence, measured.</span>
        </p>
        <Link href="/arena" className="btn btn--primary">
          Open Model Arena
        </Link>
      </section>
    </Page>
  );
}
