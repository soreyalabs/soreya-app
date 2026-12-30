"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CopyCa } from "@/components/CopyCa";
import { Split } from "@/components/Split";
import { Sk } from "@/components/ui";
import { Wafer } from "@/components/Wafer";
import { useDieScene, type Frame } from "@/components/home/useDieScene";
import { useGpus } from "@/hooks/useGpus";
import { bestPrice, inStock, usd } from "@/lib/compute";
import { mixCamera, WAFER_CELLS, type Camera, type DieTarget } from "@/lib/die/scene";
import { onFrame } from "@/lib/motion";
import { PARTS } from "@/lib/v2";

const PLAN_FOG: Camera["fog"] = [40, 60, 0, 0.5];
const MACRO: Camera = { eye: [-6.4, -9.6, 4.6], at: [0, 0.1, 0.35], fov: 27, shift: [0.34, -0.3], fog: [6.2, 12, 1, 1] };
const PLAN: Camera = { eye: [0, -10, 30], at: [0, 0, 0], fov: 36, shift: [0.45, 0], fog: PLAN_FOG };
const MACRO_M: Camera = { eye: [-6, -11.4, 6.6], at: [0, 0.1, 0.3], fov: 40, shift: [0.02, 0.06], fog: [6, 12, 1, 1] };
const PLAN_M: Camera = { eye: [0, -10, 33], at: [0, 0, 0], fov: 40, shift: [0, 0.42], fog: PLAN_FOG };
const ease = (t: number) => t * t * (3 - 2 * t);
const rd = (ms: number) => ({ "--rd": `${ms}ms` }) as CSSProperties;
export const ago = (at: number, now: number) => {
  const s = Math.max(0, Math.round((now - at) / 1000));
  return s < 90 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
};
export function useTick(ms = 5000) {
  const [t, set] = useState(0);
  useEffect(() => {
    set(Date.now());
    const i = setInterval(() => set(Date.now()), ms);
    return () => clearInterval(i);
  }, [ms]);
  return t;
}

/**
 * The wafer is the provider's catalogue: one raised die per GPU type, height by memory,
 * mint when one can be rented at this moment. Nothing stands until the catalogue has been read.
 */
