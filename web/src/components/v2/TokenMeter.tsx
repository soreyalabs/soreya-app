"use client";

import Link from "next/link";
import { useId, useState, type CSSProperties } from "react";
import { costOf, MODELS, PRICES_READ, PRICES_URL } from "@/lib/models";

const IN = [500, 1000, 2000, 5000, 10_000, 25_000, 50_000, 100_000, 150_000, 200_000];
const OUT = [100, 250, 500, 1000, 2000, 4000, 8000, 16_000];
const n = (x: number) => x.toLocaleString("en-US");
const money = (x: number) => (x === 0 ? "$0" : x < 0.01 ? `$${x.toFixed(5)}` : `$${x.toFixed(4)}`);

/** Two faders, two meters: what one request costs at the provider's published rates. */
export function TokenMeter() {
  const id = useId();
  const [i, setI] = useState(4);
  const [o, setO] = useState(4);
  const costs = MODELS.map((m) => costOf(m, IN[i], OUT[o]));
  const max = Math.max(...costs);
  return (
    <div className="tm">
      <div className="tm__faders">
        <div>
          <label htmlFor={`${id}-i`}>
            You send <b>{n(IN[i])}</b> tokens
          </label>
          <input id={`${id}-i`} className="range" type="range" min={0} max={IN.length - 1} value={i} onChange={(e) => setI(Number(e.target.value))} aria-valuetext={`${n(IN[i])} tokens`} style={{ "--v": `${(i / (IN.length - 1)) * 100}%` } as CSSProperties} />
        </div>
        <div>
          <label htmlFor={`${id}-o`}>
            It writes <b>{n(OUT[o])}</b> tokens
          </label>
          <input id={`${id}-o`} className="range" type="range" min={0} max={OUT.length - 1} value={o} onChange={(e) => setO(Number(e.target.value))} aria-valuetext={`${n(OUT[o])} tokens`} style={{ "--v": `${(o / (OUT.length - 1)) * 100}%` } as CSSProperties} />
        </div>
      </div>
      <div className="tm__rows" aria-live="polite">
        {MODELS.map((m, k) => {
          const long = m.long && IN[i] > m.long.over;
          return (
            <div key={m.id} className="tm__row">
              <p className="tm__name">{m.name}</p>
              <p className="tm__cost">{money(costs[k])}</p>
              <span className="tm__track" aria-hidden>
                <i style={{ transform: `scaleX(${max ? Math.max(0.004, costs[k] / max) : 0})` }} />
              </span>
              <p className="tm__rate">
                ${long ? m.long!.input : m.input} in and ${long ? m.long!.output : m.output} out per million tokens{long ? ", the rate above 100,000 input tokens" : ""}
              </p>
              <p className="tm__where">
                Runs today in <Link href={m.href}>{m.where}</Link>
              </p>
            </div>
          );
        })}
      </div>
      <p className="tm__src">
        Anthropic&apos;s <a href={PRICES_URL} target="_blank" rel="noreferrer">published list prices</a>, read {PRICES_READ}. Thinking counts as output. SOREYA currently adds nothing on top.
      </p>
    </div>
  );
}
