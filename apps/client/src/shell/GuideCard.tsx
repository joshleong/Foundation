/**
 * A guide card (Josh, 2026-12-09: "show errors and warnings and next steps as cards with illustrations and
 * animations to help guide them along"; "the error should have a card first of all that is dismissible").
 * One card says one situation: a small drawing of what to do at its left, a title, the words, a short numbered
 * list, one action and one quiet second action, and a cross when it can be put away.
 *
 * The drawing is in the glyph set's stroke (shell/glyphs.tsx) and moves three times, then rests on its end state
 * (taste: nothing moves at rest). The tone's colour is on the drawing's one accent line and nowhere else.
 */
import type { ButtonHTMLAttributes, HTMLAttributes } from "react";
import "./guidecard.css";

export type GuideTone = "error" | "warn" | "next" | "ok";
/** the drawing: one per situation */
export type GuideArt = "key-in" | "key-off" | "plug" | "switch" | "lock" | "coin" | "tick" | "next" | "alert";

export interface Guide {
  tone: GuideTone;
  /** the server's short name for the situation, when it gave one */
  code?: string;
  title: string;
  body: string;
  steps?: string[];
  action?: { label: string; onPress(): void };
  secondary?: { label: string; onPress(): void };
  /** the drawing, when the tone's own isn't the one */
  art?: GuideArt;
}

const TONE_ART: Record<GuideTone, GuideArt> = { error: "alert", warn: "alert", next: "next", ok: "tick" };

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

/** a key, bow at the left, bit at the right (drawn about y = 24) */
const KEY = (
  <>
    <circle cx="9" cy="24" r="4.5" />
    <path d="M13.5 24H27M21 24v4M25 24v3" />
  </>
);
/** the slot a key goes into */
const SLOT = (
  <>
    <rect x="31" y="13" width="13" height="22" rx="3" />
    <path d="M35 24h5" />
  </>
);

function Art({ art }: { art: GuideArt }) {
  switch (art) {
    case "key-in": // paste the key: it slides into the slot
      return (
        <>
          {SLOT}
          <g className="guide-a guide-key-in">{KEY}</g>
        </>
      );
    case "key-off": // the key isn't known: it goes in and comes back out
      return (
        <>
          {SLOT}
          <g className="guide-a guide-key-off">{KEY}</g>
        </>
      );
    case "plug": // can't reach: the plug stops short of the socket
      return (
        <>
          <rect x="35" y="13" width="10" height="22" rx="3" />
          <path d="M38.5 20.5h2M38.5 27.5h2" />
          <g className="guide-a guide-plug">
            <path d="M3 24h7M10 18.5h8.5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H10zM20.5 21h4.5M20.5 27h4.5" />
          </g>
        </>
      );
    case "switch": // the API is off: the switch goes on
      return (
        <>
          <rect x="9" y="15" width="30" height="18" rx="9" />
          <circle className="guide-a guide-switch" cx="30" cy="24" r="5" />
        </>
      );
    case "lock": // restricted: the shackle lifts
      return (
        <>
          <rect x="13" y="23" width="22" height="16" rx="3" />
          <path d="M24 29.5v3.5" />
          <path className="guide-a guide-lock" d="M17.5 23v-5.5a6.5 6.5 0 0 1 13 0V23" />
        </>
      );
    case "coin": // billing: a coin turns
      return (
        <g className="guide-a guide-coin">
          <circle cx="24" cy="24" r="12" />
          <path d="M24 18.5v11M20.5 21.5h5" />
        </g>
      );
    case "tick": // done: the tick draws itself
      return (
        <>
          <circle cx="24" cy="24" r="13" className="guide-still" />
          <path className="guide-a guide-draw" pathLength={1} d="M17 24.5l5 5 9.5-10.5" />
        </>
      );
    case "next": // the next step: an arrow to where to go
      return (
        <>
          <circle cx="39" cy="24" r="4" className="guide-still" />
          <g className="guide-a guide-next">
            <path d="M8 24h19M21 18l6 6-6 6" />
          </g>
        </>
      );
    default: // a warning, or an error with no drawing of its own
      return (
        <>
          <path d="M24 9.5L40 37H8z" className="guide-still" />
          <path className="guide-a guide-draw" pathLength={1} d="M24 19.5v8.5" />
          <path className="guide-a" d="M24 32.2v.3" />
        </>
      );
  }
}

/** the drawing alone, 48 px (also shown on #/design) */
export function GuideArtwork({ art, size = 48 }: { art: GuideArt; size?: number }) {
  return (
    <svg className="guide-art" width={size} height={size} viewBox="0 0 48 48" aria-hidden {...S}>
      <Art art={art} />
    </svg>
  );
}

type DataAttrs = { [K in `data-${string}`]?: string | boolean };

export interface GuideCardProps extends Omit<HTMLAttributes<HTMLDivElement>, "role" | "children">, DataAttrs {
  guide: Guide;
  /** given, the card has a cross that puts it away */
  onDismiss?: () => void;
  /** more for the action's button: a test hook, or held while it works */
  actionProps?: ButtonHTMLAttributes<HTMLButtonElement> & DataAttrs;
}

export function GuideCard({ guide, onDismiss, actionProps, className, ...rest }: GuideCardProps) {
  const { tone, code, title, body, steps, action, secondary } = guide;
  return (
    // a press on it never drags the pane it sits in
    <div {...rest} className={`guide-card is-${tone}${className ? ` ${className}` : ""}`} role={tone === "error" ? "alert" : "status"} data-guide={tone} data-guide-code={code} onPointerDown={(e) => e.stopPropagation()}>
      <GuideArtwork art={guide.art ?? TONE_ART[tone]} />
      <div className="guide-text">
        <b className="guide-title">{title}</b>
        <p className="guide-body">{body}</p>
        {steps && steps.length > 0 && (
          <ol className="guide-steps">
            {steps.map((s, i) => (
              <li key={i}>
                <span aria-hidden>{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        )}
        {(action || secondary) && (
          <span className="guide-acts">
            {action && (
              <button type="button" className="f-pill is-accent" onClick={action.onPress} data-guide-action {...actionProps}>
                {action.label}
              </button>
            )}
            {secondary && (
              <button type="button" className="crew-row-btn" onClick={secondary.onPress} data-guide-secondary>
                {secondary.label}
              </button>
            )}
          </span>
        )}
      </div>
      {onDismiss && (
        <button type="button" className="guide-dismiss" onClick={onDismiss} aria-label="Dismiss" data-guide-dismiss>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden {...S}>
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
      )}
    </div>
  );
}
