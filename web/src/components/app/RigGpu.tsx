/**
 * The photographic card, driven by real state.
 * Fans turn and LEDs light only as far as the caller has live data to show.
 */
const LEDS = [
  { x: 30.76, y: 64.19, w: 5.6, h: 18 },
  { x: 65.93, y: 74.99, w: 4.2, h: 6 },
  { x: 94.95, y: 80.94, w: 3, h: 14 },
  { x: 12.89, y: 36.05, w: 1.6, h: 7 },
];

export function RigGpu({ spinning, slots, powered }: { spinning: boolean; slots: number; powered: boolean }) {
  return (
    <div className={`fgpu rig ${spinning ? "is-live" : ""} ${powered ? "is-powered" : ""}`} aria-hidden>
      <div className="fgpu__stage">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="fgpu__plate" src="/footer/gpu.webp" srcSet="/footer/gpu.webp 1x, /footer/gpu@2x.webp 2x" width={1714} height={344} alt="" fetchPriority="high" />
        <div className="fgpu__fan">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/footer/fan.webp" width={876} height={876} alt="" />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="fgpu__hub" src="/footer/hub.webp" width={272} height={176} alt="" />
        {LEDS.slice(0, Math.min(4, slots)).map((l, i) => (
          <span key={i} className="fgpu__led" style={{ left: `${l.x}%`, top: `${l.y}%`, width: `${l.w}%`, height: `${l.h}%` }} />
        ))}
      </div>
    </div>
  );
}
