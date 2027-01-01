/**
 * The bottom bar's icons, drawn as the rest of Foundation's are (shell/glyphs.tsx): one hairline on a 16 px square,
 * round caps, the ink of whatever wears them (2026-12-30, Josh: "go back to a simpler design for each icon in the style
 * of the rest of foundation, and just animate them slightly with a pop of color"). One part of each, `.art-accent`, is
 * a line like the others at rest and takes the accent while the tool is pointed at (toolArt.css).
 */
import type { ReactNode } from "react";
import "./toolArt.css";

export type ToolArtId = "note" | "text" | "table" | "map" | "media" | "voice" | "app" | "slack" | "huddle" | "area" | "record-area" | "video";
/** the tools for where you are; grid, flow and free are how a section's cards lie, and the star is an empty favourites */
export type PlaceArtId = "section" | "all" | "actual" | "present" | "tools" | "neuron" | "frame" | "full" | "float" | "pin-left" | "pin-right" | "grid" | "flow" | "free" | "star";

const pane = <rect x="2" y="2.8" width="12" height="10.4" rx="1.6" />;
const corners = <path d="M2.4 5.4V3.8a1.4 1.4 0 0 1 1.4-1.4h1.6M10.6 2.4h1.6a1.4 1.4 0 0 1 1.4 1.4v1.6M13.6 10.6v1.6a1.4 1.4 0 0 1-1.4 1.4h-1.6M5.4 13.6H3.8a1.4 1.4 0 0 1-1.4-1.4v-1.6" />;

const TOOLS: Record<ToolArtId, ReactNode> = {
  note: (
    <>
      <path d="M9.4 2H4.6a1.3 1.3 0 0 0-1.3 1.3v9.4A1.3 1.3 0 0 0 4.6 14h6.8a1.3 1.3 0 0 0 1.3-1.3V5.3M5.8 8.2h4.4M5.8 10.9h2.8" />
      <path className="art-accent" d="M9.4 2v2.3a1 1 0 0 0 1 1h2.3z" />
    </>
  ),
  text: (
    <>
      <path d="M2.4 4.8V3h8v1.8M6.4 3v10M4.8 13H8" />
      <path className="art-accent is-line" d="M13 6.4V13" />
    </>
  ),
  table: (
    <>
      <rect className="art-accent" x="6.2" y="6.2" width="7.8" height="3.5" />
      {pane}
      <path d="M2 6.2h12M2 9.7h12M6.2 2.8v10.4" />
    </>
  ),
  map: (
    <>
      <path d="M8 14.2c-2.9-2.9-4.6-5.1-4.6-7.5a4.6 4.6 0 0 1 9.2 0c0 2.4-1.7 4.6-4.6 7.5z" />
      <circle className="art-accent" cx="8" cy="6.6" r="1.7" />
    </>
  ),
  media: (
    <>
      {pane}
      <path d="M2.4 11.9l3.4-3.7 2.6 2.7 1.7-1.6 3.5 3.1" />
      <circle className="art-accent" cx="10.6" cy="6" r="1.2" />
    </>
  ),
  voice: (
    <>
      <path d="M3.8 7.6a4.2 4.2 0 0 0 8.4 0M8 11.8V14" />
      <rect className="art-accent" x="6" y="2" width="4" height="7.4" rx="2" />
    </>
  ),
  app: (
    <>
      {pane}
      <path d="M2 5.8h12M10 8.3h1.8M10 10.7h1.8" />
      <rect className="art-accent" x="4.2" y="8" width="3.6" height="3" rx="0.6" />
    </>
  ),
  slack: (
    <>
      <path className="art-accent" d="M5.95 6h4.6l-.5 4h-4.6z" />
      <path d="M6.4 2.4L5 13.6M11 2.4L9.6 13.6M2.7 6h11M2.3 10h11" />
    </>
  ),
  huddle: (
    <>
      <path d="M1.8 13.2c0-2.6 1.6-4.2 4.1-4.2s4.1 1.6 4.1 4.2M10.6 3.2a2.2 2.2 0 0 1 0 4.2M12 9.4c1.4.6 2.2 1.9 2.2 3.8" />
      <circle className="art-accent" cx="5.9" cy="5.3" r="2.2" />
    </>
  ),
  area: (
    <>
      {corners}
      <rect className="art-accent" x="5.6" y="5.6" width="4.8" height="4.8" rx="0.8" />
    </>
  ),
  "record-area": (
    <>
      {corners}
      <circle className="art-accent" cx="8" cy="8" r="2.7" />
    </>
  ),
  video: (
    <>
      <rect x="1.8" y="4.2" width="8.8" height="7.6" rx="1.6" />
      <path className="art-accent" d="M10.6 7.2l3.6-2v5.6l-3.6-2z" />
    </>
  ),
};

