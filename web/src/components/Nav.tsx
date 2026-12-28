"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const LINKS = [
  { href: "/compute", label: "GPU Cloud" },
  { href: "/models", label: "Models" },
  { href: "/intelligence", label: "Intelligence" },
  { href: "/docs", label: "Docs" },
];

/** Public website navigation. Everything that needs a wallet lives in the app workspace. */
export function Nav({ brand }: { brand: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const cur = (href: string) => (path === href ? "page" : undefined);

  return (
    <>
      <header className="nav">
        <div className="wrap">
          <Link href="/" aria-label="SOREYA home">
            {brand}
          </Link>
          <nav className="nav__groups" aria-label="Main">
            <div className="nav__group">
              {LINKS.map((l) => (
                <Link key={l.href} href={l.href} className="nav__link" aria-current={cur(l.href)}>
                  {l.label}
                </Link>
              ))}
            </div>
          </nav>
          <div className="nav__right">
            <Link href="/app" className="launch">
              Launch App
            </Link>
            <button ref={btnRef} className="btn btn--sm btn--ghost nav__menu-btn" aria-expanded={open} aria-controls="mobile-sheet" onClick={() => setOpen((o) => !o)}>
              {open ? "Close" : "Menu"}
            </button>
          </div>
        </div>
      </header>
      <div id="mobile-sheet" className={`sheet ${open ? "is-open" : ""}`} aria-hidden={!open} inert={!open}>
        <nav className="sheet__group" aria-label="Main, mobile">
          {[{ href: "/", label: "Home" }, ...LINKS, { href: "/app", label: "Launch App" }].map((l, i) => (
            <Link key={l.href} href={l.href} className="sheet__link" aria-current={cur(l.href)} style={{ "--i": i } as CSSProperties}>
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}
