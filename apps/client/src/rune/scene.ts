/**
 * The board, as Rune is handed it (apps/rune/src/scene.rs reads this shape;
 * keep the two in step and bump SCENE_VERSION together).
 *
 * Everything is already laid out by the store's own geometry — the same
 * functions the web renderer, the wires and the cursors read — so the two
 * engines share a card's position and snapped size. Colours arrive
 * resolved from the design tokens. Rune decides neither.
 *
 * Not every card is Rune's. Live apps, pages, machines, huddles, Slack,
 * connectors, maps and video are web content: they stay the web's own
 * components, placed over Rune's canvas as **islands** (RuneIslands.tsx) at
 * the same rects. A table is Rune's at rest and the web's while it's the card
 * in hand, so cells, formulas, ranges and menus all work. `isIsland` is
 * shared by both sides. Layouts needing SectionView leave Rune as a whole.
 */

import {
  emptyCells,
  gridCellRect,
  gridSize,
  isPanel,
  objectWorldRect,
  sectionSnap,
  sectionRestRect,
  trackOffsets,
  type AnyObject,
  type AppState,
  type Section,
  type SectionSnap,
} from "../state/store";
import { sectionInset } from "@foundation/protocol";
import { workbook } from "../engine/workbook";
import { colName, gutterRuns } from "../lib/gridLines";
import { formatValue, yearColumns } from "../lib/cellText";
import { cardChrome, removeQuestion, sectionTools, type SceneTool } from "./tools";

export const SCENE_VERSION = 6;

/** sRGB, straight alpha, 0..1 */
export type Rgba = [number, number, number, number];

/** the tokens Rune draws with (packages/ui/src/tokens.css), by the name scene.rs gives them */
export const TOKEN_VARS = {
  void: "--color-void",
  abyss: "--color-abyss",
  panel: "--color-panel",
  raise: "--color-raise",
  frost: "--color-frost",
  mist: "--color-mist",
  dim: "--color-dim",
  pulse: "--color-pulse",
  moss: "--color-moss",
  agent: "--color-agent",
  bad: "--color-bad",
  line: "--color-line",
  lineStrong: "--color-line-strong",
} as const;
export type SceneTokens = Record<keyof typeof TOKEN_VARS, Rgba>;

export type CardKind = "note" | "table" | "image";

/** a table cell that has something in it: column, row, what it shows, and whether that's a number or an error */
export interface SceneCell {
  c: number;
  r: number;
  t: string;
  n: boolean;
  e: boolean;
}

export interface SceneCard {
  id: string;
  kind: CardKind;
  x: number;
  y: number;
  w: number;
  h: number;
  s: number;
  name: string;
  text: string;
  src: string;
  agent: string;
  active: boolean;
  /** the section it's in (it travels with it while the section is dragged) */
  section: string;
  /** its chrome on hover, and whether its corner resizes it (tools.ts) */
  chrome: "" | "bar" | "icons";
  tools: SceneTool[];
  resizable: boolean;
  /** a table's size and the cells that hold something */
  cols: number;
  rows: number;
  cells: SceneCell[];
}

export interface Scene {
  version: number;
  view: { left: number; top: number; right: number };
  paper: boolean;
  readOnly: boolean;
  /** the camera is far out (`FAR_ZOOM`): a note's text is drawn as bars, its words too small to read (plan rune-frame-cost) */
  far: boolean;
  tokens: SceneTokens;
  grid: {
    w: number;
    h: number;
    cols: Array<{ at: number; len: number; label: string }>;
    rows: Array<{ at: number; len: number; label: string }>;
    lines: Array<{ x: number; y: number; len: number; vertical: boolean }>;
  };
  sections: Array<{
    id: string;
    name: string;
    x: number;
    y: number;
    w: number;
    h: number;
    coords: string;
    count: string;
    active: boolean;
    /** its toolbar (tools.ts), whether it can be dragged to another cell, what its remove confirmation asks, how many cards don't fit */
    tools: SceneTool[];
    movable: boolean;
    confirm: string;
    more: number;
  }>;
  empties: Array<{ c: number; r: number; x: number; y: number; w: number; h: number; label: string }>;
  cards: SceneCard[];
  /** where a section being dragged would land (the store's sectionDragTarget, as the web grid draws it) */
  drop: { x: number; y: number; w: number; h: number; label: string } | null;
}

