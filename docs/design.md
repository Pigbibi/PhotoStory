# Design

Purpose: the owner reviews each drafted travel photo post and approves it before publishing.

Idea: every draft is a postcard. The photo sits on one side, the message and hashtags on the other. The postmark is dashed until the draft is approved, then turns solid with a subtle ink-stamp transition.

## Semantic Tokens

`src/style.css` holds the tokens, header, forms and secondary screens; `src/postcard.css` holds the signed-out page, draft stack and review desk. Tokens are defined at the top of `src/style.css` using `color-scheme: light dark` and native `light-dark()` with explicit `html[data-theme="light" | "dark"]` overrides and synchronous `/theme-init.js` FOUC prevention:

- Ground & Surfaces: `--bg` (`#d9dfdd` / `#141c1b`), `--surface` (`#fdfdfb` / `#24302e`), `--surface-elevated`, `--surface-recessed`
- Ink & Borders: `--ink`, `--ink-secondary`, `--muted`, `--border`, `--border-strong`
- Accent & Status: deep sea green `--accent` (`#0c565b` / `#83cbc8`), used for the primary action, the current item and the postmark ink, `--warn-*`, `--danger`

## Typography, RTL & Layout

- 13 interface languages including right-to-left Arabic (`dir="rtl"`); all directional borders/margins use CSS logical properties (`border-inline-start`, `margin-inline-start`).
- Self-hosted latin subsets: Archivo for the interface, Source Serif 4 for the caption. Other scripts fall back to system fonts. Licenses sit beside the files in `src/fonts/`.
- The signed-out page is the front and back of one postcard: photo in front, message on the back, actions on the address lines.
- Desktop puts the draft stack beside the view heading, above one postcard sized to the window, so switching drafts and approving need no scroll at 1440 x 900. The card grows when warnings or a form need room.
- The photo strip runs beside the photo; framing, order and feed preview sit in one tool row under it. Crop sliders appear only when the photo is cropped.
- On phones the photo comes first and the approve button is a bar on the bottom edge.
- Settings use one column of rules with the heading beside its controls, not cards. The queue states mode, cadence and account in one line.

## Interactive & Accessibility Contract

- `.skip-link` jumps to `#main`; active navigation buttons expose `aria-current="page"`; `prefers-reduced-motion: reduce` is honored.
- Status: pending uses a dashed postmark and the "Approve" button; approved uses a solid postmark and the "Draft approved" label; review concerns use a badge on the photo strip, a dashed outline in the draft stack, and explicit text.
- Browser baseline: Baseline 2024+ (`light-dark()`, logical properties, `inert`, `aspect-ratio`).

## Do / Don't

- Do not place translated text inside the postmark SVG (length varies across 13 locales—only the product name belongs there).
- Do not replace the postcard workspace with a three-column admin layout or drift back to a card grid with pills and numbered steps.
