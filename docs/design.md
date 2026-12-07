# Design

Purpose: the owner reviews each drafted travel photo post and approves it before publishing.

Idea: every draft is a postcard. The photo sits on one side, the message and hashtags on the other. The postmark is dashed until the draft is approved, then turns solid with a subtle ink-stamp transition.

## Semantic Tokens

Defined at the top of `src/style.css` using `color-scheme: light dark` and native `light-dark()` with explicit `html[data-theme="light" | "dark"]` overrides and synchronous `/theme-init.js` FOUC prevention:

- Ground & Surfaces: `--bg` (`#dfe4e2` / `#17211f`), `--surface` (`#fdfdfb` / `#24302e`), `--surface-elevated`, `--surface-recessed`
- Ink & Borders: `--ink`, `--ink-secondary`, `--muted`, `--border`, `--border-strong`
- Accent & Status: warm darkroom amber-brass `--accent` (`#8a5a14` / `#e0b36a`), `--warn-*`, `--danger`

## Typography, RTL & Layout

- 13 interface languages including right-to-left Arabic (`dir="rtl"`); all directional borders/margins use CSS logical properties (`border-inline-start`, `margin-inline-start`).
- Desktop presents one postcard with an optional Instagram feed preview toggle and the draft stack below; on phones the photo comes first and the approve button stays pinned to the bottom edge.

## Interactive & Accessibility Contract

- `.skip-link` jumps to `#main`; active navigation buttons expose `aria-current="page"`; `prefers-reduced-motion: reduce` is honored.
- Status: pending uses a dashed postmark and the "Approve" button; approved uses a solid postmark and the "Draft approved" label; review concerns use a dashed outline plus explicit text.
- Browser baseline: Baseline 2024+ (`light-dark()`, logical properties, `inert`, `aspect-ratio`).

## Do / Don't

- Do not place translated text inside the postmark SVG (length varies across 13 locales—only the product name belongs there).
- Do not replace the postcard workspace with a three-column admin layout or drift back to generic indigo accent defaults.