export interface SceneOptions {
  insets: { left: number; top: number; right: number };
  readOnly: boolean;
  tokens: SceneTokens;
  /** Rune paints the paper (its canvas isn't see-through here) */
  paper: boolean;
  /** the camera is past FAR_ZOOM (host.ts says so as it crosses) */
  far?: boolean;
  /** The card put in use, released on Escape or a press elsewhere. */
  engaged?: string | null;
  /** the address Rune can fetch an image from, or "" when it can't (a blob: the web renderer made, a file behind a bearer) */
  imageSrc?(src: string): string;
}

const imageSrcOf = (o: AnyObject, opts: Pick<SceneOptions, "imageSrc">) => ("src" in o && "media" in o && o.media === "image" ? (opts.imageSrc ? opts.imageSrc(o.src) : o.src) : "");

type IslandOptions = Pick<SceneOptions, "imageSrc" | "engaged"> & Partial<Pick<SceneOptions, "readOnly">>;

/** The section and its cards move together when the web renderer owns the layout. */
export function webSection(section: Section, view: SectionSnap, parents: Set<string | undefined>): boolean {
  return !!section.mode || !!section.layout || !!view.pinned || parents.has(section.id)
    || view.objects.some((o) => !!o.cell || !!o.free || o.z !== undefined);
}

export function sectionParents(all: AppState["allSections"]) {
  return new Set(Object.values(all).map((s) => s.parent));
}

/** One owner per card. A press can start a drag, so only a note explicitly opened for writing leaves Rune. */
export function isIsland(st: AppState, o: AnyObject, opts: IslandOptions = {}): boolean {
  if (o.folded || isPanel(o) || "sourceTableId" in o) return true;
  const active = st.focusLevel === "object" && st.activeObjectId === o.id;
  if ("cols" in o) return active || !!o.filters?.some(Boolean) || !!o.marks?.length || !!o.showRows || !!o.colWidths?.some(Boolean) || !!o.rowHeights?.some(Boolean);
  if ("media" in o) return o.media !== "image" || !!o.note || !!o.invert || !!o.crop || !!o.stack?.length || (!!o.fit && o.fit !== "cover") || !imageSrcOf(o, opts);
  return !!o.line || !!o.ref || !!o.rich || !!o.bare || (!!o.size && o.size !== "m")
    || (active && !opts.readOnly && opts.engaged === o.id);
}

/** An overflowing section leaves whole cards for Expand. Hidden cards cannot take presses. */
function visibleCard(o: AnyObject, view: SectionSnap, section: ReturnType<typeof sectionRestRect>) {
  const r = objectWorldRect(o);
  if (!r || (view.clipped && (r.x + r.w > section.x + section.w || r.y + r.h > section.y + section.h))) return null;
  return r;
}

function tableCells(id: string, cols: number, rows: number): SceneCell[] {
  const out: SceneCell[] = [];
  const data = workbook.getTable(id);
  if (!data) return out;
  const years = yearColumns(data.cells);
  for (const [coord, cell] of data.cells) {
    const [c, r] = coord.split(",").map(Number);
    if (c >= cols || r >= rows) continue;
    const t = cell.error ? cell.error : formatValue(cell.value, years.has(c));
    if (t) out.push({ c, r, t, n: typeof cell.value === "number" && !cell.error, e: !!cell.error });
  }
  return out.sort((a, b) => a.r - b.r || a.c - b.c);
}

