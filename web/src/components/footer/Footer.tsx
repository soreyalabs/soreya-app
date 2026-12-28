import Link from "next/link";
import { activeChain, explorerAddress, TOKEN_ADDRESS, TOKEN_CONFIGURED } from "@/lib/config";
import { OPERATOR } from "@/lib/legal";
import { Wordmark } from "@/components/Wordmark";
import { FooterGpu } from "./FooterGpu";

const SOCIAL = [
  {
    label: "SOREYA on X",
    href: "https://x.com/soreyarun",
    path: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z",
  },
  {
    label: "SOREYA on GitHub",
    href: "https://github.com/soreyalabs",
    path: "M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.68-1.28-1.68-1.04-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.38-5.27 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z",
  },
];

/** Oversized geometric SOREYA, drawn as vector letterforms (oblique S-O-R, upright E with a cut, Y, split-apex A). */
const MARK = [
  "M167.5 630H332.5L356 644L354 652H172.5L151.5 665L150 672.5L161.5 682H310L345 707.5L336 739L287.5 766H101L77 746L80 734.5H120L129 740H282.5L301 729L305 716L290 705H137.5L110 681.5L117.5 655Z",
  "M445 630H610L654 659L642.5 733L590 766H410L371.5 736L390 659Z M452.5 653.5L427.5 668.5L413.5 726.5L429 740H579L604 726.5L614 668.5L592.5 653.5Z",
  "M688 630H880L919 655V685L880 711.5H849L915 766H867.5L800 712.5H719L712.5 766H672Z M726 652.5L721.5 687.5H864L880 677.5L881.5 661L866 652.5Z",
  "M954 630H1164L1165 651.5H994V681H1132.5L1134 705H994V740H1197.5L1200 766H954Z M954.5 762.5L991.5 739L993.5 741.5L957.5 766Z",
  "M1195 630H1241L1322.5 688.5L1382.5 630H1440L1342.5 710L1354 766H1314L1305 710Z",
  "M1502.5 630H1554L1701.5 766H1661L1630 739H1461L1439 766H1397.5Z M1534 651L1480 714H1604Z M1546 630H1551L1535 652H1530Z",
];

export function Footer() {
  const token = TOKEN_CONFIGURED && explorerAddress(TOKEN_ADDRESS);
  return (
    <footer className="footer">
      <div className="wrap ftop">
        <div className="ftop__brand">
          <span className="ftop__logo">
            <Wordmark />
          </span>
          <p>Rented GPUs, paid models and on-chain intelligence, opening in stages on {activeChain.name}.</p>
          <span className="ftop__rule" aria-hidden />
        </div>
        <nav className="fcol" aria-label="Product">
          <h2 className="fcol__h">Product</h2>
          <Link href="/compute">GPU Cloud</Link>
          <Link href="/models">Models</Link>
          <Link href="/intelligence">Intelligence</Link>
        </nav>
        <nav className="fcol" aria-label="Intel">
          <h2 className="fcol__h">Intel</h2>
          <Link href="/scanner">Token Scanner</Link>
          <Link href="/wallet">Wallet Intelligence</Link>
          <Link href="/studio">AI Studio</Link>
          <Link href="/arena">Model Arena</Link>
          <Link href="/agent">Onchain Agent</Link>
          <Link href="/docs#intel">How intel works</Link>
        </nav>
        <nav className="fcol" aria-label="Reference">
          <h2 className="fcol__h">Reference</h2>
          <Link href="/docs">Docs</Link>
          <Link href="/docs#risks">Risks</Link>
          {OPERATOR && (
            <>
              <Link href="/terms">Terms</Link>
              <Link href="/privacy">Privacy</Link>
              <Link href="/refunds">Refunds</Link>
            </>
          )}
          {token && (
            <a href={token} target="_blank" rel="noreferrer">
              $SORE Token
            </a>
          )}
        </nav>
        <div className="fcol fcol--connect">
          <h2 className="fcol__h">Connect</h2>
          <ul className="social">
            {SOCIAL.map((s) => (
              <li key={s.href}>
                <a href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label} title={s.label}>
                  <svg viewBox="0 0 24 24" aria-hidden focusable="false">
                    <path d={s.path} />
                  </svg>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="fhero">
        <FooterGpu />
        <svg className="fmark" viewBox="72 624 1634 146" role="img" aria-label="SOREYA">
          {MARK.map((d, i) => (
            <path key={i} d={d} fillRule="evenodd" />
          ))}
        </svg>
      </div>

      <div className="wrap flegal">
        <span>Not investment advice. No guaranteed yield. Smart-contract risk applies.</span>
        <span className="flegal__net">
          {activeChain.name}
          <span className="flegal__slash" aria-hidden>
            /
          </span>
          <span className="mono">chain {activeChain.id}</span>
        </span>
      </div>
    </footer>
  );
}
