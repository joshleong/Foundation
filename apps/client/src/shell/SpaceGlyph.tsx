/** The same space has the same mark in the navigation tree, its tab and a link on another grid. */
import { LOCAL_GRID_ID } from "@foundation/protocol";
import type { BoardRow } from "../lib/grids";
import { useGridMark } from "../lib/gridOrder";
import { LineIcon } from "../lib/gridIcons";
import { iconForName } from "../lib/gridMarksLogic";
import { FLOWFORM } from "../backend/line";
import { ComputerGlyph, GlobeGlyph, T3Glyph } from "./glyphs";

type Size = { size?: number };
const stroke = { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function AppGlyph({ size = 16 }: Size) {
  return (
    <svg width={size} height={size} aria-hidden {...stroke}>
      <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2.2" />
      <path d="M1.8 5.8h12.4M4 4.3h.1M5.8 4.3h.1" />
      <path d="M8 7.6l.7 1.5 1.5.7-1.5.7L8 12l-.7-1.5-1.5-.7 1.5-.7z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** A new space has a kind but no id yet. */
type Space = Partial<Pick<BoardRow, "id" | "kind" | "app" | "name">>;

/**
 * A grid wears the icon its person chose, or the one its name suggests, or its kind's (2026-12-24; gridMarksLogic.ts).
 * The other kinds keep their kind's mark until one is chosen. The Beta line draws kinds only.
 */
export function SpaceGlyph({ space, size = 16 }: { space: Space } & Size) {
  const mark = useGridMark(FLOWFORM ? undefined : space.id);
  const plain = space.id && space.id !== "company" && space.id !== LOCAL_GRID_ID && (space.kind ?? "grid") === "grid";
  const icon = FLOWFORM ? null : (mark.icon ?? (plain ? iconForName(space.name) : null));
  if (icon) return <LineIcon name={icon} size={size} tint={mark.tint} />;
  return mark.tint ? <span className="space-tinted" data-tint={mark.tint}><KindGlyph space={space} size={size} /></span> : <KindGlyph space={space} size={size} />;
}

function KindGlyph({ space, size = 16 }: { space: Space } & Size) {
  if (space.id === "company") {
    return (
      <svg width={size} height={size} aria-hidden {...stroke}>
        <rect x="2.5" y="2" width="7.5" height="12" rx="1.2" />
        <path d="M10 6h2.3a1.2 1.2 0 0 1 1.2 1.2v5.6a1.2 1.2 0 0 1-1.2 1.2H9M5 5h.1M7.4 5h.1M5 7.8h.1M7.4 7.8h.1M6.25 11.1V14" />
      </svg>
    );
  }
  if (space.id === LOCAL_GRID_ID) return <ComputerGlyph size={size} />;
  if (space.kind === "app") return space.app === "t3" ? <T3Glyph size={size} /> : <AppGlyph size={size} />;
  if (space.kind === "page") return <GlobeGlyph size={size} />;
  if (space.kind === "deck") {
    return (
      <svg width={size} height={size} aria-hidden {...stroke}>
        <rect x="1.8" y="2.8" width="12.4" height="9" rx="1.8" />
        <path d="M6.6 5.1v4.4l3.8-2.2z" fill="currentColor" stroke="none" />
        <path d="M5.5 14h5" />
      </svg>
    );
  }
  if (space.kind === "note") {
    return (
      <svg width={size} height={size} aria-hidden {...stroke}>
        <rect x="3.5" y="2" width="9.5" height="12" rx="1.5" />
        <path d="M2 5h3M2 8h3M2 11h3M7.4 5.5h3M7.4 8.3h2" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} aria-hidden {...stroke}>
      <rect x="2.3" y="2.3" width="4.5" height="4.5" rx="1" />
      <rect x="9.2" y="2.3" width="4.5" height="4.5" rx="1" />
      <rect x="2.3" y="9.2" width="4.5" height="4.5" rx="1" />
      <rect x="9.2" y="9.2" width="4.5" height="4.5" rx="1" />
    </svg>
  );
}

export function ArchiveGlyph({ size = 16 }: Size) {
  return (
    <svg width={size} height={size} aria-hidden {...stroke}>
      <rect x="1.7" y="2.5" width="12.6" height="3.2" rx="1" />
      <path d="M2.8 5.7v6.2a1.6 1.6 0 0 0 1.6 1.6h7.2a1.6 1.6 0 0 0 1.6-1.6V5.7M6.5 8.7h3" />
    </svg>
  );
}

export function ContentsGlyph({ size = 16 }: Size) {
  return (
    <svg width={size} height={size} aria-hidden {...stroke}>
      <path d="M2.5 4h.4M2.5 8h.4M2.5 12h.4M6 4h7.5M6 8h7.5M6 12h5" />
    </svg>
  );
}

export function SectionGlyph({ size = 14 }: Size) {
  return (
    <svg width={size} height={size} aria-hidden {...stroke}>
      <rect x="2" y="2.6" width="12" height="10.8" rx="1.7" />
      <path d="M2 6.2h12" />
    </svg>
  );
}

export function ChevronGlyph({ size = 12 }: Size) {
  return (
    <svg width={size} height={size} aria-hidden {...stroke} viewBox="0 0 12 12">
      <path d="m4.5 2.8 3.2 3.2-3.2 3.2" />
    </svg>
  );
}
