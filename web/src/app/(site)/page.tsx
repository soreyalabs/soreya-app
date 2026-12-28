"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { Assembly } from "@/components/Assembly";
import { Split } from "@/components/Split";
import { GpuMarket } from "@/components/v2/GpuMarket";
import { MarketFilm } from "@/components/v2/MarketFilm";
import { Facts, Head, Page } from "@/components/v2/parts";
import { TokenMeter } from "@/components/v2/TokenMeter";
import { PAY } from "@/lib/v2";

const Intelligence = dynamic(() => import("@/components/home/Intelligence").then((m) => m.Intelligence));

export default function Home() {
  return (
    <Page>
      <MarketFilm
        title={"Real machines,\n~one USDC\n~balance."}
        lede={<>SOREYA brings rented GPUs, paid models and on-chain intelligence to X Layer, under one USDC balance. It opens in stages.</>}
      >
        <h2 className="statement reveal">
          Three parts. <span className="dim">Each says plainly what works today.</span>
        </h2>
        <div className="film__text reveal">
          <p>The wafer beside this is a hardware provider&apos;s catalogue, read live. SOREYA is built to rent those machines by the hour, answer with Claude by the request, and pay for both from one USDC balance.</p>
        </div>
      </MarketFilm>

      <Assembly />

      <section className="wrap section" aria-labelledby="market-t">
        <Head id="market-t" title={"Pick by memory.\n~Price by the hour."}>
          Prices and stock come straight from Runpod&apos;s public catalogue. GPU Cloud shows whether renting is open to you.
        </Head>
        <GpuMarket limit={9} action={() => <Link className="v2go" href="/compute">How renting works</Link>} />
      </section>

      <section className="slab" aria-labelledby="models-t">
        <div className="wrap">
          <Head id="models-t" title={"Pay for the words,\n~not for a seat."}>
            Two Claude models answer inside SOREYA. The tools are free within daily limits; the paid console charges each request by its tokens.
          </Head>
          <TokenMeter />
        </div>
      </section>

      <Intelligence />

      <section className="wrap section duo" aria-labelledby="usdc-t">
        <div>
          <Split id="usdc-t" className="statement" text={"One balance,\n~in USDC."} />
          <p className="plain">Pays for AI answers and GPUs. Not offered in Indonesia, or where Claude isn&apos;t available.</p>
        </div>
        <Facts
          rows={[
            ["The only deposit token", <>Circle&apos;s USDC on X Layer mainnet, 6 decimals, at <span className="mono">{PAY.mainnet}</span>. Other tokens, USDC.e included, create no credit.</>],
            ["Checked against", "Circle's published contract list and the contract itself."],
            ["Credits", "A deposit becomes credit after the chain confirms it. Every charge is a line in a ledger you can read."],
            ["Reservations", "The most a request or session can cost is set aside first. What isn't used comes straight back."],
            ["Refunds", "Unused credit goes back to the wallet that deposited it, on request. Refunds are paid by hand and proven on-chain."],
            ["What can stop it", "Circle can freeze an address, pause USDC or upgrade its contract. SOREYA can't override that."],
          ]}
        />
      </section>

      <section className="wrap endline" aria-label="Open the app">
        <p className="reveal">
          The instruments are open. <span>The rest is labelled until it is.</span>
        </p>
        <div className="row reveal">
          <Link href="/app" className="btn btn--primary">
            Launch App
          </Link>
          <Link href="/docs" className="btn btn--ghost">
            Read the docs
          </Link>
        </div>
      </section>
    </Page>
  );
}
