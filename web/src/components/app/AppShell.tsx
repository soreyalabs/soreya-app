"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { isMainnet } from "@/lib/config";
import { APP_GROUPS, DOCK, OVERVIEW, type AppLink } from "./nav";
import { Glyph } from "./icons";
import { NetworkBanner, WalletControl } from "./WalletControl";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const KEY = "soreya.app.rail";

/** The SOREYA App workspace: a persistent chassis rail, a wallet bar, the active tool, and a status line. */
export function AppShell({ brand, children }: { brand: ReactNode; children: ReactNode }) {
  const path = usePathname();
  const [slim, setSlim] = useState(false);
  const [sheet, setSheet] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const groups = APP_GROUPS;

  useEffect(() => {
    try {
      setSlim(localStorage.getItem(KEY) === "slim");
    } catch {}
  }, []);
  const toggle = () => {
    const next = !slim;
    setSlim(next);
    try {
      localStorage.setItem(KEY, next ? "slim" : "full");
    } catch {}
  };

  useEffect(() => setSheet(false), [path]);
  useEffect(() => {
    if (!sheet) return;
    sheetRef.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setSheet(false);
      moreRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [sheet]);

  return (
    <div className={`app ${slim ? "app--slim" : ""}`}>
      <Rail brand={brand} groups={groups} path={path} slim={slim} onToggle={toggle} />

      <div className="app__col">
        <header className="abar">
          <Link href="/app" className="abar__brand" aria-label="SOREYA App overview">
            {brand}
          </Link>
          <div className="abar__right">
            <WalletControl />
          </div>
        </header>
        <NetworkBanner />
        <main id="main" className="ws" tabIndex={-1}>
          {children}
        </main>
        <footer className="aline">
          <span>
            <b>{isMainnet ? "Preview." : "Testnet preview."}</b> Nothing here promises a reward. Closed features say what they are waiting for.
          </span>
          <Link href="/docs#risks">Read the risks</Link>
        </footer>
      </div>

      <nav className="dock" aria-label="App, mobile">
        {DOCK.map((l) => (
          <Link key={l.href} href={l.href} className="dock__i" aria-current={path === l.href ? "page" : undefined}>
            <Glyph name={l.glyph} />
            <span>{l.short ?? l.label}</span>
          </Link>
        ))}
        <button
          ref={moreRef}
          className={`dock__i ${DOCK.some((l) => l.href === path) ? "" : "is-cur"}`}
          aria-expanded={sheet}
          aria-controls="app-sheet"
          onClick={() => setSheet((s) => !s)}
        >
          <svg className="glyph" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
            <path d={sheet ? "M4 4l12 12M16 4L4 16" : "M2.5 5h15M2.5 10h15M2.5 15h9"} />
          </svg>
          <span>{sheet ? "Close" : "All tools"}</span>
        </button>
      </nav>
      <div id="app-sheet" ref={sheetRef} className={`asheet ${sheet ? "is-open" : ""}`} aria-hidden={!sheet} inert={!sheet}>
        <SheetLink l={OVERVIEW} path={path} i={0} />
        {groups.map((g, gi) => (
          <div key={g.title} className="asheet__g">
            <p>{g.title}</p>
            {g.links.map((l, i) => (
              <SheetLink key={l.href} l={l} path={path} i={gi * 3 + i + 1} />
            ))}
          </div>
        ))}
        <div className="asheet__foot">
          <Link href="/">Website</Link>
          <Link href="/docs">Docs</Link>
        </div>
      </div>
    </div>
  );
}

function SheetLink({ l, path, i }: { l: AppLink; path: string; i: number }) {
  return (
    <Link href={l.href} className="asheet__l" aria-current={path === l.href ? "page" : undefined} style={{ "--i": i } as CSSProperties}>
      <Glyph name={l.glyph} />
      {l.label}
    </Link>
  );
}

/** Chassis rail. The current tool is a card seated in its slot; one marker slides between slots. */
function Rail({ brand, groups, path, slim, onToggle }: { brand: ReactNode; groups: { title: string; links: AppLink[] }[]; path: string; slim: boolean; onToggle: () => void }) {
  const list = useRef<HTMLElement>(null);
  const [seat, setSeat] = useState<{ y: number; h: number } | null>(null);

  useIsoLayoutEffect(() => {
    const nav = list.current;
    if (!nav) return;
    const measure = () => {
      const el = nav.querySelector<HTMLElement>('[aria-current="page"]');
      setSeat(el ? { y: el.offsetTop, h: el.offsetHeight } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [path, slim, groups.length]);

  const item = (l: AppLink) => (
    <Link key={l.href} href={l.href} className="rail__l" aria-current={path === l.href ? "page" : undefined} aria-label={l.label} data-tip={l.label}>
      <Glyph name={l.glyph} />
      <span className="rail__t">{l.label}</span>
    </Link>
  );

  return (
    <aside className="rail" aria-label="SOREYA App">
      <div className="rail__top">
        <Link href="/app" className="rail__brand" aria-label="SOREYA App overview">
          {brand}
        </Link>
        <button className="rail__fold" onClick={onToggle} aria-expanded={!slim} aria-controls="app-rail" aria-label={slim ? "Expand sidebar" : "Collapse sidebar"}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
            <path d="M2 2.5h12v11H2zM6 2.5v11" />
            <path d={slim ? "M9 6l2 2-2 2" : "M11 6L9 8l2 2"} />
          </svg>
        </button>
      </div>
      <nav id="app-rail" ref={list} className="rail__nav" aria-label="App">
        <span className="rail__seat" aria-hidden style={seat ? ({ "--y": `${seat.y}px`, "--sh": `${seat.h}px` } as CSSProperties) : { opacity: 0 }} />
        {item(OVERVIEW)}
        {groups.map((g) => (
          <div key={g.title} className="rail__g" role="group" aria-label={g.title}>
            <p className="rail__gt" aria-hidden>
              {g.title}
            </p>
            {g.links.map(item)}
          </div>
        ))}
      </nav>
      <div className="rail__foot">
        <Link href="/">Website</Link>
        <Link href="/docs">Docs</Link>
      </div>
    </aside>
  );
}
