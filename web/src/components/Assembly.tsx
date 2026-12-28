"use client";

import { useMemo, type CSSProperties } from "react";
import { useScrollProgress } from "@/lib/motion";

const CHAPTERS = [
  { k: "Choose", t: "Pick the card.", d: "By memory, price and whether one is free this minute. The rate is the provider's, read live, before anything starts." },
  { k: "Start", t: "A machine wakes.", d: "SOREYA asks the provider for that GPU and hands you the connection when the machine answers. Billing begins there." },
  { k: "Run", t: "The meter follows the work.", d: "Billed by the second, out of USDC credit set aside before the machine starts." },
  { k: "Stop", t: "Stop means stopped.", d: "Ending a session deletes the machine and its disk. If you forget, its time limit does the same." },
];

const v = (o: Record<string, string | number>) => o as CSSProperties;
const COLS = 16;
const ROWS = 9;

/** Deterministic pseudo-random for procedural PCB detail (same on server and client). */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function useTraces() {
  return useMemo(() => {
    const r = rng(7);
    const paths: string[] = [];
    for (let i = 0; i < 46; i++) {
      let x = 40 + r() * 520;
      let y = 40 + r() * 280;
      let d = `M${x.toFixed(0)} ${y.toFixed(0)}`;
      for (let s = 0; s < 3; s++) {
        const len = 20 + r() * 70;
        const dir = Math.floor(r() * 4);
        if (dir === 0) x += len; else if (dir === 1) y += len * 0.6; else if (dir === 2) { x += len * 0.7; y -= len * 0.7; } else { x -= len * 0.5; y += len * 0.5; }
        x = Math.max(30, Math.min(570, x)); y = Math.max(30, Math.min(330, y));
        d += ` L${x.toFixed(0)} ${y.toFixed(0)}`;
      }
      paths.push(d);
    }
    const caps = Array.from({ length: 34 }, () => [60 + r() * 480, 40 + r() * 270, r() > 0.5] as const);
    return { paths, caps };
  }, []);
}

