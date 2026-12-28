# SOREYA design system (v2, computational editorial)

**Design Read:** an immersive marketing home plus app screens for X Layer token holders, in an experimental computational editorial language.
**Dials:**
- **Home:** ENERGY 3 / RHYTHM 3 / MOTION 3. Asymmetric, varied sections; one pinned, scroll-scrubbed sequence.
- **App pages:** ENERGY 2 / RHYTHM 2 / MOTION 2. A consistent data-headline pattern.

I toured every page of corbel.finance (home, the 5 layer pages, docs, security, analytics, roadmap, changelog, status, the app sections, legal, mobile) and used it as a quality benchmark only. SOREYA's signatures are its own:
- live data sentences set against one oversized figure.

## v2 signatures
| Piece | What it shows (real data only) | Motion |
|---|---|---|
| **Data headline** (`DataHead`) | The H1 is a live sentence built from contract reads, beside one oversized mint figure | Shows skeletons while loading; the figure is omitted (not faked) when no wallet is connected |
| **Kinetic headlines** (`Split.tsx`) | Section statements | Words rise out of masks in sequence on entering view. JS-gated (`html.js`) so text is visible without JavaScript. |
| **Route transition** (`template.tsx`) | Navigation | A 1px mint scan line sweeps the viewport and the page rises 10px |
| **Microinteractions** | Buttons, nav, index rows | The button fill sweeps in from the left; the nav underline grows; index rows shift and their contract-function key turns mint |

Motion engine: `lib/motion.ts`, with no dependencies. It runs one shared rAF-throttled scroll loop and uses IntersectionObserver for reveals and for pausing off-screen canvas work. There is at most one pinned section per page, and parallax applies to decorative layers only, never body copy.

## Color
| Token | Value | Use (one-line reason) |
|---|---|---|
| `--bg` | `#080808` | Neutral black page. Brand-specified; true neutral keeps the mint accent the only hue. |
| `--s1` | `#171717` | Panels, readouts, tables. One step up from the page so surfaces read without shadows. |
| `--s2` | `#202020` | Selected options, inactive bars, buttons. Second elevation step. |
| `--line` | `#303030` | All borders and dividers. Hairline structure replaces shadow and glow. |
| `--mint` | `#55E6A5` | **Accent, used only for** primary actions, earning/live state, focus, and the single focal figure per screen. |
| `--text` | `#F5F5F5` | Primary text. 18.6:1 on `--bg`. |
| `--muted` | `#999999` | Secondary text. 7.0:1 on `--bg`, 5.9:1 on `--s1`, 5.3:1 on `--s2` (all pass AA). |
| `--warn` | `#E8B65A` | Warm-up state (status text and the lit cores of a warming GPU) and warnings only. |
| `--danger` | `#F0716B` | Errors and destructive actions only. |

There are no gradients except the loading skeleton shimmer, no glow, and no colored shadows. Glass appears on exactly one element, the sticky nav, so content reads beneath it while scrolling.

## Typography
| Role | Face | Reason |
|---|---|---|
| Display | **Unbounded** 300/400 | Wide, engineered letterforms read like hardware model plates. Used light and large only (headlines, menu). |
| Body / UI | **IBM Plex Sans** 400/500/600 | Drawn for engineering contexts; neutral, highly legible at 14 to 16px. |
| Data | **IBM Plex Mono** 400/500 | Tabular figures for on-chain values only. It is not used for section labels. |

Scale: `ty-hero` clamp(38→74px), `ty-1` clamp(30→52px), `ty-2` clamp(24→36px), `ty-3` 18px/600, body 16px/1.55, labels 13px. All fonts load via `next/font` (self-hosted, `display: swap`).
Class names use a `ty-` prefix because Tailwind v4 reserves `h-1`, `h-2` and so on as height utilities.

## Identity motif
   - **Fleet rows:** the slot's share of the 20M wallet cap.

   Every die is labelled VIRTUAL.
2. **No section codes.** Sections are introduced by their own statement or a plain heading. There are no numbered prefixes, eyebrow labels or mint-square bullets; page names on app screens are a plain sans heading above the live data sentence.

## Shape, spacing, elevation
- **Radii:** `4px` for controls and chips, `10px` for panels; pills only on 6px status dots. Two radii keep inputs, cards and status visibly distinct.
- **Spacing:** 4 · 8 · 12 · 16 · 20 · 28 · 48 · 72+. Sections are separated by `clamp(80px, 12vw, 160px)` of structural whitespace.
- **Elevation:** surface steps and borders only, no drop shadows.

