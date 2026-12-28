"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Sk } from "@/components/ui";
import { useGpus } from "@/hooks/useGpus";
import { bestPrice, inStock, usd, type GpuType } from "@/lib/compute";
import { ago, useTick } from "./MarketFilm";

const FLOORS = [0, 24, 48, 80, 140];
const HOURS = [1, 2, 4, 8, 12, 24, 48, 72, 168, 336, 720];
const span = (h: number) => (h < 24 ? `${h} ${h === 1 ? "hour" : "hours"}` : h % 24 === 0 ? `${h / 24} ${h === 24 ? "day" : "days"}` : `${h} hours`);

/** Live catalogue as a rack: bar length is memory, price on the right, one machine selected and costed. */
export function GpuMarket({ action, limit, min = 0, estimate = true, first }: { action: (g: GpuType) => ReactNode; limit?: number; min?: number; estimate?: boolean; first?: (g: GpuType) => boolean }) {
  const id = useId();
  const { data, isError, refetch, isFetching } = useGpus();
  const now = useTick();
  const [floor, setFloor] = useState(0);
  const [free, setFree] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [h, setH] = useState(3);
  const [all, setAll] = useState(false);

  if (isError && !data)
    return (
      <div className="mk mk--off">
        <p>The GPU provider isn&apos;t answering, so there are no prices to show.</p>
        <button className="btn btn--sm" onClick={() => refetch()} disabled={isFetching}>
          Try again
        </button>
      </div>
    );

  const list = data?.gpus.filter((g) => g.memoryGb >= Math.max(floor, min) && (!free || inStock(g)) && bestPrice(g) !== null) ?? [];
  const sorted = [...list].sort((a, b) => Number(inStock(b)) - Number(inStock(a)) || b.memoryGb - a.memoryGb);
  const shown = limit && !all ? sorted.slice(0, limit) : sorted;
  const cur: GpuType | undefined = sorted.find((g) => g.id === sel) ?? (first && sorted.find(first)) ?? sorted[0];
  const price = cur ? bestPrice(cur)! : undefined;
  const hours = HOURS[h];
  const max = 300;

  return (
    <div className="mk">
      <div className="mk__bar">
        <div className="mk__floors" role="radiogroup" aria-label="Minimum memory">
          {FLOORS.map((f) => (
            <label key={f} className={floor === f ? "on" : ""}>
              <input type="radio" name={`${id}-f`} checked={floor === f} onChange={() => setFloor(f)} />
              {f === 0 ? "Any memory" : `${f} GB up`}
            </label>
          ))}
        </div>
        <label className={`mk__free ${free ? "on" : ""}`}>
          <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} />
          Free now
        </label>
      </div>
      <div className="mk__grid">
        <div className="mk__list" role="listbox" aria-label="GPU types" aria-busy={!data}>
          {!data && Array.from({ length: 6 }, (_, i) => <div key={i} className="mk__row mk__row--sk"><Sk w="70%" /></div>)}
          {shown.map((g) => (
            <button key={g.id} type="button" role="option" aria-selected={cur?.id === g.id} className={`mk__row ${cur?.id === g.id ? "on" : ""} ${inStock(g) ? "is-free" : ""}`} style={{ "--m": Math.min(1, g.memoryGb / max) } as CSSProperties} onClick={() => setSel(g.id)}>
              <span className="mk__name">{g.name}</span>
              <span className="mk__mem">{g.memoryGb} GB</span>
              <span className="mk__price">{usd(bestPrice(g)!)}</span>
              <i aria-hidden />
            </button>
          ))}
          {data && shown.length === 0 && <p className="mk__none">Nothing matches. Lower the memory or include machines that aren&apos;t free.</p>}
          {limit && !all && sorted.length > limit && (
            <button type="button" className="mk__more" onClick={() => setAll(true)}>
              Show all {sorted.length}
            </button>
          )}
        </div>

        <div className="mk__sel" aria-live="polite">
          {cur && price !== undefined ? (
            <>
              <p className="mk__cardname">{cur.name}</p>
              <dl>
                <div>
                  <dt>Memory</dt>
                  <dd>{cur.memoryGb} GB</dd>
                </div>
                <div>
                  <dt>Secure cloud</dt>
                  <dd>{cur.secure === null ? "Not offered" : `${usd(cur.secure)} / h`}</dd>
                </div>
                <div>
                  <dt>Community cloud</dt>
                  <dd>{cur.community === null ? "Not offered" : `${usd(cur.community)} / h`}</dd>
                </div>
                <div>
                  <dt>Right now</dt>
                  <dd className={inStock(cur) ? "mint" : ""}>{inStock(cur) ? `${usd(cur.now!)} / h, stock ${cur.stock?.toLowerCase() ?? "available"}` : "None free"}</dd>
                </div>
              </dl>
              {estimate && <div className="mk__run">
                <label htmlFor={`${id}-h`}>Running for {span(hours)}</label>
                <input id={`${id}-h`} className="range" type="range" min={0} max={HOURS.length - 1} value={h} onChange={(e) => setH(Number(e.target.value))} aria-valuetext={span(hours)} style={{ "--v": `${(h / (HOURS.length - 1)) * 100}%` } as CSSProperties} />
                <p className="mk__cost">
                  {usd(price * hours)}
                  <span>at {usd(price)} an hour</span>
                </p>
              </div>}
              {estimate && <p className="mk__note">Provider list price for one GPU. The rental form shows SOREYA&apos;s full price, disk included.</p>}
              {action(cur)}
            </>
          ) : (
            <Sk w="60%" />
          )}
        </div>
      </div>
      <p className="mk__src">{data ? `Runpod public catalogue, read ${now ? ago(data.at, now) : "now"}. Mint marks a type with a machine free at that moment.` : " "}</p>
    </div>
  );
}