const PLACES: Record<PlaceArtId, ReactNode> = {
  section: (
    <>
      {pane}
      <path className="art-accent is-line" d="M8 5.8v4.4M5.8 8h4.4" />
    </>
  ),
  all: (
    <>
      <path d="M3 2h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM3 9h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1zM10 9h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z" />
      <rect className="art-accent" x="9" y="2" width="5" height="5" rx="1" />
    </>
  ),
  actual: (
    <>
      <path d="M2.8 5.2l1.7-1.1v7.8M11 5.2l1.7-1.1v7.8" />
      <path className="art-accent" d="M8 6.3h.01M8 10.1h.01" />
    </>
  ),
  present: <path className="art-accent" d="M4.6 3.4v9.2a.7.7 0 0 0 1.1.6l7-4.6a.7.7 0 0 0 0-1.2l-7-4.6a.7.7 0 0 0-1.1.6z" />,
  tools: (
    <>
      <path d="M2 5h5.6M11.4 5H14M2 11h2.6M8.4 11H14" />
      <circle cx="6.5" cy="11" r="1.9" />
      <circle className="art-accent" cx="9.5" cy="5" r="1.9" />
    </>
  ),
  neuron: (
    <>
      <path d="M1.8 3.6c2.4 0 2 2.6 4 3.1M1.8 12.4c2.4 0 2-2.6 4-3.1M14.2 3.6c-2.4 0-2 2.6-4 3.1M14.2 12.4c-2.4 0-2-2.6-4-3.1" />
      <circle className="art-accent" cx="8" cy="8" r="2.5" />
    </>
  ),
  frame: (
    <>
      {corners}
      <rect className="art-accent" x="5" y="5.6" width="6" height="4.8" rx="0.8" />
    </>
  ),
  full: (
    <>
      <path d="M6.4 13.6h-4v-4M2.4 13.6l4.4-4.4" />
      <path className="art-accent is-line" d="M9.6 2.4h4v4M13.6 2.4L9.2 6.8" />
    </>
  ),
  float: (
    <>
      <path d="M4.6 6H3.2A1.2 1.2 0 0 0 2 7.2v5.6A1.2 1.2 0 0 0 3.2 14h6.6a1.2 1.2 0 0 0 1.2-1.2v-1.4" />
      <rect className="art-accent" x="6" y="2" width="8" height="7" rx="1.2" />
    </>
  ),
  "pin-left": (
    <>
      <path className="art-accent" d="M6.4 2.8v10.4H3.6A1.6 1.6 0 0 1 2 11.6V4.4a1.6 1.6 0 0 1 1.6-1.6z" />
      {pane}
    </>
  ),
  "pin-right": (
    <>
      <path className="art-accent" d="M9.6 2.8v10.4h2.8a1.6 1.6 0 0 0 1.6-1.6V4.4a1.6 1.6 0 0 0-1.6-1.6z" />
      {pane}
    </>
  ),
  grid: (
    <>
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect className="art-accent" x="9" y="2" width="5" height="5" rx="1" />
    </>
  ),
  flow: (
    <>
      <rect x="2" y="2.5" width="3.5" height="4.5" rx="1" />
      <rect x="2" y="9" width="8.5" height="4.5" rx="1" />
      <rect className="art-accent" x="7.5" y="2.5" width="6.5" height="4.5" rx="1" />
    </>
  ),
  star: <path className="art-accent" d="M8 2.2l1.75 3.6 3.95.55-2.87 2.77.7 3.93L8 11.2l-3.53 1.85.7-3.93L2.3 6.35l3.95-.55z" />,
  free: (
    <>
      <path d="M6.5 8.5H3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h5.5a1 1 0 0 1 1 1V7" />
      <rect className="art-accent" x="6.5" y="7" width="7.5" height="6.5" rx="1" />
    </>
  ),
};

export function ToolArt({ tool, size = 18 }: { tool: ToolArtId | PlaceArtId; size?: number }) {
  return (
    <svg className="tool-icon" {...{ [tool in TOOLS ? "data-tool-art" : "data-place-art"]: tool }} width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {{ ...PLACES, ...TOOLS }[tool]}
    </svg>
  );
}

export const isPlaceArt = (id: string): id is PlaceArtId => id in PLACES;