export function MarketFilm({ title, lede, children }: { title: string; lede: ReactNode; children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { data, isError } = useGpus();
  const now = useTick();
  const [hover, setHover] = useState<{ g: number; at: [number, number] } | null>(null);
  const [picked, setPicked] = useState(-1);
  const gpus = data?.gpus;
  const key = gpus?.map((g) => `${g.id}:${g.memoryGb}:${inStock(g) ? 1 : 0}`).join(",");
  const targets = useMemo<DieTarget[] | undefined>(
    () => gpus?.slice(0, WAFER_CELLS.length).map((g, i) => ({ height: 0.1 + 1.05 * Math.pow(Math.min(1, g.memoryGb / 300), 0.62), tone: inStock(g) ? 1 : 2, group: i })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  const progress = () => {
    const el = root.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - window.innerHeight)));
  };
  const camera = (f: Frame): Camera => {
    const phone = f.aspect < 0.9;
    const q = progress();
    const t = f.reduced ? (q > 0.45 ? 1 : 0) : ease(Math.min(1, Math.max(0, (q - 0.08) / 0.62)));
    const c = mixCamera(phone ? MACRO_M : MACRO, phone ? PLAN_M : PLAN, t);
    const arc = Math.sin(t * Math.PI), s = f.now / 1000;
    const sway = (1 - t * 0.6) * (f.reduced ? 0 : 1);
    const intro = f.reduced ? 0 : Math.pow(Math.max(0, 1 - f.now / 3600), 3);
    c.eye = [
      c.eye[0] + (Math.sin(s * 0.17) * 0.18 + f.px * 0.6) * sway - arc * 3.2 + intro * 1.6,
      c.eye[1] + Math.cos(s * 0.13) * 0.12 * sway - arc * 2 - intro * 0.8,
      c.eye[2] + (Math.sin(s * 0.21) * 0.08 - f.py * 0.35) * sway + intro * 1.7,
    ];
    return c;
  };
  const light = (f: Frame, age: number) => {
    const sweep = Math.pow(Math.max(0, 1 - age / 3000), 2.4);
    const t = ease(Math.min(1, progress() / 0.7));
    return { x: 3.2 + f.px * 2.6 - sweep * 15, y: 15 - t * 8, z: 8.6 + t * 9, hx: 8, hy: 1.7 + t * 0.6, i: 1 - sweep * 0.35 };
  };
  const { state, reduced, kick } = useDieScene({
    host: root,
    canvas,
    cells: WAFER_CELLS,
    disc: 8.95,
    targets,
    stagger: 34,
    camera,
    light,
    drift: true,
    hoverGroup: picked >= 0 ? picked : (hover?.g ?? -1),
    onHover: (g, at) => setHover((h) => (g < 0 || !at ? (h ? null : h) : { g, at })),
  });
  useEffect(() => (reduced ? onFrame(kick) : undefined), [reduced, kick]);

  const tip = hover ? gpus?.[hover.g] : undefined;
  const stocked = gpus?.filter(inStock).length;
  const label = !gpus ? "Silicon wafer. The GPU catalogue has not been read yet." : `Silicon wafer with one raised die for each of ${gpus.length} GPU types. ${stocked} can be rented now.`;
  const shelf = gpus?.map((g, i) => ({ g, i })).filter(({ g }) => inStock(g)).slice(0, 5);

  return (
    <section ref={root} className={`film film--market film--${state}`} aria-label="Introduction">
      <div className="film__stage" role="img" aria-label={label}>
        {state === "failed" ? <Wafer variant="hero" litUnits={stocked} label={label} /> : <canvas ref={canvas} aria-hidden />}
        <div className="film__scrim" aria-hidden />
        {tip && hover && (
          <div className="film__tip" style={{ "--x": `${hover.at[0]}px`, top: hover.at[1] } as CSSProperties} aria-hidden>
            <b>{tip.name}</b>
            <span>{tip.memoryGb} GB</span>
            <span>{bestPrice(tip) === null ? "" : `${usd(bestPrice(tip)!)} per hour, ${inStock(tip) ? `stock ${tip.stock?.toLowerCase() ?? "available"}` : "none free"}`}</span>
          </div>
        )}
      </div>
      <div className="film__flow">
        <div className="film__hero wrap">
          <Split as="h1" id="hero-title" className="display film__h1" text={title} />
          <div className="film__foot">
            <div className="film__lede rise" style={rd(260)}>
              <p>{lede}</p>
              <div className="row">
                <Link href="/compute" className="btn btn--primary">
                  See live GPUs
                </Link>
                <Link href="/app" className="btn btn--ghost">
                  Launch App
                </Link>
              </div>
              <CopyCa />
            </div>
            <p className="film__live rise" style={rd(420)} role="status">
              {isError && !data ? (
                <>The GPU provider isn&apos;t answering. The wafer stays flat until it does.</>
              ) : !gpus ? (
                <Sk w="14em" />
              ) : (
                <>
                  <b>{gpus.length}</b> GPU types listed, <b>{stocked}</b> free to rent.
                  <span className="film__net">Runpod catalogue, read {now ? ago(data.at, now) : "now"}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="film__what wrap" id="what">
          <div className="film__col">
            {children}
            <ul className="parts reveal" aria-label="What is open">
              {PARTS.map((p) => (
                <li key={p.id}>
                  <Link href={p.href}>
                    <b>{p.name}</b>
                    <span className={p.live ? "is-live" : ""}>{p.state}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {shelf && shelf.length > 0 && (
              <div className="film__key reveal">
                <p>Each raised die is a GPU type. Height is memory; mint means one is free right now.</p>
                <ul aria-label="Largest GPUs free now">
                  {shelf.map(({ g, i }) => (
                    <li key={g.id}>
                      <button type="button" onPointerEnter={() => setPicked(i)} onPointerLeave={() => setPicked(-1)} onFocus={() => setPicked(i)} onBlur={() => setPicked(-1)} onClick={() => setPicked(i)}>
                        <span className="film__gb">{g.memoryGb} GB</span>
                        <span>{g.name}</span>
                        <em>{usd(bestPrice(g)!)} per hour</em>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
