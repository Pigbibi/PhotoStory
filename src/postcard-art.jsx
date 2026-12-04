import React from "react";

// Small decorative illustration for the views that have no draft to show.
// It borrows the review desk's postage language: perforated stamp frame,
// dashed postmark, and a blank card. The surrounding copy stays the only
// accessible content, so the SVG never competes with the real message.
const POSTCARD_KINDS = new Set(["empty", "outage", "loading"]);

// Fixed bilingual artwork, not interface copy: 退回 / RETURN TO SENDER.
// The postmark is decorative and aria-hidden, so it is not translated.
const OUTAGE_STAMP = "\u9000\u56de / RETURN TO SENDER";

export function PostcardArt({ kind = "empty" }) {
  const mode = POSTCARD_KINDS.has(kind) ? kind : "empty";
  return (
    <svg
      className={`postcard-art postcard-art-${mode}`}
      data-kind={mode}
      viewBox="0 0 220 120"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <rect className="postcard-art-card" x="8" y="6" width="204" height="108" rx="7" />
      <path className="postcard-art-divider" d="M140 10v100" />
      <rect className="stamp postcard-art-stamp" x="168" y="16" width="36" height="44" rx="2" />
      <rect className="postcard-art-stamp-window" x="174" y="22" width="24" height="32" rx="1" />
      {mode === "loading" && (
        <rect
          className="postcard-art-shimmer-band"
          x="18"
          y="10"
          width="44"
          height="100"
          rx="5"
        />
      )}
      {mode === "outage" && (
        <g className="postmark postcard-art-postmark">
          <circle cx="90" cy="60" r="47" />
          <circle cx="90" cy="60" r="36" />
          <text x="90" y="63" textLength="66" lengthAdjust="spacingAndGlyphs">
            {OUTAGE_STAMP}
          </text>
        </g>
      )}
    </svg>
  );
}

export default PostcardArt;
