"use client";

import { useEffect } from "react";
import { useScrollProgress } from "@/lib/motion";

/**
 * Footer GPU: the photographic card as a base plate, plus three live layers:
 * the centre fan's blades (un-squashed to a disc, rotated, then re-squashed to the fan's perspective),
 * a static hub cap, and mint LED glows that breathe. A light sweep crosses the metal now and then.
 * Animation runs only while the GPU is on screen and is removed under reduced motion.
 */
const LEDS = [
  { x: 30.76, y: 64.19, w: 5.6, h: 18, d: 0 },
  { x: 65.93, y: 74.99, w: 4.2, h: 6, d: 1.1 },
  { x: 94.95, y: 80.94, w: 3, h: 14, d: 2.2 },
  { x: 12.89, y: 36.05, w: 1.6, h: 7, d: 0.6 },
  { x: 28.29, y: 71.72, w: 1.6, h: 6, d: 1.7 },
];

export function FooterGpu() {
  const [ref] = useScrollProgress<HTMLDivElement>("pass");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => el.classList.toggle("is-live", e.isIntersecting), { rootMargin: "120px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);

  return (
    <div ref={ref} className="fgpu" aria-hidden>
      <div className="fgpu__stage">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="fgpu__plate" src="/footer/gpu.webp" srcSet="/footer/gpu.webp 1x, /footer/gpu@2x.webp 2x" width={1714} height={344} alt="" loading="lazy" decoding="async" />
        <div className="fgpu__fan">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/footer/fan.webp" alt="" loading="lazy" decoding="async" />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="fgpu__hub" src="/footer/hub.webp" alt="" loading="lazy" decoding="async" />
        {LEDS.map((l, i) => (
          <span key={i} className="fgpu__led" style={{ left: `${l.x}%`, top: `${l.y}%`, width: `${l.w}%`, height: `${l.h}%`, animationDelay: `${l.d}s` }} />
        ))}
        <span className="fgpu__sheen" />
      </div>
    </div>
  );
}
