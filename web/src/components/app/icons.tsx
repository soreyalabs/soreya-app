import type { ReactNode } from "react";

/** Workspace glyphs drawn from the hardware each tool represents. 20px grid, square joins, no library. */
const G: Record<string, ReactNode> = {
  // a triple-fan card, seen front-on
  overview: (
    <>
      <path d="M1.5 5.5h14l3 3v6h-17z" />
      <circle cx="5.2" cy="10" r="2.1" />
      <circle cx="10.2" cy="10" r="2.1" />
      <path d="M14 8.5v3M16.3 9.5v2M4 14.5v2M7 14.5v2M10 14.5v2" />
    </>
  ),
  // a bare die on its package
  compute: (
    <>
      <path d="M4.5 4.5h11v11h-11zM7.5 7.5h5v5h-5z" />
      <path d="M7 4.5v-2M10 4.5v-2M13 4.5v-2M7 17.5v-2M10 17.5v-2M13 17.5v-2M4.5 7h-2M4.5 10h-2M4.5 13h-2M17.5 7h-2M17.5 10h-2M17.5 13h-2" />
    </>
  ),
  // a ledger line and a coin slot
  credits: (
    <>
      <path d="M2.5 4.5h15v11h-15zM2.5 8h15" />
      <path d="M5.5 12h5M13.5 11v2" />
    </>
  ),
  // tokens in, tokens out
  models: (
    <>
      <path d="M2.5 4h6v12h-6zM11.5 4h6v12h-6z" />
      <path d="M4.5 7h2M4.5 10h2M4.5 13h2M13.5 7h2M13.5 10h2" />
    </>
  ),
  // a probe needle over a die
  scanner: (
    <>
      <path d="M3 11h9v6.5H3z" />
      <path d="M7.5 11V8.5L16 2.5M12.5 5l2 2.6" />
    </>
  ),
  // traces leaving a package
  wallet: (
    <>
      <path d="M7 7h6v6H7z" />
      <path d="M7 10H4L2 8M13 10h3l2 2M10 7V4l2-2M10 13v3l-2 2" />
    </>
  ),
  // a written line with its citation bracket
  studio: (
    <>
      <path d="M2.5 5h11M2.5 10h8M2.5 15h6" />
      <path d="M14 9.5h-1.5v6H14M16 9.5h1.5v6H16" />
    </>
  ),
  // two lanes, different lengths
  arena: (
    <>
      <path d="M2 4.5h13v4H2z" />
      <path d="M2 11.5h9v4H2z" fill="currentColor" />
      <path d="M18 2.5v15" />
    </>
  ),
  // a plan waiting for a signature
  agent: (
    <>
      <path d="M4 2.5h9l3 3v12H4z" />
      <path d="M7 7h5M7 10h3" />
      <path d="M6.5 15c1.2-2.4 2-2.4 2.4 0 .9-1.6 1.6-1.6 2 0h2.2" />
    </>
  ),
};

export function Glyph({ name }: { name: string }) {
  return (
    <svg className="glyph" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="miter" aria-hidden focusable="false">
      {G[name]}
    </svg>
  );
}
