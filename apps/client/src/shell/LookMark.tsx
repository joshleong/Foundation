/**
 * The shape an agent's cursor takes for what it is doing (2026-12-27, Josh: "change to thinking, or scanning larger
 * area with a flash light like animation, morphing into different visualizations"). The shapes are all here at once,
 * one on top of the other, and the look says which stands: an arrow, a bead of three dots while it thinks, a torch
 * while it looks, a nib while it writes, a ring while it listens, bars while it answers. Styles: look.css.
 */

import type { CrewLook } from "@foundation/protocol";
import "./look.css";

const INK = { fill: "var(--crew)", stroke: "var(--color-raise)", strokeWidth: 1.6, strokeLinejoin: "round" as const };

/** the shapes, with their tip at 2,2 of a 24 box */
export function LookShapes({ look, size = 24 }: { look: CrewLook | null; size?: number }) {
  return (
    <svg className="look-shapes" data-look={look ?? "none"} width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path className="look-arrow" d="M2 2 L17.5 10.5 L10.4 12.3 L7 19.5 Z" {...INK} />
      <g className="look-bead">
        <rect x="2" y="5" width="20" height="12" rx="6" {...INK} />
        {[7, 12, 17].map((x) => <circle key={x} cx={x} cy="11" r="1.6" fill="var(--color-raise)" />)}
      </g>
      <g className="look-torch">
        <path d="M2.4 8.6 L8.6 2.4 L13 8.4 L20.6 16 A2.6 2.6 0 0 1 16 20.6 L8.4 13 Z" {...INK} />
        <path d="M8.4 13 L13 8.4" stroke="var(--color-raise)" strokeWidth="1.6" />
      </g>
      <g className="look-nib">
        <path d="M2 2 L10.5 5 L20.5 15 L15 20.5 L5 10.5 Z" {...INK} />
        <path d="M2.8 2.8 L9 9" stroke="var(--color-raise)" strokeWidth="1.4" strokeLinecap="round" />
      </g>
      <g className="look-ear">
        <circle cx="11" cy="11" r="4" {...INK} />
        <circle className="look-ring" cx="11" cy="11" r="8" fill="none" stroke="var(--crew)" strokeWidth="1.6" />
      </g>
      <g className="look-voice">
        {[4, 9.5, 15].map((x) => <rect key={x} x={x} y="3" width="4" height="16" rx="2" {...INK} strokeWidth={1.2} />)}
      </g>
    </svg>
  );
}

/** the light a look throws from the cursor's tip: a cone, and the pool it makes */
export function LookLight() {
  return (
    <span className="look-light" aria-hidden>
      <span className="look-cone" />
      <span className="look-pool" />
    </span>
  );
}
