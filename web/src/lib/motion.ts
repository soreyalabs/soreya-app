"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** One shared rAF-throttled scroll/resize loop for every subscriber (no per-component listeners). */
type Sub = () => void;
const subs = new Set<Sub>();
let ticking = false;
function loop() {
  ticking = false;
  subs.forEach((s) => s());
}
function schedule() {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(loop);
  }
}
let bound = false;
function bind() {
  if (bound || typeof window === "undefined") return;
  bound = true;
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
}
export function onFrame(fn: Sub) {
  bind();
  subs.add(fn);
  schedule();
  return () => void subs.delete(fn);
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => setReduced(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return reduced;
}

/**
 * Progress (0..1) of an element scrolling through the viewport, written to a CSS variable (--p)
 * on the element itself so heavy consumers never re-render React. Returns a ref and, optionally,
 * a React state value quantized to `steps` for components that need discrete stages.
 * mode "pin": 0 when the section top hits the viewport top, 1 when its bottom hits the viewport bottom.
 * mode "pass": 0 when the top enters at the bottom, 1 when the bottom leaves at the top.
 */
export function useScrollProgress<T extends HTMLElement>(mode: "pin" | "pass" = "pin", steps = 0): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let last = -1;
    return onFrame(() => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p =
        mode === "pin"
          ? Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh)))
          : Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)));
      el.style.setProperty("--p", p.toFixed(4));
      if (steps > 0) {
        const s = Math.min(steps - 1, Math.floor(p * steps));
        if (s !== last) {
          last = s;
          setStage(s);
        }
      }
    });
  }, [mode, steps]);
  return [ref, stage];
}

/** Adds `.in` to `.reveal` / `.play-once` descendants as they enter the viewport (once). */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { rootMargin: "0px 0px -12% 0px" },
    );
    el.querySelectorAll(".reveal, .play-once, .kin").forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, []);
  return ref;
}

/** True while the element is (roughly) on screen; used to pause canvas work off-screen. */
export function useOnScreen<T extends HTMLElement>(ref: RefObject<T | null>, margin = "200px") {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return on;
}

/** Splits text into word spans for the kinetic headline reveal (each word rises in sequence). */
export function words(text: string) {
  return text.split(" ").map((w, i) => ({ w, i }));
}
