/**
 * What the bottom bar adds, each as one solid object (2026-12-28, Josh: "they need to be more singular objects to be
 * clearer as to what they are … use one primary color … just a hint of color one accent color"): a sheet, a table, a
 * picture, a pin. One ink, cut through where the object is open, a little thickness behind it, and one small part in
 * the accent. Pointed at, each does what its tool does (toolArt.css). Drawn from numbers, so it is sharp at any zoom.
 */
import type { ReactNode } from "react";
import "./toolArt.css";

export type ToolArtId = "note" | "text" | "table" | "map" | "media" | "voice" | "app" | "slack" | "huddle" | "area" | "record-area" | "video";
/** the tools for where you are: the same objects, with no accent (they are about what is there already) */
export type PlaceArtId = "section" | "all" | "present" | "tools" | "neuron" | "frame" | "full" | "float" | "pin-left" | "pin-right";

/** `solid` has the thickness; `on` lies on its face: cuts (.art-cut, .art-stroke) and the accent (.art-accent) */
interface Art { solid: ReactNode; on?: ReactNode }

const cells = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => ({ i: r * 3 + c, x: 5.5 + c * 5.4, y: 10.2 + r * 3.8 })));

const TOOLS: Record<ToolArtId, Art> = {
  note: {
    solid: <path d="M7.5 3h8.7l5.3 5.3v11.2a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2v-14.5a2 2 0 0 1 2-2z" />,
    on: (
      <>
        <path className="art-accent" d="M16.2 3l5.3 5.3h-3.8a1.5 1.5 0 0 1-1.5-1.5z" />
        <path className="art-stroke is-0" pathLength={1} d="M9 11.4h9" />
        <path className="art-stroke is-1" pathLength={1} d="M9 14.7h9" />
        <path className="art-stroke is-2" pathLength={1} d="M9 18h5" />
      </>
    ),
  },
  text: {
    solid: <path d="M3.5 4h15.5v5h-2.8l-.6-1.9h-2.7v11.6l2.2.7v2.1h-7.7v-2.1l2.2-.7v-11.6h-2.7l-.6 1.9h-2.8z" />,
    on: <rect className="art-accent" x="21" y="9" width="2.2" height="12.5" rx="1.1" />,
  },
  table: {
    solid: <rect x="3.3" y="4" width="19.4" height="18" rx="2.4" />,
    on: <>{cells.map((c) => <rect key={c.i} className={`${c.i === 4 ? "art-accent" : "art-cut"} is-${c.i}`} x={c.x} y={c.y} width="4.2" height="2.7" rx="0.5" />)}</>,
  },
  map: {
    solid: <path d="M13 2.6a7.4 7.4 0 0 1 7.4 7.4c0 4.9-4.9 8-7.4 12.4c-2.5-4.4-7.4-7.5-7.4-12.4a7.4 7.4 0 0 1 7.4-7.4z" />,
    on: (
      <>
        <circle className="art-cut" cx="13" cy="10" r="3.7" />
        <circle className="art-accent" cx="13" cy="10" r="1.9" />
      </>
    ),
  },
  media: {
    solid: <rect x="2.8" y="4.4" width="20.4" height="17.2" rx="2.4" />,
    on: (
      <>
        <rect className="art-cut" x="5.1" y="6.7" width="15.8" height="12.6" rx="0.8" />
        <circle className="art-accent" cx="16.6" cy="10.6" r="1.9" />
        <path className="art-ink" d="M5.1 18.5v-1.9l4.4-4.9 4 4.3 2.1-2.1 5.3 4.9v.2a.3.3 0 0 1-.3.3h-15.2a.3.3 0 0 1-.3-.8z" />
      </>
    ),
  },
  voice: {
    solid: (
      <>
        <rect x="8.8" y="2.6" width="8.4" height="12.8" rx="4.2" />
        <path className="is-stroke" d="M5.6 11.4a7.4 7.4 0 0 0 14.8 0M13 18.8v2.8M9.4 21.8h7.2" />
      </>
    ),
    on: (
      <>
        <path className="art-stroke is-0" pathLength={1} d="M11 7h4" />
        <rect className="art-accent" x="11" y="9.8" width="4" height="2.2" rx="1.1" />
      </>
    ),
  },
  app: {
    solid: <rect x="2.8" y="4" width="20.4" height="18" rx="2.4" />,
    on: (
      <>
        <rect className="art-cut" x="5" y="9.4" width="16" height="10.4" rx="0.8" />
        <path className="art-stroke is-dots" d="M6 6.7h.01M9 6.7h.01" />
        <rect className="art-accent" x="7" y="11.4" width="5.4" height="6.4" rx="0.7" />
        <path className="art-ink is-stroke is-words" d="M14.8 12.6h4M14.8 15.6h2.6" />
      </>
    ),
  },
  slack: {
    solid: <path className="is-stroke is-bold" d="M10.2 5.4l-2.2 15.4M17 5.4l-2.2 15.4M4.7 10.3h15.4M4 16h15.4" />,
    on: <circle className="art-accent" cx="21.7" cy="5.2" r="2.5" />,
  },
  huddle: {
    solid: (
      <>
        <g className="is-back">
          <circle cx="18.4" cy="8.6" r="3.2" />
          <path d="M17.6 13.4c4-.5 6.4 2.2 6.4 6.6a1 1 0 0 1-1 1h-5z" />
        </g>
        <g className="is-front">
          <circle cx="10" cy="8.4" r="4" />
          <path d="M2.8 20.4c0-4.4 2.9-6.7 7.2-6.7s7.2 2.3 7.2 6.7a1.2 1.2 0 0 1-1.2 1.2h-12a1.2 1.2 0 0 1-1.2-1.2z" />
        </g>
      </>
    ),
    on: <circle className="art-accent" cx="10" cy="17.8" r="1.7" />,
  },
  area: {
    solid: <path className="is-stroke" d="M4 8.6v-2.6a2 2 0 0 1 2-2h2.6M17.4 4h2.6a2 2 0 0 1 2 2v2.6M22 17.4v2.6a2 2 0 0 1-2 2h-2.6M8.6 22h-2.6a2 2 0 0 1-2-2v-2.6" />,
    on: <rect className="art-accent" x="9" y="9" width="8" height="8" rx="1.4" />,
  },
  "record-area": {
    solid: <path className="is-stroke" d="M4 8.6v-2.6a2 2 0 0 1 2-2h2.6M17.4 4h2.6a2 2 0 0 1 2 2v2.6M22 17.4v2.6a2 2 0 0 1-2 2h-2.6M8.6 22h-2.6a2 2 0 0 1-2-2v-2.6" />,
    on: <circle className="art-accent" cx="13" cy="13" r="4.4" />,
  },
  video: {
    solid: (
      <>
        <rect x="2.6" y="6.4" width="14.6" height="13.2" rx="2.6" />
        <path d="M18.6 11.6l4-2.7a.6.6 0 0 1 1 .5v7.2a.6.6 0 0 1-1 .5l-4-2.7z" />
      </>
    ),
    on: <circle className="art-accent" cx="6.9" cy="10.7" r="1.8" />,
  },
};

