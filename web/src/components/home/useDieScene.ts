"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { DieScene, type Camera, type DieTarget } from "@/lib/die/scene";
import { useOnScreen, useReducedMotion } from "@/lib/motion";

export type Frame = { now: number; px: number; py: number; aspect: number; width: number; reduced: boolean };
type Options = {
  host: RefObject<HTMLElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  cells: [number, number][];
  disc?: number;
  slab?: [number, number];
  targets: DieTarget[] | undefined;
  stagger: number;
  /** Camera for this frame. Must not allocate DOM reads beyond the host rect. */
  camera: (f: Frame) => Camera;
  light: (f: Frame, age: number) => DieScene["light"];
  /** Slow drift keeps the scene alive while it is on screen. Off for panels that only react. */
  drift: boolean;
  onHover?: (group: number, screen: [number, number] | null) => void;
  hoverGroup?: number;
};

/** Runs a DieScene: compiles in the background, renders only while visible, adapts resolution to the device. */
export function useDieScene(o: Options) {
  const on = useOnScreen(o.host, "120px");
  const reduced = useReducedMotion();
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const ref = useRef(o);
  ref.current = o;
  const scene = useRef<DieScene | null>(null);
  const kick = useRef<() => void>(() => {});
  const seen = useRef(false);
  if (on) seen.current = true;
  const start = on || seen.current;

  useEffect(() => {
    if (!start) return;
    const c = o.canvas.current, host = o.host.current;
    if (!c || !host) return;
    let s: DieScene | null = scene.current;
    let raf = 0, alive = true, last = 0, born = 0, dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.75 : 2), slow = 0, fast = 0;
    const p = { x: 0, y: 0, tx: 0, ty: 0, cx: -1, cy: -1, inside: false };
    let W = 1, H = 1;
    let applied: DieTarget[] | undefined;
    let hovered = -1;

    const size = () => {
      const r = c.getBoundingClientRect();
      W = Math.max(1, r.width);
      H = Math.max(1, r.height);
      s?.resize(Math.round(W * dpr), Math.round(H * dpr));
    };
    const loop = (t: number) => {
      raf = 0;
      if (!alive || !s) return;
      try {
        if (!s.ready()) return void (raf = requestAnimationFrame(loop));
      } catch {
        return setState("failed");
      }
      const cur = ref.current;
      if (!born) {
        born = t;
        size();
        setState("ready");
      }
      const raw = last ? t - last : 16;
      const dt = Math.min(0.05, raw / 1000);
      last = t;
      // hold a steady frame rate: trade resolution, never motion
      if (raw < 80 && t - born > 1200) {
        if (raw > 22) slow++; else if (raw < 13) fast++;
        if (slow > 24 && dpr > 0.8) { dpr = Math.max(0.8, dpr * 0.82); slow = fast = 0; size(); }
        if (slow + fast > 160) slow = fast = 0;
      }
      p.x += (p.tx - p.x) * Math.min(1, dt * 4.2);
      p.y += (p.ty - p.y) * Math.min(1, dt * 4.2);
      if (cur.targets && applied !== cur.targets) {
        applied = cur.targets;
        s.set(applied, cur.stagger, reduced ? t : Math.max(t, born + (cur.drift ? 900 : 0)));
      }
      if (reduced) s.settle();
      const busy = s.step(t, dt);
      if (reduced) s.settle();
      const f: Frame = { now: reduced ? 0 : t - born, px: reduced ? 0 : p.x, py: reduced ? 0 : p.y, aspect: W / H, width: W, reduced };
      const cam = cur.camera(f);
      s.light = cur.light(f, reduced ? 1e6 : t - born);
      s.hoverGroup = cur.hoverGroup ?? -1;
      s.draw(cam);
      if (cur.onHover) {
        let g = -1, at: [number, number] | null = null;
        if (p.inside) {
          const hit = s.pick(cam, (p.cx / W) * 2 - 1, 1 - (p.cy / H) * 2, W / H);
          if (hit) g = hit.group;
          if (hit) at = [p.cx, p.cy];
        }
        if (g !== hovered || (g >= 0 && p.inside)) cur.onHover(g, at);
        hovered = g;
      }
      const moving = Math.abs(p.tx - p.x) > 0.002 || Math.abs(p.ty - p.y) > 0.002;
      if (!reduced && (busy || moving || cur.drift || t - born < 3200)) raf = requestAnimationFrame(loop);
    };
    const go = () => {
      if (s && !raf && alive && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); }
    };
    kick.current = go;
    const ro = new ResizeObserver(() => { size(); go(); });
    ro.observe(c);
    const move = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      p.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      p.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      p.cx = e.clientX - r.left;
      p.cy = e.clientY - r.top;
      p.inside = p.cx >= 0 && p.cy >= 0 && p.cx <= r.width && p.cy <= r.height;
      go();
    };
    const leave = () => { p.tx = p.ty = 0; p.inside = false; go(); };
    const vis = () => (document.hidden ? (cancelAnimationFrame(raf), (raf = 0)) : go());
    const lost = (e: Event) => { e.preventDefault(); alive = false; setState("failed"); };
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerdown", move);
    host.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", vis);
    c.addEventListener("webglcontextlost", lost);
    // Building the scene waits for an idle moment, so it never competes with first paint or hydration.
    const boot = () => {
      if (!alive) return;
      s = DieScene.create(c, { cells: ref.current.cells, disc: ref.current.disc, slab: ref.current.slab });
      if (!s) return setState("failed");
      scene.current = s;
      size();
      go();
    };
    const idle = typeof requestIdleCallback === "function";
    const waiting = s ? 0 : idle ? requestIdleCallback(boot, { timeout: 900 }) : window.setTimeout(boot, 120);
    if (on) go();
    return () => {
      if (waiting) (idle ? cancelIdleCallback : clearTimeout)(waiting);
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerdown", move);
      host.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", vis);
      c.removeEventListener("webglcontextlost", lost);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start && on, reduced]);

  // Data and highlight changes redraw a resting scene.
  useEffect(() => kick.current(), [o.targets, o.hoverGroup]);
  return { state, reduced, kick: () => kick.current() };
}