/** what Rune should draw for the store as it stands */
export function buildScene(st: AppState, opts: SceneOptions): Scene {
  const size = gridSize(st.grid);
  const xo = trackOffsets(st.grid.cols);
  const yo = trackOffsets(st.grid.rows);
  const sections = Object.values(st.sections);

  const lines = gutterRuns(st.grid, sections)
    .filter((g) => !g.interior)
    .map((g) =>
      g.axis === "col"
        ? { x: xo[g.index + 1], y: yo[g.from], len: yo[g.to + 1] - yo[g.from], vertical: true }
        : { x: xo[g.from], y: yo[g.index + 1], len: xo[g.to + 1] - xo[g.from], vertical: false },
    );

  const cards: SceneCard[] = [];
  const outSections: Scene["sections"] = [];
  const parents = sectionParents(st.allSections);
  for (const s of sections) {
    const view = sectionSnap(s.id);
    if (webSection(s, view, parents)) continue;
    const rect = sectionRestRect(st.grid, s);
    const count = view.objects.length + (view.host ? 1 : 0);
    let more = 0;
    for (const o of view.objects) {
      const island = isIsland(st, o, opts);
      if (island && !view.clipped) continue;
      const r = visibleCard(o, view, rect);
      if (!r) {
        more++;
        continue;
      }
      if (island) continue;
      const table = "cols" in o ? o : null;
      cards.push({
        id: o.id,
        kind: table ? "table" : "media" in o ? "image" : "note",
        x: r.x,
        y: r.y,
        // The wire, the hit area and the editor share the same fitted world rect.
        w: r.w / r.s,
        h: r.h / r.s,
        s: r.s,
        name: o.name,
        text: "text" in o && typeof o.text === "string" ? o.text : "",
        src: imageSrcOf(o, opts),
        agent: o.createdBy ?? "",
        active: st.focusLevel === "object" && st.activeObjectId === o.id,
        section: s.id,
        ...cardChrome(o, opts.readOnly),
        cols: table?.cols ?? 0,
        rows: table?.rows ?? 0,
        cells: table ? tableCells(table.id, table.cols, table.rows) : [],
      });
    }
    outSections.push({
      id: s.id,
      name: s.name,
      ...rect,
      coords: `${colName(s.c0)}${s.r0 + 1}${s.c1 !== s.c0 || s.r1 !== s.r0 ? `:${colName(s.c1)}${s.r1 + 1}` : ""}`,
      count: count ? String(count) : "",
      active: st.activeSectionId === s.id,
      tools: sectionTools(st, s, opts.readOnly),
      movable: !opts.readOnly && !s.virtual,
      confirm: removeQuestion(st, s),
      more,
    });
  }

  return {
    version: SCENE_VERSION,
    view: opts.insets,
    paper: opts.paper,
    readOnly: opts.readOnly,
    far: opts.far ?? false,
    tokens: opts.tokens,
    grid: {
      w: size.w,
      h: size.h,
      cols: st.grid.cols.map((len, i) => ({ at: xo[i], len, label: colName(i) })),
      rows: st.grid.rows.map((len, i) => ({ at: yo[i], len, label: String(i + 1) })),
      lines,
    },
    sections: outSections,
    empties: emptyCells().map(({ c, r }) => {
      const rect = gridCellRect(st.grid, c, r);
      const inset = sectionInset(st.grid);
      return { c, r, x: rect.x + inset, y: rect.y + inset, w: rect.w - inset * 2, h: rect.h - inset * 2, label: `${colName(c)}${r + 1}` };
    }),
    cards,
    drop: dropTarget(st),
  };
}

/** the cell (or the band along an edge of the board) a dragged section would land in, as GridViewport draws it */
function dropTarget(st: AppState): Scene["drop"] {
  const t = st.sectionDragTarget;
  if (!t) return null;
  if (t.edge) {
    const size = gridSize(st.grid);
    const band = 120;
    const r =
      t.edge === "left" ? { x: -band - 12, y: 0, w: band, h: size.h }
      : t.edge === "right" ? { x: size.w + 12, y: 0, w: band, h: size.h }
      : t.edge === "top" ? { x: 0, y: -band - 12, w: size.w, h: band }
      : { x: 0, y: size.h + 12, w: size.w, h: band };
    return { ...r, label: t.label ?? `Append along the ${t.edge} of the board` };
  }
  const r = gridCellRect(st.grid, t.c, t.r);
  return { x: r.x + 6, y: r.y + 6, w: r.w - 12, h: r.h - 12, label: t.label ?? "" };
}

/**
 * What's under a point of the grid's world, by the same rects Rune draws:
 * the topmost card, else the section whose paper it's on. The camera and its
 * gestures stay in the client for both engines, and ask this where the web
 * renderer asks the DOM. (An island answers for itself: it's in the DOM.)
 */
export function hitWorld(st: AppState, x: number, y: number, opts: IslandOptions = {}): { section: string | null; object: string | null } {
  const inside = (r: { x: number; y: number; w: number; h: number }) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const parents = sectionParents(st.allSections);
  for (const s of Object.values(st.sections)) {
    const rect = sectionRestRect(st.grid, s);
    if (!inside(rect)) continue;
    const view = sectionSnap(s.id);
    if (webSection(s, view, parents)) continue;
    for (let i = view.objects.length - 1; i >= 0; i--) {
      const o = view.objects[i];
      if (isIsland(st, o, opts)) continue;
      const r = visibleCard(o, view, rect);
      if (r && inside(r)) return { section: s.id, object: o.id };
    }
    return { section: s.id, object: null };
  }
  return { section: null, object: null };
}