const corners = "M4 9.4v-3.4a2 2 0 0 1 2-2h3.4M16.6 4h3.4a2 2 0 0 1 2 2v3.4M22 16.6v3.4a2 2 0 0 1-2 2h-3.4M9.4 22h-3.4a2 2 0 0 1-2-2v-3.4";
const panel = <rect x="3" y="4.4" width="20" height="17.2" rx="2.4" />;
const PLACES: Record<PlaceArtId, Art> = {
  section: { solid: panel, on: <path className="art-stroke is-plus" d="M13 9v8M9 13h8" /> },
  all: { solid: <><rect x="3.4" y="3.4" width="8.6" height="8.6" rx="1.6" /><rect x="14" y="3.4" width="8.6" height="8.6" rx="1.6" /><rect x="3.4" y="14" width="8.6" height="8.6" rx="1.6" /><rect x="14" y="14" width="8.6" height="8.6" rx="1.6" /></> },
  present: { solid: <path d="M7 5.2a1.4 1.4 0 0 1 2.1-1.2l12.6 7.8a1.4 1.4 0 0 1 0 2.4l-12.6 7.8a1.4 1.4 0 0 1-2.1-1.2z" /> },
  tools: { solid: <><path className="is-stroke" d="M4 7.6h18M4 18.4h18" /><circle cx="16.4" cy="7.6" r="3.3" /><circle cx="9.6" cy="18.4" r="3.3" /></> },
  neuron: { solid: <><circle cx="13" cy="13" r="4.6" /><path className="is-stroke" d="M3 5.6c3.6 0 3.4 4.6 6.2 5.6M3 20.4c3.6 0 3.4-4.6 6.2-5.6M23 5.6c-3.6 0-3.4 4.6-6.2 5.6M23 20.4c-3.6 0-3.4-4.6-6.2-5.6" /></> },
  frame: { solid: <><path className="is-stroke" d={corners} /><rect x="8.6" y="8.6" width="8.8" height="8.8" rx="1.4" /></> },
  full: { solid: <path className="is-stroke" d="M15 4h7v7M22 4l-7 7M11 22h-7v-7M4 22l7-7" /> },
  float: { solid: <><path className="is-back" d="M3 11a2 2 0 0 1 2-2h3v6a3 3 0 0 0 3 3h6v2.6a2 2 0 0 1-2 2h-10a2 2 0 0 1-2-2z" /><rect className="is-front" x="10" y="3.4" width="13" height="12.6" rx="2" /></> },
  "pin-left": { solid: panel, on: <rect className="art-cut" x="11" y="6.8" width="9.6" height="12.4" rx="0.8" /> },
  "pin-right": { solid: panel, on: <rect className="art-cut" x="5.4" y="6.8" width="9.6" height="12.4" rx="0.8" /> },
};

/** how thick it is: the solid again, a step further each time (px of the 28 × 28 drawing) */
const DEPTH = [2, 1.6, 1.2, 0.8, 0.4];

export function ToolArt({ tool, size = 28 }: { tool: ToolArtId | PlaceArtId; size?: number }) {
  const { solid, on } = { ...PLACES, ...TOOLS }[tool];
  return (
    <svg className="tool-model" {...{ [tool in TOOLS ? "data-tool-art" : "data-place-art"]: tool }} width={size} height={size} viewBox="0 0 28 28" aria-hidden>
      <g className="art-object">
        <g className="art-depth">{DEPTH.map((d) => <g key={d} transform={`translate(${d} ${d})`}>{solid}</g>)}</g>
        <g className="art-face">{solid}</g>
        {on}
      </g>
    </svg>
  );
}

export const isPlaceArt = (id: string): id is PlaceArtId => id in PLACES;