## Components

## Motion
| Token | Value |
|---|---|
| `--t-fast` | 140ms (hover, press) |
| `--t-base` | 220ms (menu, segment) |
| `--t-slow` | 520ms (reveal, meters, core fill) |
| `--ease` | cubic-bezier(0.2, 0.7, 0.1, 1) |

Every animation has a stated purpose:
- **Route transitions** (`app/template.tsx`, 420ms fade and rise): mark the change of place.
- **Section reveals:** run once, on entering view.
- **Die trace draw-on:** plays once on the Home hero.

Under `prefers-reduced-motion: reduce`, every transition and animation is cut to zero, reveals render in their final state, trace draw-on is skipped, and the scan line is removed.

## Accessibility
- Skip link, landmarks, `lang`, and a page title template.
- Visible 2px mint `:focus-visible` ring on every control, verified by keyboard tabbing.
- Native buttons and links throughout, with `aria-current` for nav and contents and `role="radiogroup"`/`radio` with `aria-checked` on selectors.
- `role="progressbar"` with values on meters, captions on tables, and `aria-live` on transaction status.
- Charts are `aria-hidden` with an equivalent data table.
- Touch targets are at least 36px (buttons 46px).
- Contrast passes AA for all text. Inactive steps change colour instead of fading.

## Content rules
- Loading uses skeletons, and empty or error states name the cause and the next action.
- The virtual-GPU disclosure appears on every page (top bar), on Home and in Docs.

## Logo
**Decision (owner-approved):** the brand mark is the type-only "SOREYA" wordmark, set in Unbounded 400 with 0.14em tracking in the header and Unbounded 300 as the large footer mark. There is no separate logo graphic. If a logo file is ever added at `web/public/brand/soreya-logo.svg`, `components/Wordmark.tsx` will use it automatically.

## Anti-slop Delivery Gate report
| Rule | Result | Evidence |
|---|---|---|
| R-02 | PASS | No em dashes in UI text; a grep over `src` finds none outside the generated ABI. |
| R-03 | PASS | 375px viewport: `scrollWidth == innerWidth` on Home and Docs; the mobile sheet is checked. |
| R-17/R-18/R-38/C-5 | PASS | Every figure comes from contract or RPC reads; there are no testimonials. |
| R-23 | PASS | Logo not invented: the type-only wordmark is the owner-approved brand mark. |
| R-25 | PASS | Contrast table above; inactive cycle steps fixed from opacity to colour. |
| R-32/R-39 | PASS | Keyboard tabbing shows the focus ring. Escape closes the menu. Reduced motion is honoured. |
| R-35 | PASS | `next build` passes, all 7 routes return 200, and there are no console errors on the production build. |
| R-36/R-40 | PASS | No fabricated claims; no performance numbers reported. |

- No gradients or glow.
- Mono is used only for on-chain data, addresses and code.
- No background grid.
- Arrows appear on only the two primary forward CTAs.
- No capsule badges.
- Glass on the nav only.

- The dials are declared above.
- Each screen has one focal element: the hero die, the claimable figure, the order ticket or the earning count.
- Mint is the only accent.

- Home sections vary their composition: split hero, joined strip, pinned two-column cycle, rack list, numbered rules list, split token panel, full-width close.
- Two radii; specific CTAs; no buzzwords.
- Not a clone of Corbel or any other product: different type, motif, layout and section structure.

## Structure

- Public site: Home, Compute, Models, Intelligence, Docs, plus the chamfered Launch App key and the GPU footer.
- App: `/app` and every tool, inside `AppShell`. The current tool reads as a card seated in a chassis; one sliding seat with mint contacts.
- App styles use `@container ws`, so tools respond to the workspace, not the window. All CSS loads through `src/app/styles.css`.

## Visual rules

- One renderer (`src/lib/die`): WebGL2, rectangular softboxes, height-field shadows. It falls back to a 2D wafer.
- The hero wafer is the GPU provider's live catalogue: one die per type, height is memory, mint means one is free. It stays flat with no data.
- The photographic card's fans turn only while at least one GPU type is free.
- Mint marks live state, the current item and the primary action. Amber means blocked.
- A closed feature lists what it is waiting for. No placeholder numbers.
