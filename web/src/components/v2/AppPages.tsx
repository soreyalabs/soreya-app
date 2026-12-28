"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useBalance, useReadContracts } from "wagmi";
import { Sk } from "@/components/ui";
import { ConnectButton } from "@/components/Wallet";
import { useClientAccount, useTokens } from "@/hooks/useAccountState";
import { useMyCredits } from "@/hooks/useCredits";
import { useGpus } from "@/hooks/useGpus";
import { bestPrice, inStock, usd } from "@/lib/compute";
import { activeChain, TOKEN_CONFIGURED } from "@/lib/config";
import { fmtEth, fmtSore, fmtCredit, shortAddr } from "@/lib/format";
import { MODELS } from "@/lib/models";
import { PARTS } from "@/lib/v2";
import { Instances, Launch, SpendingLimit, useRentals } from "./Cloud";
import { Console } from "./Console";
import { Closed } from "./Credits";
import { ago, useTick } from "./MarketFilm";
import { StockGpu } from "./parts";
import { TokenMeter } from "./TokenMeter";

function Head({ title, dim, children }: { title: string; dim: string; children: ReactNode }) {
  return (
    <header className="v2app__head">
      <h1>
        {title} <span>{dim}</span>
      </h1>
      <p>{children}</p>
    </header>
  );
}

export function AppOverview() {
  const { address } = useClientAccount();
  const { data } = useGpus();
  const now = useTick();
  const t = useTokens(address);
  const { data: eth } = useBalance({ address });
  const { me, data: credits } = useMyCredits();
  const { data: cloud } = useRentals();
  const on = cloud?.rentals?.filter((r) => r.status === "running").length ?? 0;
  const free = data?.gpus.filter(inStock) ?? [];
  const cheapest = free.reduce<(typeof free)[number] | undefined>((m, g) => (!m || bestPrice(g)! < bestPrice(m)! ? g : m), undefined);
  const note: Record<string, ReactNode> = {
    compute: on > 0 ? `${on} ${on === 1 ? "machine" : "machines"} of yours running` : data ? `${data.gpus.length} GPU types, ${free.length} free${cheapest ? `, from ${usd(bestPrice(cheapest)!)} an hour` : ""}` : <Sk w="12em" />,
    models: MODELS.map((m) => m.name.replace("Claude ", "")).join(" and "),
    intelligence: "Scanner, Wallet, Studio, Arena, Agent",
  };
  return (
    <div className="v2app">
      <Head title={address ? "Everything this wallet can reach." : "Open the case."} dim={address ? "Read just now." : "Nothing here needs a wallet to look."}>
        {address ? (
          <>
            Connected as <span className="mono">{shortAddr(address)}</span> on {activeChain.name}.
          </>
        ) : (
          "Connect one to see your balances and credits."
        )}
      </Head>
      <StockGpu />
      <section aria-labelledby="ov-parts">
        <h2 id="ov-parts" className="sr-only">
          The three parts
        </h2>
        <ul className="openers">
          {PARTS.map((x) => (
            <li key={x.id}>
              <Link href={x.id === "intelligence" ? "/scanner" : x.id === "compute" ? "/app/cloud" : "/app/models"}>
                <b>{x.name}</b>
                <span>{note[x.id]}</span>
                <em className={x.live ? "is-live" : ""}>{x.state}</em>
              </Link>
            </li>
          ))}
        </ul>
        {data && (
          <p className="mk__src" style={{ marginTop: 14 }}>
            The card&apos;s fans turn while at least one GPU type is free. Runpod catalogue, read {now ? ago(data.at, now) : "now"}.
          </p>
        )}
      </section>
      <div className="v2cols">
        <section aria-labelledby="ov-wallet">
          <h2 id="ov-wallet">Your wallet</h2>
          {!address ? (
            <ConnectButton />
          ) : (
            <dl className="nums">
              <div>
                <dt>USDC</dt>
                <dd>{t.usdc === undefined ? <Sk /> : fmtCredit(t.usdc)}</dd>
              </div>
              <div>
                <dt>SORE</dt>
                <dd>{t.sore === undefined && TOKEN_CONFIGURED ? <Sk /> : fmtSore(t.sore)}</dd>
              </div>
              <div>
                <dt>OKB for gas</dt>
                <dd>{eth ? fmtEth(eth.value, 4) : <Sk />}</dd>
              </div>
            </dl>
          )}
        </section>
        <section aria-labelledby="ov-credits">
          <h2 id="ov-credits">Compute Credits</h2>
          <p className="plain">
            {me ? `${fmtCredit(me.available)} USDC free to use. ` : credits && !credits.deposits.open ? "Deposits aren't open yet. " : "One USDC balance for GPUs and models. "}
            <Link href="/app/credits">{me ? "Open the ledger" : "See what's needed"}</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}

export function AppCloud() {
  const { data } = useRentals();
  return (
    <div className="v2app">
      <Head title="GPU Cloud." dim="Real GPUs, by the second.">
        Pick what to run and a live GPU, connect over SSH, pay from Compute Credits. Nothing starts until your credit covers the whole session.
      </Head>
      {data && !data.open && <Closed blocks={data.blocks} what="Renting isn't open to you right now. Everything below is live except the last step. The reason:" />}
      <Instances />
      <Launch />
      <SpendingLimit />
    </div>
  );
}

export function AppModels() {
  return (
    <div className="v2app">
      <Head title="Claude, by the request." dim="Charged from credits.">
        The most a request could cost is reserved, the real cost is charged, and the rest comes back. The tools below stay free within limits.
      </Head>
      <Console />
      <TokenMeter />
      <ul className="openers">
        <li>
          <Link href="/studio">
            <b>AI Studio</b>
            <span>Ask about a token or wallet, with citations</span>
            <em className="is-live">Open</em>
          </Link>
        </li>
        <li>
          <Link href="/arena">
            <b>Model Arena</b>
            <span>Two models, one reading</span>
            <em className="is-live">Open</em>
          </Link>
        </li>
        <li>
          <Link href="/agent">
            <b>Onchain Agent</b>
            <span>Unsigned plans your wallet signs</span>
            <em className="is-live">Open</em>
          </Link>
        </li>
      </ul>
    </div>
  );
}