/** Scroll-scrubbed exploded-view GPU. All motion is CSS driven by --p on the section (no React re-render on scroll). */
export function Assembly() {
  const [ref, stage] = useScrollProgress<HTMLElement>("pin", 4);
  const { paths, caps } = useTraces();
  return (
    <section ref={ref} className="asm" aria-labelledby="asm-title">
      <div className="asm__stage">
        <div className="asm__copy">
          <h2 id="asm-title" className="sr-only">
            How renting a GPU will work
          </h2>
          <ol className="asm__chapters">
            {CHAPTERS.map((c, i) => (
              <li key={c.k} className={i === stage ? "on" : i < stage ? "done" : ""} aria-current={i === stage ? "step" : undefined}>
                <span className="asm__n">{c.k}</span>
                <h3 className="display asm__t">{c.t}</h3>
                <p className="asm__d">{c.d}</p>
              </li>
            ))}
          </ol>
          <div className="asm__meta">
            <div className="asm__rail" aria-hidden>
              <span />
            </div>
            <p className="asm__caption mono">
              <span className="asm__pct" /> assembled
            </p>
          </div>
        </div>

        <div className="asm__scene" aria-hidden>
          <svg width="0" height="0" style={{ position: "absolute" }}>
            <defs>
              <linearGradient id="asm-pcb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1b1f1d" /><stop offset="0.45" stopColor="#0c0e0d" /><stop offset="1" stopColor="#080808" /></linearGradient>
              <linearGradient id="asm-chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3a3a3a" /><stop offset="0.5" stopColor="#1a1a1a" /><stop offset="1" stopColor="#101010" /></linearGradient>
              <linearGradient id="asm-metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d9d9d9" /><stop offset="0.5" stopColor="#7c7c7c" /><stop offset="1" stopColor="#3c3c3c" /></linearGradient>
              <linearGradient id="asm-pkg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2c302e" /><stop offset="1" stopColor="#0f1110" /></linearGradient>
              <linearGradient id="asm-sink" x1="0" y1="0" x2="1" y2="0.4"><stop offset="0" stopColor="#2a2a2a" /><stop offset="0.42" stopColor="#8d8d8d" /><stop offset="0.55" stopColor="#4a4a4a" /><stop offset="1" stopColor="#1a1a1a" /></linearGradient>
              <linearGradient id="asm-shroud" x1="0" y1="0" x2="1" y2="0.8"><stop offset="0" stopColor="#3b3b3b" /><stop offset="0.3" stopColor="#191919" /><stop offset="0.62" stopColor="#232323" /><stop offset="1" stopColor="#0c0c0c" /></linearGradient>
              <radialGradient id="asm-fan"><stop offset="0" stopColor="#242424" /><stop offset="0.8" stopColor="#0c0c0c" /><stop offset="1" stopColor="#050505" /></radialGradient>
            </defs>
          </svg>
          <div className="asm__cam">
            {/* L0 · PCB */}
            <div className="L" style={v({ "--k": 0, "--a": 0, "--b": 0.12 })}>
              <svg viewBox="0 0 600 360">
                <rect x="6" y="6" width="588" height="348" rx="14" className="pcb" />
                <g className="tr">
                  {paths.map((d, i) => (
                    <path key={i} d={d} />
                  ))}
                </g>
                <g className="pwr">
                  <path d="M540 40 V120 H430 V150" />
                  <path d="M520 40 V100 H360 V140" />
                  <path d="M60 300 H200 V250" />
                  <path d="M540 300 H400 V250" />
                  <path d="M300 330 V255" />
                </g>
                {[[24, 24], [576, 24], [24, 336], [576, 336]].map(([x, y]) => (
                  <circle key={`${x}${y}`} cx={x} cy={y} r="6" className="hole" />
                ))}
                {Array.from({ length: 34 }).map((_, i) => (
                  <rect key={i} x={70 + i * 13.5} y="352" width="9" height="16" rx="1" className="gold" />
                ))}
                <text x="24" y="58" className="silk">SOREYA · COMPUTE</text>
                <text x="24" y="72" className="silk">SCHEMATIC</text>
                <rect x="6" y="6" width="588" height="348" rx="14" className="hl" />
              </svg>
            </div>
            {/* L1 · memory + power delivery */}
            <div className="L" style={v({ "--k": 1, "--a": 0.24, "--b": 0.4 })}>
              <svg viewBox="0 0 600 360">
                {Array.from({ length: 8 }).map((_, i) => {
                  const left = i < 4;
                  const k = i % 4;
                  return (
                    <g key={i}>
                      <rect x={left ? 132 : 418} y={92 + k * 46} width="50" height="34" rx="2" className="chip" />
                    </g>
                  );
                })}
                {Array.from({ length: 6 }).map((_, i) => (
                  <g key={i}>
                    <rect x={488 + (i % 2) * 40} y={110 + Math.floor(i / 2) * 44} width="32" height="32" rx="3" className="choke" />
                    <circle cx={504 + (i % 2) * 40} cy={126 + Math.floor(i / 2) * 44} r="9" className="choke-c" />
                  </g>
                ))}
                {caps.map(([x, y, tall], i) => (
                  <rect key={i} x={x} y={y} width={tall ? 4 : 8} height={tall ? 8 : 4} className="cap" />
                ))}
                {Array.from({ length: 8 }).map((_, i) => (
                  <rect key={i} x={452 + i * 14} y="22" width="10" height="26" rx="2" className="power" />
                ))}
                <rect x="120" y="80" width="460" height="210" rx="8" className="hl" />
              </svg>
            </div>
            {/* L2 · package + core array */}
            <div className="L" style={v({ "--k": 2, "--a": 0.4, "--b": 0.52 })}>
              <svg viewBox="0 0 600 360">
                <rect x="200" y="78" width="200" height="200" rx="8" className="pkg" />
                {Array.from({ length: 40 }).map((_, i) => {
                  const side = Math.floor(i / 10);
                  const t = (i % 10) / 9;
                  const x = side === 0 ? 212 + t * 176 : side === 1 ? 388 : side === 2 ? 212 + t * 176 : 212;
                  const y = side === 0 ? 90 : side === 1 ? 90 + t * 176 : side === 2 ? 266 : 90 + t * 176;
                  return <circle key={i} cx={x} cy={y} r="2.2" className="bga" />;
                })}
                <rect x="222" y="100" width="156" height="156" rx="3" className="die" />
                <g transform="translate(230 116)">
                  {Array.from({ length: COLS * ROWS }).map((_, i) => {
                    const c = i % COLS;
                    const r = Math.floor(i / COLS);
                    const a = 0.52 + ((c + r) / (COLS + ROWS - 2)) * 0.18;
                    return <rect key={i} className="core" x={c * 8.8} y={r * 14} width="6.6" height="11" rx="0.8" style={v({ "--a": a.toFixed(3), "--b": (a + 0.035).toFixed(3) })} />;
                  })}
                </g>
                <rect x="200" y="78" width="200" height="200" rx="8" className="hl" />
              </svg>
            </div>
            {/* L3 · heatsink */}
            <div className="L" style={v({ "--k": 3, "--a": 0.72, "--b": 0.84 })}>
              <svg viewBox="0 0 600 360">
                <clipPath id="asm-win"><path d="M0 0H600V360H0Z M200 78V278H400V78Z" /></clipPath>
                <g clipPath="url(#asm-win)">
                <rect x="40" y="56" width="520" height="248" rx="6" className="sink" />
                {Array.from({ length: 44 }).map((_, i) => (
                  <line key={i} x1={52 + i * 11.4} y1="62" x2={52 + i * 11.4} y2="298" className="fin" />
                ))}
                <path d="M300 178 C 220 178, 160 150, 70 150" className="pipe" />
                <path d="M300 178 C 380 178, 440 210, 530 210" className="pipe" />
                <path d="M300 178 C 260 230, 170 250, 70 250" className="pipe" />
                </g>
                <rect x="40" y="56" width="520" height="248" rx="6" className="hl" />
              </svg>
            </div>
            {/* L4 · shroud */}
            <div className="L" style={v({ "--k": 4, "--a": 0.82, "--b": 0.94 })}>
              <svg viewBox="0 0 600 360">
                <path d="M20 40 H580 V320 H20 Z M200 78 H400 V278 H200 Z" className="shroud" fillRule="evenodd" />
                <rect x="200" y="78" width="200" height="200" className="window" />
                <g transform="translate(110 180)">
                  <circle r="62" className="fan-ring" />
                  {Array.from({ length: 11 }).map((_, i) => (
                    <path key={i} transform={`rotate(${i * 32.7})`} d="M0 -12 C 18 -22, 30 -40, 14 -58" className="blade" />
                  ))}
                  <circle r="12" className="hub" />
                </g>
                <rect x="430" y="246" width="136" height="44" rx="4" className="plate" />
                <text x="498" y="265" textAnchor="middle" className="plate-t">
                  COMPUTE
                </text>
                <text x="498" y="281" textAnchor="middle" className="plate-s">
                  SCHEMATIC
                </text>
              </svg>
            </div>
            <div className="scanplane" />
          </div>
        </div>
      </div>
    </section>
  );
}
