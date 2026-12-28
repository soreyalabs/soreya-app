"use client";

import { useEffect, useRef } from "react";
import { onFrame, useOnScreen, useReducedMotion } from "@/lib/motion";

/**
 * Fallback for browsers without hardware WebGL2: a silicon wafer rendered on canvas with real 3D perspective projection:
 * a thick disc with a bevelled rim, per-die sheen, and lit dies raised as extruded blocks.
 * Each lit die is one GPU type that is free right now, filled from the centre outward.
 * Pitch, yaw and lift follow scroll and pointer only: there is no idle animation loop.
 */
export function Wafer({ litUnits, label, variant = "hero" }: { litUnits: number | undefined; label: string; variant?: "hero" | "panel" }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const on = useOnScreen(wrap);
  const reduced = useReducedMotion();
  const st = useRef({ px: 0, py: 0, tx: 0, ty: 0, lit: 0 });

  useEffect(() => {
    st.current.lit = litUnits ?? 0;
  }, [litUnits]);

  useEffect(() => {
    const c = canvas.current;
    const w = wrap.current;
    if (!c || !w) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    // die grid in wafer space (unit radius), ordered centre-out
    const N = 24;
    const half = 1 / N;
    type Die = { x: number; y: number; d: number; k: number };
    const dies: Die[] = [];
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const x = (i - (N - 1) / 2) / (N / 2);
        const y = (j - (N - 1) / 2) / (N / 2);
        if (Math.hypot(Math.abs(x) + half, Math.abs(y) + half) < 0.94) dies.push({ x, y, d: Math.hypot(x, y) + ((i * 7 + j * 13) % 5) * 0.003, k: (i * 31 + j * 17) % 7 });
      }
    const order = [...dies].sort((a, b) => a.d - b.d);

    let W = 0, H = 0;
    const size = () => {
      const r = w.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();

    const draw = () => {
      const s = st.current;
      s.px += (s.tx - s.px) * 0.1;
      s.py += (s.ty - s.py) * 0.1;
      const rect = w.getBoundingClientRect();
      const vh = window.innerHeight;
      // scroll factor: 0 when the wafer is centred in view, grows as it leaves upward
      const sc = reduced ? 0 : Math.max(-1, Math.min(1, (vh * 0.5 - (rect.top + rect.height * 0.5)) / vh));
      const pitch = (variant === "hero" ? 1.02 : 1.0) + sc * 0.22 + (reduced ? 0 : s.py * 0.08); // radians from top-down
      const yaw = -0.5 + sc * 0.5 + (reduced ? 0 : s.px * 0.18);
      const R = variant === "hero" ? Math.min(W * 0.5, H * 0.95) : Math.min(W * 0.46, H * 0.62);
      const cx = W * (variant === "hero" ? 0.56 : 0.5);
      const cy = H * (variant === "hero" ? 0.56 : 0.52) - sc * H * 0.06;
      const focal = 3.2;
      const cp = Math.cos(pitch), sp = Math.sin(pitch), cyw = Math.cos(yaw), syw = Math.sin(yaw);
      const P = (x: number, y: number, z: number) => {
        const xr = x * cyw - y * syw;
        const yr = x * syw + y * cyw;
        // z is height above the wafer surface (toward the viewer). Depth z2 < 0 is nearer the camera.
        const y2 = yr * cp - z * sp;
        const z2 = -yr * sp - z * cp;
        const k = focal / (focal + z2);
        return [cx + xr * k * R, cy + y2 * k * R, z2] as const;
      };

      ctx.clearRect(0, 0, W, H);
      const T = 0.05; // wafer thickness

      // rim side band: draw the lower disc then the vertical band between rims
      const ring = (z: number) => Array.from({ length: 96 }, (_, i) => { const a = (i / 96) * Math.PI * 2; return P(Math.cos(a), Math.sin(a), z); });
      const top = ring(0), bot = ring(-T);
      ctx.beginPath();
      bot.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = "#050505";
      ctx.fill();
      for (let i = 0; i < 96; i++) {
        const a = top[i], b = top[(i + 1) % 96], c2 = bot[(i + 1) % 96], d = bot[i];
        const facing = (a[2] + b[2]) / 2 < 0 ? 1 : 0; // near half of the rim (negative depth = toward the viewer)
        if (!facing) continue;
        const shade = 18 + Math.round(22 * Math.max(0, Math.cos((i / 96) * Math.PI * 2 + yaw + 0.8)));
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fill();
      }
      // top surface
      ctx.beginPath();
      top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = "#101010";
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = "#5a5a5a";
      ctx.stroke();

      // dies: flat, with a diagonal sheen across the wafer for material depth
      const lit = new Set(order.slice(0, Math.min(order.length, Math.round(s.lit))));
      const gap = 0.12;
      const quad = (x0: number, y0: number, x1: number, y1: number, z: number) => [P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)];
      const sheenAx = Math.cos(yaw + 2.2), sheenAy = Math.sin(yaw + 2.2);
      const raised: { q: ReturnType<typeof quad>; b: ReturnType<typeof quad>; z: number }[] = [];
      for (const dd of dies) {
        const x0 = dd.x - half + half * gap, x1 = dd.x + half - half * gap;
        const y0 = dd.y - half + half * gap, y1 = dd.y + half - half * gap;
        if (lit.has(dd)) {
          const hgt = 0.07;
          raised.push({ q: quad(x0, y0, x1, y1, hgt), b: quad(x0, y0, x1, y1, 0), z: P(dd.x, dd.y, 0)[2] });
          continue;
        }
        const q = quad(x0, y0, x1, y1, 0);
        const band = dd.x * sheenAx + dd.y * sheenAy; // -1..1 across the wafer
        const sheen = Math.max(0, 1 - Math.abs(band - 0.15) * 3.2);
        const g = Math.round(27 + sheen * 26 + dd.k);
        ctx.beginPath();
        q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.fill();
      }
      // raised (lit) dies: back to front, side faces then top
      raised.sort((a, b) => b.z - a.z);
      for (const r of raised) {
        for (let e = 0; e < 4; e++) {
          const a = r.q[e], b = r.q[(e + 1) % 4], c2 = r.b[(e + 1) % 4], d = r.b[e];
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
          ctx.fillStyle = e % 2 ? "#2c8f63" : "#1f6b49";
          ctx.fill();
        }
        ctx.beginPath();
        r.q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = "#55e6a5";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "#b8f7da";
        ctx.stroke();
      }
      // flat notch marker
      const n0 = P(-0.1, 0.995, 0), n1 = P(0.1, 0.995, 0);
      ctx.beginPath(); ctx.moveTo(n0[0], n0[1]); ctx.lineTo(n1[0], n1[1]);
      ctx.lineWidth = 3; ctx.strokeStyle = "#080808"; ctx.stroke();

      if (Math.abs(s.tx - s.px) > 0.002 || Math.abs(s.ty - s.py) > 0.002) requestAnimationFrame(draw);
    };

    const ro = new ResizeObserver(() => { size(); draw(); });
    ro.observe(w);
    const move = (e: PointerEvent) => {
      const r = w.getBoundingClientRect();
      st.current.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      st.current.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      requestAnimationFrame(draw);
    };
    const leave = () => { st.current.tx = 0; st.current.ty = 0; requestAnimationFrame(draw); };
    const target = variant === "hero" ? (w.closest("section") ?? w) : w;
    target.addEventListener("pointermove", move as EventListener);
    target.addEventListener("pointerleave", leave);
    const off = on ? onFrame(draw) : undefined;
    draw();
    return () => {
      off?.();
      ro.disconnect();
      target.removeEventListener("pointermove", move as EventListener);
      target.removeEventListener("pointerleave", leave);
    };
  }, [on, reduced, litUnits, variant]);

  return (
    <div ref={wrap} className={`wafer wafer--${variant}`} role="img" aria-label={label}>
      <canvas ref={canvas} aria-hidden />
    </div>
  );
}
