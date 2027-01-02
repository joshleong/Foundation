/**
 * App layout state — one spreadsheet-like Grid of sections.
 *
 * The workspace is a single Grid with column/row tracks (like a spreadsheet).
 * Sections occupy rectangular spans of tracks; splitting a section subdivides
 * a track (shifting/widening every other section that touches it), and
 * resizing a track resizes every section in it. Each section is its own
 * nested grid holding primitives (tables, maps), fitted to its body (it never
 * scrolls; Expand opens it as its own grid at full size). The viewport
 * camera snaps to sections, track bands, or the whole grid.
 */

import { useSyncExternalStore } from "react";
import { CHART_H, CHART_W, tableRowsShown, VECTOR_ART, gridPlaceFrom, cellRef, LAYOUT_GAP_DEFAULT, modePlacesFrom, modeSwitch, NODE_H, NODE_W, sameLayout, sectionLayoutFrom, type GridPlace, type ModePlaces, type SectionLayout, type SectionMode } from "@foundation/protocol";
import { BAND_PX, openTrack, ROOM_INSET, roomOf, runOf, sectionInset, stretchBy, trackPx, withRoom, type GridRoom, type LineStretch } from "@foundation/protocol";
import { moved, orderBetween, slotAt, wrap, type FlowItem } from "../lib/flowWrap";
import { flowScrollGoal, flowScrollOf, setFlowScroll } from "../lib/flowScroll";
import { FLOWFORM } from "../backend/line";
import { arrange, carryTo, cellAtPx, cellsUnder, firstFree, gridSpec, rectOf, spanOf, spanPx, tidy, type Cell, type GridSpec, type Item, block, reachOf } from "../lib/cellGrid";
import { byAge, flowBlock, Seats, standersOf, type Block, type Rect, type Stand, type Stander, type StandSide } from "../lib/marginNotes";
import type { QuickHow, TableCopiedFrom } from "@foundation/protocol";
import { cutOutOf, putBackOf } from "@foundation/protocol";
import { borderCellFormats, patchCellFormats, placeCellFormats, remapCellFormats, type CellFormatPatch, type CellFormats, type EdgeKind } from "@foundation/protocol";
import { CHECKLIST_H, CHECKLIST_W, CITY_CARD_H, CITY_CARD_W, REVIEW_H, REVIEW_W, TOOL_H, TOOL_W } from "@foundation/protocol";
import type { CellMark, CellMerge, CellTest, ColumnType, MapPlace, TableFreeze } from "@foundation/protocol";
import { compareForSort, looksLikeHeader, passesTest, readMarks, readMerges, remapMarks, shiftMerges, TABLE_MAX_COLS, TABLE_MAX_ROWS, TABLE_SHOWN, withMerge, withoutMerges } from "@foundation/protocol";
import { shiftRaw } from "../sheets/sheetOps";
import { isHostable, TEXT_PX, TEXT_PX_MAX, TEXT_PX_MIN, type GridTracks, type HuddleState, type LinkDoc, type MediaDoc, type NotePoint, type NoteSide, type NoteSize, type PanelDoc, type MarkTone, type TableFeed, type TextFont, type TextVoice, type TextFx, type TextList } from "@foundation/protocol";
import { workbook } from "../engine/workbook";
import { sectionStartDefault, type SectionStart } from "../lib/sectionStart";
import { nextName } from "../lib/nextName";
import { canPile, onMiddle, pileUnderNote, topOf, turned } from "../lib/notePile";
import { addToStack, applyPatch, canStack, pictures, setView, showPicture, stepStack, takeOut, type PictureView } from "../lib/mediaStack";

let idCounter = 0;
export function uid(prefix: string): string {
  return `${prefix}_${++idCounter}_${Math.random().toString(36).slice(2, 7)}`;
}

// ---------- types ----------

interface ObjectBase {
  id: string;
  sectionId: string;
  name: string;
  /** content-space position — used only while floating */
  x: number;
  y: number;
  /** false = docked into the section's flow grid, true = free position */
  float: boolean;
  bornAt: number;
  /** the crew agent that made it (protocol ObjectBaseDoc.createdBy); people's cards leave it unset */
  createdBy?: string;
  /** pinned to its section: out of the flow, spanning the section on its own paper (protocol ObjectBaseDoc.pinned) */
  pinned?: boolean;
  /** docked to its section's left or right edge, the section's height (protocol ObjectBaseDoc.side) */
  side?: "left" | "right";
  /** minimized to its title bar (protocol ObjectBaseDoc.folded) */
  folded?: boolean;
  /** unlocked: floating over the other cards, which don't make room for it (protocol ObjectBaseDoc.free) */
  free?: boolean;
  /** its place in its section's flow, where a person put it (protocol ObjectBaseDoc.flowAt); unset, when it was made */
  flowAt?: number;
  /** its cell in a Grid section, where a person put it (protocol ObjectBaseDoc.cell; read through gridPlaceFrom) */
  cell?: GridPlace;
  /** where it stood in the other modes of its section (protocol ObjectBaseDoc.modePlace; written by modeSwitch) */
  modePlace?: ModePlaces;
  /** in front of the cards with a lower one, where cards lie over each other (protocol ObjectBaseDoc.z) */
  z?: number;
}

export interface TableMeta extends ObjectBase {
  cols: number;
  rows: number;
  /** written by older builds (protocol TableDoc.w/h); not read: a table is as large as its cells */
  w?: number;
  h?: number;
  /** a long table shown short: the rows on its card, and whether it is open (protocol TableDoc.showRows) */
  showRows?: number;
  allRows?: boolean;
  /** blocks of cells drawn as one (protocol TableDoc.merges; read them with readMerges) */
  merges?: CellMerge[];
  /** the lens on what's wired into it (protocol TableDoc.feed; the server fills the table through it, flows.ts) */
  feed?: TableFeed;
  /** what each column holds, by index (protocol TableDoc.colTypes; unset or null: text) */
  colTypes?: (ColumnType | null)[];
  /** each column's filter, by index (protocol TableDoc.filters): rows that fail it are hidden, never removed */
  filters?: (CellTest | null)[];
  /** conditional marks (protocol TableDoc.marks) */
  marks?: CellMark[];
  /** its columns' widths and rows' heights where a person pulled them (protocol TableDoc.colWidths, rowHeights) */
  colWidths?: (number | null)[];
  rowHeights?: (number | null)[];
  /** where its rows were copied from, when not wired (protocol TableDoc.copiedFrom) */
  copiedFrom?: TableCopiedFrom;
  /** whether row 1 is the header; unset, read from what it holds (protocol TableDoc.headerRow) */
  headerRow?: boolean;
  /** how its cells look, by "c,r" (protocol cellformat.ts; read with cellFormatAt) */
  cellFormat?: CellFormats;
  /** the rows and columns kept in sight in the full-size sheet (protocol TableDoc.freeze; read with readFreeze) */
  freeze?: TableFreeze;
}

export interface MapMeta extends ObjectBase {
  w: number;
  h: number;
  /** the table it pins, by a person's choice; null on a new map (protocol MapDoc.sourceTableId) */
  sourceTableId: string | null;
  pitched: boolean;
  /** its own places (protocol MapDoc.places; read them with readPlaces) */
  places?: MapPlace[];
}

export interface NoteMeta extends ObjectBase {
  w: number;
  h: number;
  text: string;
  /** retired: it marked a "text box" apart from a "markdown note". Every note is one now (protocol NoteDoc.rich) */
  rich?: boolean;
  /** how large its text is set (unset: "m"; protocol NoteDoc.size) */
  size?: NoteSize;
  /** no paper behind it: the words stand on the section itself (protocol NoteDoc.bare) */
  bare?: boolean;
  /** the note page this card shows (protocol NoteDoc.ref, docs/notes.md): its words are that page's, not `text` */
  ref?: string;
  /** a Text, excluded from Notes (protocol NoteDoc.line, components/TextView.tsx) */
  line?: boolean;
  /** a Text's type size in px (protocol NoteDoc.px) */
  px?: number;
  /** a Text on paper (protocol NoteDoc.paper) */
  paper?: boolean;
  /** a Text's animation or particles (protocol NoteDoc.fx) */
  fx?: TextFx;
  /** a Text's face, colour and list (protocol NoteDoc.font, ink, list) */
  font?: TextFont;
  voice?: TextVoice;
  ink?: MarkTone;
  list?: TextList;
  /** a margin note: drawn on this card's edge, not in the flow, while that card is here (protocol NoteDoc.about) */
  about?: string;
  /** a margin note that stands open beside its card, and the place on it it points at (protocol marginnotes.ts) */
  beside?: NoteSide;
  at?: NotePoint;
  /** a note lying in a pile: the note on top, and its place below it (protocol NoteDoc.under; lib/notePile.ts) */
  under?: string;
  underAt?: number;
}

export interface MediaMeta extends ObjectBase {
  w: number;
  h: number;
  src: string; // object URL (session-lifetime)
  /** "audio": a voice note or a sound, drawn as its player (no picture) */
  media: "image" | "video" | "audio";
  autoplay: boolean; // video only
  muted: boolean; // video only
  /** image only: inverted on a dark ground (protocol MediaDoc.invert) */
  invert?: boolean;
  /** a voice or video note recorded here (protocol MediaDoc.note; notes/recorder.ts) */
  note?: MediaDoc["note"];
  /** a YouTube video (protocol MediaDoc.embed; components/YouTubeCard.tsx) */
  embed?: MediaDoc["embed"];
  /** image only: how the picture sits in its frame, "cover" when unset (protocol MediaDoc.fit; lib/mediaStack.ts) */
  fit?: MediaDoc["fit"];
  /** image only: the part of the picture that fills the frame, 0..1 of it (protocol MediaDoc.crop) */
  crop?: MediaDoc["crop"];
  /** image only: the pictures stacked on this one, and which shows (protocol MediaDoc.stack, .stackAt) */
  stack?: MediaDoc["stack"];
  stackAt?: number;
  /** image only: it stands without its background, cut from this one (protocol MediaDoc.cutFrom) */
  cutFrom?: MediaDoc["cutFrom"];
  /** video only: a silent loop, its still, and whether it stands with no edge (protocol loops.ts isLoopCard) */
  loop?: boolean;
  still?: string;
  bare?: boolean;
}

/** apps, links, files, machines, agents, connectors and asks — see @foundation/protocol */
export type PanelMeta = Omit<PanelDoc, "kind" | "huddle"> & {
  /**
   * A huddle's live state, read from the board's `huddles` map (schema 6) —
   * never from the card, and never written back: the server alone keeps it.
   */
  huddle?: HuddleState;
};

export type AnyObject = TableMeta | MapMeta | NoteMeta | MediaMeta | PanelMeta;

export function isPanel(o: AnyObject): o is PanelMeta {
  return "panel" in o;
}

export interface Section {
  id: string;
  name: string;
  // inclusive track spans in the grid
  c0: number;
  r0: number;
  c1: number;
  r1: number;
  /** the app this section hosts (schema 2): it fills the section, its ports sit on the section's edges */
  host?: string;
  /** the section whose own grid this one sits in (none: the board's grid). Spans count in that grid's tracks */
  parent?: string;
  /**
   * Local only, never synced: a section opened as its own grid that holds
   * cards rather than sections shows them as one section filling its grid.
   * It has the opened section's id; adding or splitting beside it makes it real.
   */
  virtual?: boolean;
  /** how it shows what it holds: flow or free; unset is grid (protocol SectionDoc.mode, read through `modeOf`) */
  mode?: "flow" | "free";
  /** how its organized flow runs (protocol SectionDoc.layout, lib/flowLayout.ts): unset, the flow it always had */
  layout?: SectionLayout;
  /** off the grid, every card kept (protocol SectionDoc.archived): only in `archivedSections`, never in a grid */
  archived?: true;
  archivedAt?: number;
}

/** a side of the whole board — dropping a section there appends a track for it */
export type BoardEdge = "left" | "right" | "top" | "bottom";

export type SnapTarget =
  /** the grid, framed for this screen: all of it; on a phone, one section at a readable size unless `whole` asks for all of it */
  | { kind: "all"; whole?: boolean }
  | { kind: "section"; id: string }
  | { kind: "object"; id: string }
  /** an exact camera (Back, after an agent brought you somewhere) */
  | { kind: "view"; x: number; y: number; scale: number };

export interface AppState {
  /** the tracks of the grid you're looking at (the board's, or an opened section's) */
  grid: GridTracks;
  /** the sections in the grid you're looking at */
  sections: Record<string, Section>;
  /**
   * Sections are grids within themselves (2026-11-11, Josh): every section on
   * the board, at every depth (`parent` says whose grid it sits in) …
   */
  allSections: Record<string, Section>;
  /** … and every grid's tracks: "" is the board's, a section id that section's own */
  grids: Record<string, GridTracks>;
  /** the section opened full-screen as its own grid (null: the board). Local to this window */
  level: string | null;
  tables: Record<string, TableMeta>;
  maps: Record<string, MapMeta>;
  notes: Record<string, NoteMeta>;
  media: Record<string, MediaMeta>;
  panels: Record<string, PanelMeta>;
  /** wires between app ports (the meta layer) */
  links: Record<string, LinkDoc>;
  activeSectionId: string;
  /** which layer the keyboard/context currently addresses */
  focusLevel: "grid" | "section" | "object";
  activeObjectId: string | null;
  snapRequest: (SnapTarget & { nonce: number }) | null;
  /** cell (or board edge) highlighted while a section is being dragged to a new home */
  sectionDragTarget: { sectionId: string; c: number; r: number; edge?: BoardEdge; /** what letting go there does, when it isn't the section moving (a carried card makes a section) */ label?: string } | null;
  /**
   * A card carried inside its organized section (this window's own; never synced): the place in the flow it would
   * land at, which the others make room for while it is carried (flowAt lays it out there; FlowLattice draws it)
   */
  flowCarry: ({ id: string; sectionId: string } & Landing) | null;
  /** the card being resized by its edge (this window's own; never synced): it follows the pointer, and snaps to its cells when let go */
  resizing: string | null;
  /** section awaiting the remove-confirmation popover (e.g. via context menu) */
  pendingRemoval: string | null;
  /** the sections picked together with Shift (this window's own; never synced), in the order they were picked */
  pickedSections: string[];
  /**
   * Sections archived off the board's grids (2026-12-09): out of `sections` and `allSections`, so nothing draws,
   * flows, frames or wires them; their cards keep their `sectionId` and are kept whole. Synced as SectionDoc.archived
   */
  archivedSections: Record<string, Section>;
  /** the one section whose head and foot are out (its menu pressed): this window's own, never synced */
  chromeSection: string | null;
  /** the section opened as its own grid (local to this window, never shared) */
  expandedSection: string | null;
  /** bumped when a section's held fit is let go, so flows recompute */
  layoutEpoch: number;
  /** folded tables a person who can't write the grid has open for themself (this window's own; never synced) */
  peeked: string[];
}

// ---------- geometry constants ----------

/** the board's own grid in `grids` */
export const ROOT = "";

export const CELL_W = 148;
export const CELL_H = 40;
export const HEADER_H = 52;
export const ROWNUM_W = 44;
export const COLHEAD_H = 32;

export const DEFAULT_COL_W = 1560;
export const DEFAULT_ROW_H = 1160;
export const MIN_COL_W = 420;
export const MIN_ROW_H = 340;
export const SECTION_HEADER = 42;
/** half the gap between sections: wide enough (40 px) for a road of wires between apps */
/** how far a section stands in from its tracks in a close grid; a grid's own is `sectionInset(grid)` */
export const SECTION_INSET = ROOM_INSET.close;
export const CONTENT_PAD = 28;

/** a column's width and a row's height, as pulled or standard */
export const COL_MIN = 56;
export const COL_MAX = 960;
export const ROW_MIN = 28;
export const ROW_MAX = 480;
export const colWidthOf = (t: { colWidths?: (number | null)[] }, c: number) => t.colWidths?.[c] ?? CELL_W;
export const rowHeightOf = (t: { rowHeights?: (number | null)[] }, r: number) => t.rowHeights?.[r] ?? CELL_H;
/** where column `c` starts, from the cells' left edge (after the row numbers) */
export function colLeft(t: { colWidths?: (number | null)[] }, c: number): number {
  let x = 0;
  for (let i = 0; i < c; i++) x += colWidthOf(t, i);
  return x;
}

/** a table card's rim: its 1 px edge on either side, around its cells (App.css .table-card) */
export const TABLE_RIM = 2;

/** the line under a long table that shows the rest of its rows, or puts them away */
export const TABLE_FOOT_H = 32;
/** has this table more rows than it shows when it is short */
export const canShort = (t: Parameters<typeof tableRowsShown>[0]) => tableRowsShown({ ...t, allRows: false }) < t.rows;

/** a table's cells, whole, in their card's rim: the last column and row are never cut by the card's edge */
export function tableCellsSize(t: Parameters<typeof tableRowsShown>[0] & { cols: number; colWidths?: (number | null)[]; rowHeights?: (number | null)[] }) {
  const shown = tableRowsShown(t);
  let h = canShort(t) ? TABLE_FOOT_H : 0;
  for (let r = 0; r < shown; r++) h += rowHeightOf(t, r);
  return {
    w: ROWNUM_W + colLeft(t, t.cols) + TABLE_RIM,
    h: HEADER_H + COLHEAD_H + h + TABLE_RIM,
  };
}

/** a table card's size on the grid: its cells, whole (a pulled corner scales them: scaleTable) */
export const tablePixelSize = tableCellsSize;

/** every column's width and every row's height, as drawn now */
export function tableTracks(t: { cols: number; rows: number; colWidths?: (number | null)[]; rowHeights?: (number | null)[] }) {
  return {
    cols: Array.from({ length: t.cols }, (_, c) => colWidthOf(t, c)),
    rows: Array.from({ length: t.rows }, (_, r) => rowHeightOf(t, r)),
  };
}

/**
 * A table card pulled by its corner (2026-12-14, Josh: "Resizing the table should resize the whole table, not reveal
 * more columns and rows or empty space"): every column and row grows or shrinks by the same share from where they
 * were when the pull began (`from`), so the card is always its cells, with nothing hidden and nothing blank. Each
 * keeps its column or row bounds; a size that lands on the standard one is stored as standard.
 */
export function scaleTable(id: string, from: { cols: number[]; rows: number[] }, w: number, h: number) {
  const t = state.tables[id];
  if (!t || from.cols.length !== t.cols || from.rows.length !== t.rows) return;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const kx = Math.max(0, w - ROWNUM_W - TABLE_RIM) / Math.max(1, sum(from.cols));
  const ky = Math.max(0, h - HEADER_H - COLHEAD_H - TABLE_RIM - (canShort(t) ? TABLE_FOOT_H : 0)) / Math.max(1, sum(from.rows.slice(0, tableRowsShown(t))));
  const scaled = (xs: number[], k: number, lo: number, hi: number, std: number) => {
    const out = xs.map((x) => {
      const v = Math.round(Math.max(lo, Math.min(hi, x * k)));
      return v === std ? null : v;
    });
    while (out.length && out[out.length - 1] === null) out.pop();
    return out;
  };
  const colWidths = scaled(from.cols, kx, COL_MIN, COL_MAX, CELL_W);
  const rowHeights = scaled(from.rows, ky, ROW_MIN, ROW_MAX, CELL_H);
  if (JSON.stringify(colWidths) === JSON.stringify(t.colWidths ?? []) && JSON.stringify(rowHeights) === JSON.stringify(t.rowHeights ?? []) && t.w === undefined && t.h === undefined) return;
  const { colWidths: _c, rowHeights: _r, w: _w, h: _h, ...rest } = t;
  set({ tables: { ...state.tables, [id]: { ...rest, ...(colWidths.length ? { colWidths } : {}), ...(rowHeights.length ? { rowHeights } : {}) } } });
}

/** every column and row back to the standard size */
export function standardTableSize(id: string) {
  const t = state.tables[id];
  if (!t) return;
  const { colWidths: _c, rowHeights: _r, w: _w, h: _h, ...rest } = t;
  set({ tables: { ...state.tables, [id]: rest } });
}

/** height of a card's hover bar (it overlays the card; it adds nothing to the size) */
export const MINI_HEADER = 34;

export function objectPixelSize(obj: AnyObject): { w: number; h: number } {
  // minimized: its title bar alone (a table's and a map's own header; any other card's bar)
  if (obj.folded) return { w: "cols" in obj ? Math.min(FOLDED_TABLE_W, tablePixelSize(obj).w) : obj.w, h: "cols" in obj || "sourceTableId" in obj ? HEADER_H : FOLDED_H };
  if ("cols" in obj) return tablePixelSize(obj);
  if ("sourceTableId" in obj) return { w: obj.w, h: obj.h + HEADER_H };
  return { w: obj.w, h: obj.h }; // cards rest without a header bar; it overlays on hover
}

/** a minimized card: its bar and the 5 px it sits in from the card's edge, top and bottom */
export const FOLDED_H = 40;
/** the widest a folded table's bar is: five cells of a Grid section (lib/cellGrid.ts), however wide its sheet */
export const FOLDED_TABLE_W = 464;

/** a section's mode (protocol layout.ts): unset is grid */
export const modeOf = (sec?: Pick<Section, "mode"> | null): SectionMode => sec?.mode ?? "grid";

/**
 * Where a carried card lands, by the mode of the section it is over: a Grid section's cell, a Flow section's slot
 * (its place in the order, counted without it), or a spot on a Free section (content px).
 */
export type Landing = { kind: "cell"; c: number; r: number } | { kind: "slot"; slot: number } | { kind: "spot"; x: number; y: number };

/** the card pinned to a section, if it still lives there (one to a section: the newest pin) */
export function pinnedOf(sectionId: string): AnyObject | null {
  const sec = state.sections[sectionId] ?? state.allSections[sectionId];
  if (!sec || sec.host) return null; // a hosted app fills the section: nothing shows under it
  let best: AnyObject | null = null;
  for (const o of objectsInSection(sectionId)) if (o.pinned && (!best || o.bornAt >= best.bornAt)) best = o;
  return best;
}

/**
 * How a pinned card is drawn: at the section body's top-left, scaled by `k` so its own width is exactly the
 * section's (a table keeps its cells' measure and is scaled as one, a little above or below 1).
 */
export function pinnedScale(sec: Section, obj: AnyObject): number {
  const st = getState();
  const card = sectionBaseRect(sec.virtual ? st.grid : (st.grids[sec.parent ?? ROOT] ?? DEFAULT_GRID), sec);
  const w = objectPixelSize({ ...obj, folded: false }).w;
  const k = (card.w - 2) / Math.max(1, w);
  return Number.isFinite(k) && k > 0 ? k : 1;
}

/** every primitive living in a section */
export function objectsInSection(sectionId: string): AnyObject[] {
  const st = getState();
  const all: AnyObject[] = [
    ...Object.values(st.tables),
    ...Object.values(st.maps),
    ...Object.values(st.notes),
    ...Object.values(st.media),
    ...Object.values(st.panels),
  ];
  return all.filter((o) => o.sectionId === sectionId && !isTucked(o)).map(shown);
}

/**
 * A note that is not a card of its section for now: one on another card's margin, drawn on that card's edge
 * (shell/TrailMarks.tsx) while it is here, or one lying in a pile, under the note on top (lib/notePile.ts).
 */
const isNoteCard = (o: AnyObject): o is NoteMeta => "text" in o && !("panel" in o);
export function isTucked(o: AnyObject): boolean {
  if (!isNoteCard(o)) return false;
  return !!(o.about && getObject(o.about)) || !!(o.under && topOf(o, state.notes));
}

/** a card as this window shows it: a folded table someone here is looking into is an open one, to its section too */
const opened = new WeakMap<AnyObject, AnyObject>();
function shown<T extends AnyObject>(o: T): T {
  const rows = "showRows" in o && !o.folded;
  if ((!o.folded && !rows) || !state.peeked.includes(o.id)) return o;
  let as = opened.get(o);
  if (!as) opened.set(o, (as = rows ? ({ ...o, allRows: true } as T) : { ...o, folded: false }));
  return as as T;
}

/** look into a folded table, or fold it again, in this window only: the grid is not written */
export function peekTable(id: string, open: boolean) {
  if (state.peeked.includes(id) !== open) set({ peeked: open ? [...state.peeked, id] : state.peeked.filter((x) => x !== id) });
}

export function allObjects(): AnyObject[] {
  const st = getState();
  return [
    ...Object.values(st.tables),
    ...Object.values(st.maps),
    ...Object.values(st.notes),
    ...Object.values(st.media),
    ...Object.values(st.panels),
  ];
}

export const FLOW_GAP = 26;

/**
 * A Grid section's cards in their cells (lib/cellGrid.ts), the sides' docked columns beside them, and how the whole
 * is fitted to the section's body.
 */
let layoutCacheState: AppState | null = null;
const layoutCache = new Map<string, SectionFlow>();

/**
 * How a section presents what it holds. A section never scrolls (the wheel
 * always belongs to the grid): it lays its cards out at the width that lets
 * them show largest, then scales them to fit its body (never above 1). Below
 * MIN_FIT it stops shrinking and shows what fits — `clipped` — and the rest
 * is one Expand away (the section opened as its own grid, at full size).
 */
export interface SectionFlow {
  pos: Map<string, { x: number; y: number }>;
  /** content scale inside the section body (1 when expanded) */
  fit: number;
  /** some cards don't fit even at MIN_FIT */
  clipped: boolean;
  /** content size in content px, padding included */
  extent: { w: number; h: number };
  /** the width the section's room was laid out at */
  availW: number;
  /** the cards docked to a side, and the scale each is drawn at there (its place is in `pos`) */
  scale: Map<string, number>;
  /** of those, the ones that stand the section's height by being that tall (a note, a panel, a map): the `h` each has there */
  tall: Map<string, number>;
  /** and of those, the ones drawn narrower than they are to keep to their share of the section: the `w` each has there */
  wide: Map<string, number>;
  /** the cells the room is cut into */
  grid: GridSpec;
  /** each card in the cells: where it stands and how many it covers */
  cells: Map<string, Cell>;
  /** each such card's size as drawn there (its cells; a picture as wide as its cells and as tall as its shape makes it) */
  size: Map<string, { w: number; h: number }>;
  /** the cells, the carried card's landing and the next card's place: drawn by components/FlowLattice.tsx */
  lattice: FlowLattice;
  mode: SectionMode;
  /** a Flow section: the room its cards wrap in, between the cards pinned to its sides (content px) */
  room: { x0: number; w: number };
  /** a Flow section: how tall its wrapped cards are together, how much of that the body shows, and how far it runs past (content px; 0 elsewhere) */
  flowH: number;
  viewH: number;
  overflow: number;
  /** the margin notes that stand open beside their cards, by card (lib/marginNotes.ts); one with no room isn't here */
  notes: Map<string, Stand[]>;
}

/** A Grid section's cells as drawn (content px), and the places on them that matter now. */
export interface FlowLattice {
  /** only a Grid section draws its cells; Flow and Free draw the landing alone */
  mode: SectionMode;
  grid: GridSpec;
  /** where a card carried in the section lands (state.flowCarry): its cells, the others having moved out of its way */
  carry: { x: number; y: number; w: number; h: number } | null;
  /** where a new note goes: the first free place that fits it */
  next: { x: number; y: number; w: number; h: number } | null;
  /** `carry` is the cells a card being resized will snap to, not a carried card's landing */
  sizing?: boolean;
}

/** the most of a section's width a side's column of docked cards takes */
const SIDE_MAX = 0.42;

/** the smallest a section shrinks its cards to before it clips and offers Expand */
export const MIN_FIT = 0.4;
/** the nominal scales a section tries its flow at (wider flow ↔ smaller scale) */
const FIT_STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4];

/**
 * While a person is pressing inside a section (picking up, dragging, resizing
 * a card) its flow width and fit hold still, so what's under the finger never
 * rescales; letting go re-fits.
 */
const fitHolds = new Map<string, { fit: number; availW: number }>();

export function holdSectionFit(sectionId: string) {
  const f = sectionFlow(sectionId);
  fitHolds.set(sectionId, { fit: f.fit, availW: f.availW });
}

export function releaseSectionFit(sectionId: string) {
  const held = fitHolds.get(sectionId);
  if (!held) return;
  fitHolds.delete(sectionId);
  layoutCacheState = null; // the held answer is cached: work it out again
  const now = sectionFlow(sectionId);
  // re-fit only if letting go changes something (a plain click doesn't)
  if (now.fit !== held.fit || now.availW !== held.availW) set({ layoutEpoch: state.layoutEpoch + 1 });
}

export function sectionFlow(sectionId: string): SectionFlow {
  const st = getState();
  // overlays ask for layouts every frame; the answer only changes with state
  if (layoutCacheState !== st) {
    layoutCacheState = st;
    layoutCache.clear();
  }
  const hit = layoutCache.get(sectionId);
  if (hit) return hit;
  const computed = computeSectionFlow(st, sectionId);
  layoutCache.set(sectionId, computed);
  return computed;
}

export function sectionLayout(sectionId: string): Map<string, { x: number; y: number }> {
  return sectionFlow(sectionId).pos;
}

/** the scale a section's cards are drawn at right now (SectionView's spring while it glides, else the flow's) */
export function sectionFit(sectionId: string): number {
  return liveFit.get(sectionId) ?? sectionFlow(sectionId).fit;
}

/**
 * The scale a card is drawn at, at rest: the camera's zoom times its section's
 * fit (none for a hosted app, which fills its section). Live pages run only
 * when this is big enough (PanelView's useOnScreen).
 */
export function drawnScale(zoom: number, sectionId: string | null | undefined): number {
  return zoom * (sectionId ? sectionFlow(sectionId).fit : 1);
}

/** live (mid-spring) section fits, written by SectionView */
export const liveFit = new Map<string, number>();

function computeSectionFlow(st: AppState, sectionId: string): SectionFlow {
  // a section at any depth: one in view, or one drawn in miniature inside a section that is a grid
  const sec = st.sections[sectionId] ?? st.allSections[sectionId];
  if (!sec) {
    const grid = gridSpec(0, 360);
    return { pos: new Map(), fit: 1, clipped: false, extent: { w: 0, h: 0 }, availW: 0, scale: new Map(), tall: new Map(), wide: new Map(), grid, cells: new Map(), size: new Map(), lattice: { mode: "grid", grid, carry: null, next: null }, mode: "grid", room: { x0: 0, w: 360 }, flowH: 0, viewH: 0, overflow: 0, notes: new Map() };
  }
  const card = sectionBaseRect(sec.virtual ? st.grid : (st.grids[sec.parent ?? ROOT] ?? DEFAULT_GRID), sec);
  return fitSection(sec, card, st.expandedSection === sectionId, fitHolds.get(sectionId));
}

/** Recordings use the same wrapping, grid cells, and fit as the live section, without its drag or resize. */
export function recordedSectionFlow(sec: Section, card: { w: number; h: number }, objects: AnyObject[]) {
  return fitSection(sec, card, false, undefined, objects);
}

function fitSection(sec: Section, card: { w: number; h: number }, expanded: boolean,
  held?: { fit: number; availW: number }, recorded?: AnyObject[]): SectionFlow {
  const layout = (w: number, h?: number) => flowAt(sec, w, h, undefined, recorded);
  if (!Number.isFinite(card.w) || !Number.isFinite(card.h)) {
    // a section whose tracks haven't arrived yet: lay out plainly, at full size
    const flow = layout(360);
    return { ...flow, fit: 1, clipped: false, availW: 360, viewH: 0, overflow: 0 };
  }
  const bodyW = card.w - 2;
  const bodyH = card.h - 2 - SECTION_HEADER;
  const fitOf = (ext: { w: number; h: number }) => Math.min(1, bodyW / Math.max(1, ext.w), bodyH / Math.max(1, ext.h));
  const mode = sec.host ? "grid" : modeOf(sec);
  if (mode === "flow") {
    // like a page: the cards wrap at the section's own width and the section scrolls. It draws smaller only when a
    // card is wider than the room (never because the flow is long)
    const at = (fit: number, availW: number): SectionFlow => {
      const viewH = bodyH / fit;
      const flow = layout(availW, viewH - CONTENT_PAD * 2);
      return { ...flow, fit, clipped: false, availW, viewH, overflow: Math.max(0, Math.ceil(flow.flowH + CONTENT_PAD * 2 - viewH)) };
    };
    if (held) return at(expanded ? 1 : held.fit, held.availW);
    const availW = Math.max(360, bodyW - CONTENT_PAD * 2);
    const first = at(1, availW);
    const fit = expanded ? 1 : Math.max(MIN_FIT, Math.min(1, bodyW / Math.max(1, first.extent.w)));
    return fit > 1 - 1e-3 ? first : at(fit, Math.max(availW, bodyW / fit - CONTENT_PAD * 2));
  }
  if (mode === "free") {
    // every card stands where it was put, and the section draws them all: smaller when one is past its edge
    // (2026-12-14: a card let go past the edge was cut there, with nothing to say so)
    const availW = held?.availW ?? Math.max(360, bodyW - CONTENT_PAD * 2);
    const flow = layout(availW, bodyH - CONTENT_PAD * 2);
    const raw = fitOf(flow.extent);
    if (held) return { ...flow, fit: expanded ? 1 : held.fit, clipped: !expanded && raw < held.fit - 1e-3, availW, viewH: 0, overflow: 0 };
    return { ...flow, fit: expanded ? 1 : Math.max(MIN_FIT, raw), clipped: !expanded && raw < MIN_FIT, availW, viewH: 0, overflow: 0 };
  }
  if (held) {
    const flow = layout(held.availW, bodyH / (expanded ? 1 : held.fit) - CONTENT_PAD * 2);
    return { ...flow, fit: expanded ? 1 : held.fit, clipped: !expanded && fitOf(flow.extent) < held.fit - 1e-3, availW: held.availW, viewH: 0, overflow: 0 };
  }
  if (expanded) {
    // opened as its own grid: its own width, at full size, as long as it needs (the wheel reads on down)
    const availW = Math.max(360, card.w - CONTENT_PAD * 2);
    return { ...layout(availW, bodyH - CONTENT_PAD * 2), fit: 1, clipped: false, availW, viewH: 0, overflow: 0 };
  }
  let best: (ReturnType<typeof flowAt> & { fit: number; availW: number }) | null = null;
  // a set number of columns is cut from the section's own width: its cells don't change size with the fit
  for (const step of sec.layout?.columns ? [1] : FIT_STEPS) {
    const availW = Math.max(360, card.w / step - CONTENT_PAD * 2);
    // the room a side's column stands in at this scale: the body's height, in content px
    const flow = layout(availW, bodyH / step - CONTENT_PAD * 2);
    const fit = fitOf(flow.extent);
    // a wider flow has to earn it: only take it when the cards come out clearly larger
    if (!best || fit > best.fit + 0.02) best = { ...flow, fit, availW };
    if (fit >= step - 1e-3) break; // fits at this width: going wider only shrinks it
  }
  let b = best!;
  // scaled down for its height, the room is as wide as the section shows it, so the cells (and the right side's band)
  // reach the section's right edge; cards that were put somewhere stay there
  if (!sec.layout?.columns && b.fit < 1 - 1e-3) {
    const wide = card.w / Math.max(MIN_FIT, b.fit) - CONTENT_PAD * 2;
    if (wide > b.availW + 1) {
      const flow = layout(wide, bodyH / Math.max(MIN_FIT, b.fit) - CONTENT_PAD * 2);
      if (fitOf(flow.extent) >= b.fit - 1e-3) b = { ...flow, fit: b.fit, availW: wide };
    }
  }
  const clipped = b.fit < MIN_FIT;
  return { pos: b.pos, scale: b.scale, tall: b.tall, wide: b.wide, lattice: b.lattice, grid: b.grid, cells: b.cells, size: b.size, extent: b.extent, availW: b.availW, fit: expanded ? 1 : Math.max(MIN_FIT, b.fit), clipped: !expanded && clipped, mode: "grid", room: b.room, flowH: 0, viewH: 0, overflow: 0, notes: b.notes };
}

/**
 * Lay a section's cards out at one width. `availH` is the height its body shows at this scale (content px): the
 * cards docked to a side stand in a column that tall, each its share of the height, and the flow wraps in the
 * room between the two columns. A note, a panel or a map there is made that tall (`tall`: it keeps its width,
 * narrowed only past SIDE_MAX of the section); a table or a picture, which has a shape of its own, is scaled to
 * it instead (`scale`).
 * `as`: lay it out as if one card were docked that way (the guides shown while a card is carried: dockPreview).
 */
function flowAt(
  sec: Section,
  availW: number,
  availH = Infinity,
  as?: { id: string; float: boolean; side?: "left" | "right" },
  recorded?: AnyObject[],
): Omit<SectionFlow, "fit" | "clipped" | "availW" | "viewH" | "overflow"> {
  const sectionId = sec.id;
  const mode = sec.host ? "grid" : modeOf(sec);
  const out = new Map<string, { x: number; y: number }>();
  const scale = new Map<string, number>();
  const tall = new Map<string, number>();
  const wide = new Map<string, number>();
  let extW = 0;
  let extH = 0;
  // the hosted app isn't in the flow, and neither is the card pinned to the section (it is the ground the flow lies on)
  const pin = recorded ? recorded.find(o => o.pinned)?.id : pinnedOf(sectionId)?.id;
  let all = (recorded ?? objectsInSection(sectionId)).filter((o) => o.id !== sec.host && o.id !== pin);
  // the notes standing beside cards: a recording's own, and a margin note there is never a card of the flow
  const standing = standersOf(recorded ?? state.notes);
  if (recorded && !FLOWFORM) all = all.filter((o) => !("about" in o && o.about && recorded.some((c) => c.id === o.about)));
  if (recorded) {
    const notes = Object.fromEntries(recorded.filter(isNoteCard).map((n) => [n.id, n]));
    all = all.filter((o) => !(isNoteCard(o) && o.under && topOf(o, notes)));
  }
  if (as) all = all.map((o) => (o.id === as.id ? ({ ...o, float: as.float, side: as.side } as AnyObject) : o));
  // the two sides first: each a column from the top, the section's height shared between its cards
  let x0 = 0;
  let limit = availW;
  const room = Number.isFinite(availH) ? Math.max(120, availH) : null;
  const layout = sec.layout;
  const gap = layout?.gap ?? LAYOUT_GAP_DEFAULT;
  // a card is pinned to a side only in a Flow section (2026-12-14, Josh: "this mode has the pin to right side or left
  // side function, remove that from grid mode and free mode"); a `side` left on a card elsewhere is not read
  for (const side of mode === "flow" ? (["left", "right"] as const) : []) {
    const col = all.filter((o) => o.side === side).sort((a, b) => a.bornAt - b.bornAt);
    if (!col.length) continue;
    const slotH = room ? (room - gap * (col.length - 1)) / col.length : 0;
    let y = 0;
    let colW = 0;
    for (const o of col) {
      const own = objectPixelSize(o);
      // a card with a height of its own to give (not a table's cells, not a picture's shape) is made the slot's height,
      // and no wider than SIDE_MAX of the section: drawn at full size, so what is in it reads as it does anywhere
      // (2026-12-14: it was scaled down to fit, and a conversation pinned to the right was too small to read)
      const stretch = !!room && !("cols" in o) && !("media" in o) && !o.folded;
      const w = stretch ? Math.max(200, Math.min(own.w, availW * SIDE_MAX)) : own.w;
      if (w !== own.w) wide.set(o.id, w);
      const narrow = (availW * SIDE_MAX) / Math.max(1, w);
      const k = !room || stretch ? 1 : Math.max(0.15, Math.min(slotH / Math.max(1, own.h), narrow));
      const h = stretch ? slotH / k : own.h;
      if (stretch) tall.set(o.id, Math.max(80, h - ("sourceTableId" in o ? HEADER_H : 0)));
      const x = side === "left" ? 0 : Math.max(0, availW - w * k);
      out.set(o.id, { x, y });
      scale.set(o.id, k);
      colW = Math.max(colW, w * k);
      extW = Math.max(extW, x + w * k);
      extH = Math.max(extH, y + h * k);
      y += (room ? slotH : h) + gap;
    }
    if (side === "left") x0 = colW + gap;
    else limit = Math.max(x0 + 120, availW - colW - gap);
  }
  const roomW = Math.max(120, limit - x0);
  const landing = !recorded && !as && state.flowCarry?.sectionId === sectionId ? state.flowCarry : null;
  if (mode === "flow") {
    // the cards wrap in the room between the sides, in their order; a carried one stands at the slot it is over, so
    // the others are already where they will be when it is let go
    const flowing = all.filter((o) => !o.side).sort(byFlow);
    const slot = landing?.kind === "slot" ? landing : null;
    const order = slot ? moved(flowing, slot.id, slot.slot, getObject(slot.id) ?? undefined) : flowing;
    // a card and the notes standing beside it wrap as one block
    const blocks = order.map((o) => flowBlockOf(o, roomW, standing));
    const items = order.map((o) => ({ id: o.id, ...flowBox(o, roomW) }));
    const laid = wrap(blocks, x0, roomW, gap);
    const notes: SectionFlow["notes"] = new Map();
    for (const b of blocks) {
      const p = laid.pos.get(b.id)!;
      out.set(b.id, b.stands.length ? { x: p.x + b.dx, y: p.y + b.dy } : p);
      if (b.stands.length) notes.set(b.id, b.stands);
    }
    // the ones drawn narrower than they are (store.gridSized reads this)
    const size = new Map<string, { w: number; h: number }>();
    order.forEach((o, i) => {
      if (items[i].w !== objectPixelSize(o).w) size.set(o.id, { w: items[i].w, h: items[i].h });
    });
    const me = slot ? order.find((o) => o.id === slot.id) : undefined;
    const at = me ? out.get(me.id) : undefined;
    const grid = gridSpec(x0, roomW, sec.layout);
    const carry = me && at ? { ...at, ...flowBox(me, roomW) } : null;
    return { pos: out, scale, tall, wide, lattice: { mode, grid, carry, next: null }, grid, cells: new Map(), size, extent: { w: Math.max(extW, x0 + laid.w) + CONTENT_PAD * 2, h: Math.max(extH, laid.h) + CONTENT_PAD * 2 }, mode, room: { x0, w: roomW }, flowH: laid.h, notes };
  }
  if (mode === "free") {
    // each card where it was put; one never put anywhere (new, or moved in without a place) takes the first open
    // place among them, so it is never laid on top of another
    const grid = gridSpec(0, roomW, sec.layout);
    const reach = (px: number) => reachOf(px, grid);
    const put = all.filter((o) => o.float);
    const fresh = all.filter((o) => !o.float).sort((a, b) => a.bornAt - b.bornAt);
    const fixed = put.map((o) => cellsUnder({ x: o.x, y: o.y, ...objectPixelSize(o) }, grid));
    const found = arrange(fresh.map((o) => { const s = objectPixelSize(o); return { id: o.id, w: Math.min(grid.cols, reach(s.w)), h: reach(s.h) }; }), grid.cols, fixed);
    for (const o of put) out.set(o.id, { x: o.x, y: o.y });
    for (const o of fresh) {
      const c = found.get(o.id);
      if (c) out.set(o.id, { x: rectOf(c, grid).x, y: rectOf(c, grid).y });
    }
    for (const o of all) {
      const p = out.get(o.id);
      const s = objectPixelSize(o);
      if (!p) continue;
      extW = Math.max(extW, p.x + s.w);
      extH = Math.max(extH, p.y + s.h);
    }
    const notes = seatNotes(all, standing, out, null, { x: 0, y: 0, w: Math.max(roomW, extW), h: shownH(extH, availH) }).stands();
    // a card carried in from another section: where it will stand, at the size it has here
    const spot = landing?.kind === "spot" ? landing : null;
    const me = spot ? getObject(spot.id) : null;
    const carry = spot && me ? { x: spot.x, y: spot.y, ...objectPixelSize(me) } : null;
    return { pos: out, scale, tall, wide, lattice: { mode, grid, carry, next: null }, grid, cells: new Map(), size: new Map(), extent: { w: extW + CONTENT_PAD * 2, h: extH + CONTENT_PAD * 2 }, mode, room: { x0: 0, w: roomW }, flowH: 0, notes };
  }
  const docked = all.filter((o) => inGrid(o, sec)).sort(byFlow);
  // a card carried here lands in the cell it is over, and the cards in its way move down (lib/cellGrid.ts carryTo);
  // one carried in from another section is laid out here as if it were already in it
  const carried = landing?.kind === "cell" ? landing : null;
  if (carried && !docked.some((o) => o.id === carried.id)) {
    const o = getObject(carried.id);
    if (o) docked.push(o);
  }
  const grid = gridSpec(x0, roomW, sec.layout);
  const size = new Map<string, { w: number; h: number }>();
  const items: Item[] = docked.map((o) => {
    const g = gridBox(o, grid);
    size.set(o.id, g.px);
    const at = o.id === carried?.id && o.sectionId !== sectionId ? undefined : cellOf(o, grid);
    // a table whose last few px reach past the room's edge, where nothing stands, keeps the place it was put in
    const span = "cols" in o ? spanOf(g.px.w, grid, grid.cols) : g.w;
    const w = at && at.c + span <= grid.cols ? Math.min(g.w, Math.max(span, grid.cols - at.c)) : g.w;
    return { id: o.id, w, h: g.h, at, ...(w > span ? { spills: true } : {}) };
  });
  // cards that stand at their own places in a Grid section (the Beta line's floating ones, locked): the cells keep clear
  const fixed = all.filter((o) => o.float && !o.free && !inGrid(o, sec)).map((o) => cellsUnder({ x: o.x, y: o.y, ...objectPixelSize(o) }, grid));
  let cells = arrangeRoundNotes(items, docked, standing, size, grid, fixed);
  let carry: FlowLattice["carry"] = null;
  // a card being resized: the cells it will snap to when let go
  const sizing = !recorded && !as && state.resizing && cells.has(state.resizing) ? state.resizing : null;
  if (sizing) carry = rectOf(cells.get(sizing)!, grid);
  if (carried) {
    const me = items.find((i) => i.id === carried.id);
    if (me) {
      const r = carryTo(cells, me.id, me, carried, grid.cols, fixed);
      cells = r.cells;
      carry = rectOf(r.at, grid);
    }
  }
  for (const o of docked) {
    const c = cells.get(o.id);
    if (!c) continue;
    const r = rectOf(c, grid);
    const px = size.get(o.id)!;
    out.set(o.id, { x: r.x, y: r.y });
    // a table's room ends where it is drawn: the rest of its last cells is empty, and nothing is drawn smaller to show it
    const drawn = "cols" in o ? px : { w: Math.max(r.w, px.w), h: Math.max(r.h, px.h) };
    extW = Math.max(extW, r.x + drawn.w);
    extH = Math.max(extH, r.y + drawn.h);
  }
  // where a new note goes: the first free place that fits it
  const note = gridBox({ w: NOTE_W, h: NOTE_H } as AnyObject, grid);
  const seats = seatNotes(docked, standing, out, { cells, size, grid, fixed }, { x: x0, y: 0, w: roomW, h: shownH(extH, availH) });
  const at = firstFree([...cells.values(), ...seats.rects().map((r) => cellsUnder(r, grid))], grid.cols, note.w, note.h);
  const next = rectOf({ ...at, w: Math.min(note.w, grid.cols), h: note.h }, grid);
  const lattice: FlowLattice = { mode, grid, carry, next, sizing: !!sizing };
  return { pos: out, scale, tall, wide, lattice, grid, cells, size, extent: { w: extW + CONTENT_PAD * 2, h: extH + CONTENT_PAD * 2 }, mode, room: { x0, w: roomW }, flowH: 0, notes: sec.host ? new Map() : seats.stands() };
}

/** how far down a note may stand: as far as the cards do, or the section's body shows */
const shownH = (extH: number, availH: number) => Math.max(extH, Number.isFinite(availH) ? availH : extH + 2000);

/** a card as large as it is drawn there: a table is always its cells, whatever the cells of the section set aside */
const drawnThere = (o: AnyObject, px?: { w: number; h: number }) => ("cols" in o || !px ? objectPixelSize(o) : px);

/** the notes standing beside these cards, oldest first; a minimized card's wait in its pill */
const standingBeside = (cards: readonly AnyObject[], standing: ReturnType<typeof standersOf>): Stander[] =>
  standing.size ? cards.flatMap((o) => (o.folded ? [] : (standing.get(o.id) ?? []))).sort(byAge) : [];

type InCells = { cells: Map<string, Cell>; size: Map<string, { w: number; h: number }>; grid: GridSpec; fixed: Cell[] };
/** seat them round the cards where those stand (`pos`; in a Grid section, their cells too) */
function seatNotes(cards: AnyObject[], standing: ReturnType<typeof standersOf>, pos: Map<string, { x: number; y: number }>, inCells: InCells | null, room: Rect): Seats {
  const seats = new Seats(room);
  const notes = standingBeside(cards, standing);
  if (!notes.length) return seats;
  for (const o of cards) {
    const p = pos.get(o.id);
    if (!p) continue;
    const c = inCells?.cells.get(o.id);
    seats.card(o.id, { ...p, ...drawnThere(o, inCells?.size.get(o.id)) }, c && inCells ? rectOf(c, inCells.grid) : undefined);
  }
  inCells?.fixed.forEach((c, i) => seats.block(`fixed:${i}`, rectOf(c, inCells.grid)));
  for (const n of notes) seats.seat(n);
  return seats;
}

/**
 * The cards in their cells (lib/cellGrid.ts arrange). A card nobody has put anywhere takes the first free place, and
 * keeps clear of the notes left before it was made: so a note never goes back into its pill because a card came after.
 */
function arrangeRoundNotes(items: Item[], cards: AnyObject[], standing: ReturnType<typeof standersOf>, size: Map<string, { w: number; h: number }>, grid: GridSpec, fixed: Cell[]): Map<string, Cell> {
  const notes = standingBeside(cards, standing);
  const loose = notes.length ? items.filter((i) => !i.at || i.at.c + Math.min(i.w, grid.cols) > grid.cols) : [];
  const born = new Map(cards.map((o) => [o.id, o.bornAt]));
  if (!loose.some((i) => born.get(i.id)! > notes[0].bornAt)) return arrange(items, grid.cols, fixed);
  const byId = new Map(cards.map((o) => [o.id, o]));
  const cells = arrange(items.filter((i) => !loose.includes(i)), grid.cols, fixed);
  const seats = new Seats({ x: grid.x0, y: 0, w: spanPx(grid.cols, grid), h: Infinity });
  const stand = (id: string, c: Cell) => {
    const r = rectOf(c, grid);
    seats.card(id, { x: r.x, y: r.y, ...drawnThere(byId.get(id)!, size.get(id)) }, r);
  };
  for (const [id, c] of cells) stand(id, c);
  let next = 0;
  for (const i of loose) {
    for (; next < notes.length && notes[next].bornAt < born.get(i.id)!; next++) seats.seat(notes[next]);
    const c = arrange([i], grid.cols, [...fixed, ...cells.values(), ...seats.rects().map((r) => cellsUnder(r, grid))]).get(i.id)!;
    cells.set(i.id, c);
    stand(i.id, c);
  }
  return cells;
}

/** a card's place in its section's order (who goes first when places are found for them): where a person put it, else when it was made */
const flowKey = (o: AnyObject) => o.flowAt ?? o.bornAt;
/** that order, and the same on every device when two cards share a number */
const byFlow = (a: AnyObject, b: AnyObject) => flowKey(a) - flowKey(b) || a.bornAt - b.bornAt || (a.id < b.id ? -1 : 1);
/**
 * A card's size in a Flow section's room: its own, and no wider than the room (a page's `max-width: 100%`): a
 * picture keeps its shape, anything else its height. A table's cells are not narrowed (the section draws smaller
 * for one wider than its room), nor a minimized card or a Text.
 */
function flowBox(o: AnyObject, roomW: number): { w: number; h: number } {
  const own = objectPixelSize(o);
  if (own.w <= roomW || "cols" in o || o.folded || (o as { line?: boolean }).line) return own;
  return { w: roomW, h: "media" in o ? (own.h * roomW) / own.w : own.h };
}
/** the card and the notes standing beside it, as the one block that wraps */
const flowBlockOf = (o: AnyObject, roomW: number, standing = standersOf(state.notes)): FlowItem & Block => ({ id: o.id, ...flowBlock(flowBox(o, roomW), o.folded ? undefined : standing.get(o.id), roomW) });

/**
 * A card stands in its section's cells (2026-12-13, Josh: "we weren't being strict about the grid mode of the
 * section"): in a Grid section, not docked to a side, not pinned, not the hosted app, and not unlocked to lie over
 * the others. A card an older build left floating in a Grid section stands in the cells too, where it was.
 */
export function inGrid(o: AnyObject, sec?: Section | null): boolean {
  sec ??= sectionById(o.sectionId);
  // the Beta line's rooms put their cards floating at their own places: there they stand as they did, and the cells
  // keep clear of them (a change to one line leaves the other as it was)
  if (FLOWFORM && o.float) return false;
  return !!sec && modeOf(sec) === "grid" && sec.host !== o.id && !o.pinned && !(o.float && o.free);
}

/** the side of its section a card is pinned to: only in a Flow section (anywhere else a `side` left on it is not read) */
export function sideOf(o: AnyObject, sec?: Section | null): "left" | "right" | undefined {
  sec ??= sectionById(o.sectionId);
  return sec && !sec.host && modeOf(sec) === "flow" && !o.pinned ? o.side : undefined;
}

/** a card wraps with the others in its Flow section (not pinned to a side of it, nor to the section) */
export function inFlow(o: AnyObject, sec?: Section | null): boolean {
  sec ??= sectionById(o.sectionId);
  return !!sec && !sec.host && modeOf(sec) === "flow" && !o.pinned && !o.side;
}

/** its cell: where it was put, or (a card an older build left floating) the cell it stands over; none: the first free place */
function cellOf(o: AnyObject, g: GridSpec): GridPlace | undefined {
  const c = gridPlaceFrom(o.cell);
  if (c) return c;
  return o.float ? cellAtPx(o.x, o.y, g) : undefined;
}

/**
 * How a card covers cells (2026-12-13, Josh: "place them in those grid slots, and re-size them accordingly"): its own
 * size rounded to whole cells, drawn at exactly that size. A picture keeps its shape: as wide as its cells and as tall
 * as that makes it, covering the rows it reaches. A Text and a minimized card keep their own size (their words, their
 * bar) and cover the cells they reach; so does a table, which is always drawn whole: rounded, one a few px past its
 * cells lay over the card beside it.
 */
function gridBox(o: AnyObject, g: GridSpec): { w: number; h: number; px: { w: number; h: number } } {
  const own = objectPixelSize(o);
  const reach = (px: number) => reachOf(px, g);
  if (o.folded || (o as { line?: boolean }).line || ("cols" in o && !FLOWFORM)) return { w: Math.min(g.cols, reach(own.w)), h: reach(own.h), px: own };
  const w = spanOf(own.w, g, g.cols);
  const width = spanPx(w, g);
  if ("media" in o && own.w > 0) {
    const h = (width * own.h) / own.w;
    return { w, h: reach(h), px: { w: width, h } };
  }
  const h = spanOf(own.h, g);
  return { w, h, px: { w: width, h: spanPx(h, g) } };
}

/**
 * A card carried over a Grid section (its own, or one it is being carried into): the cell its top left at (x, y)
 * snaps to, in that section's content px. Null where it can't land in cells (a Free section, a hosted one).
 */
export function gridTargetAt(id: string, sectionId: string, x: number, y: number): GridPlace | null {
  const o = getObject(id);
  const sec = sectionById(sectionId);
  if (!o || !sec || modeOf(sec) !== "grid" || sec.host || o.pinned || isGridSection(sectionId)) return null;
  const f = sectionFlow(sectionId);
  const span = f.cells.get(id)?.w ?? gridBox(o, f.grid).w;
  return cellAtPx(x, y, f.grid, span);
}

/**
 * Where a card carried over a section lands there, by that section's mode (2026-12-14, Josh: "Always visualize what
 * is about to happen"): its top left is at (x, y) and the pointer at `pointer`, in the section's content px as
 * seen. Grid: the cell its corner snaps to. Flow: the slot under the pointer. Free: where it is, when it comes
 * from another section (in its own it simply follows the hand). Null where it can't land (a hosted section).
 */
export function landingAt(id: string, sectionId: string, x: number, y: number, pointer?: { x: number; y: number }): Landing | null {
  const o = getObject(id);
  const sec = sectionById(sectionId);
  if (!o || !sec || sec.host || o.pinned || isGridSection(sectionId)) return null;
  const mode = modeOf(sec);
  if (mode === "grid") {
    const cell = gridTargetAt(id, sectionId, x, y);
    return cell && { kind: "cell", ...cell };
  }
  if (mode === "free") return o.sectionId === sectionId ? null : { kind: "spot", x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) };
  const f = sectionFlow(sectionId);
  const gap = sec.layout?.gap ?? LAYOUT_GAP_DEFAULT;
  const rest = objectsInSection(sectionId).filter((c) => c.id !== id && inFlow(c, sec)).sort(byFlow).map((c) => flowBlockOf(c, f.room.w));
  const size = flowBox(o, f.room.w);
  const p = pointer ?? { x: x + size.w / 2, y: y + size.h / 2 };
  return { kind: "slot", slot: slotAt(rest, wrap(rest, f.room.x0, f.room.w, gap), gap, p.x, p.y + flowScrollOf(sectionId)) };
}

/**
 * A card of a Flow section that is scrolled out of its body is brought into it, at once (before the camera frames it,
 * or a caret lands in it): just far enough to show it whole, or its top when it is taller than the body.
 */
export function revealInFlow(id: string) {
  const o = getObject(id);
  if (!o || !inFlow(o)) return;
  const f = sectionFlow(o.sectionId);
  const p = f.pos.get(id);
  if (!p || f.overflow <= 0) return;
  const top = p.y;
  const foot = p.y + objectPixelSize(o).h + CONTENT_PAD * 2;
  const at = flowScrollGoal(o.sectionId);
  const next = top < at ? top : foot > at + f.viewH ? Math.min(top, foot - f.viewH) : at;
  if (next !== at) setFlowScroll(o.sectionId, Math.max(0, Math.min(f.overflow, next)), true);
}

/** scroll a Flow section by `dy` content px, kept inside what its flow runs past: true if it moved */
export function scrollFlow(sectionId: string, dy: number): boolean {
  const max = sectionFlow(sectionId).overflow;
  const was = flowScrollGoal(sectionId);
  const next = Math.max(0, Math.min(max, was + dy));
  setFlowScroll(sectionId, next);
  return Math.abs(next - was) > 0.01;
}

/**
 * A carried picture's pointer is on another picture's face, where that picture stands at rest (2026-12-13: in the
 * cells the picture aimed at would move out of the way before the pointer reached it, and no pile could be made): the
 * cards hold still, so the pile can take it. Content px of its section.
 */
export function stackAimAt(id: string, px: number, py: number): boolean {
  const o = getObject(id);
  const sec = o ? sectionById(o.sectionId) : null;
  if (!o || !("media" in o || "text" in o) || !sec || modeOf(sec) !== "grid") return false;
  const f = sectionFlow(sec.id);
  const card = sectionBaseRect(sec.virtual ? state.grid : (state.grids[sec.parent ?? ROOT] ?? DEFAULT_GRID), sec);
  const bodyH = card.h - 2 - SECTION_HEADER;
  const rest = flowAt(sec, f.availW, Number.isFinite(bodyH) ? bodyH / Math.max(0.05, f.fit) - CONTENT_PAD * 2 : Infinity, { id, float: false });
  return objectsInSection(sec.id).some((t) => {
    if (t.id === id || ("media" in o ? !("media" in t) : !canPile(id, t.id, state.notes))) return false;
    const p = rest.pos.get(t.id);
    const s = rest.size.get(t.id);
    if (p && s && "text" in t) return onMiddle({ x: px, y: py }, { ...p, ...s });
    return !!p && !!s && px >= p.x && px <= p.x + s.w && py >= p.y && py <= p.y + s.h;
  });
}

/** a card is being resized by its edge (null: let go): it follows the pointer, and snaps to its cells when let go */
export function setResizing(id: string | null) {
  if (state.resizing !== id) set({ resizing: id });
}

/** a card is carried over a Grid section's cell (null: it isn't any more): it lands there, the cards in its way move */
export function setFlowCarry(id: string, at: (Landing & { sectionId: string }) | null) {
  const next = at ? { ...at, id } : null;
  const was = state.flowCarry;
  if (was === next || (was && next && carryKey(was) === carryKey(next))) return;
  set({ flowCarry: next });
}
const carryKey = (c: NonNullable<AppState["flowCarry"]>) => `${c.id}:${c.sectionId}:${c.kind === "cell" ? `c${c.c}:${c.r}` : c.kind === "slot" ? `s${c.slot}` : `p${c.x}:${c.y}`}`;

/**
 * Let go where the landing was drawn (state.flowCarry), in the card's own section or another, which it then moves
 * into. A Grid section's cells: the card takes the cell it was carried to, for everyone, and every card in that
 * section is written where it now stands (the ones it moved, and those that only had the first free place, so nothing
 * shifts after). A Flow section's slot: its place in the order. A Free section's spot: there, in front.
 */
export function dropCarried(id: string) {
  const fc = state.flowCarry;
  const o = getObject(id);
  if (!fc || fc.id !== id || !o) return set({ flowCarry: null });
  setDown = { sectionId: fc.sectionId, at: performance.now() };
  const moving = o.sectionId !== fc.sectionId;
  if (fc.kind === "cell") {
    const cells = new Map(sectionFlow(fc.sectionId).cells);
    if (moving) moveObjectToSection(id, fc.sectionId);
    return writeCells(fc.sectionId, cells, id);
  }
  if (fc.kind === "slot") {
    // its place in the order: a number between its new neighbours' (the whole flow numbered again if they share one)
    const sec = sectionById(fc.sectionId);
    const rest = objectsInSection(fc.sectionId).filter((c) => c.id !== id && inFlow(c, sec)).sort(byFlow);
    const slot = Math.max(0, Math.min(rest.length, fc.slot));
    const before = rest[slot - 1];
    const after = rest[slot];
    if (moving) moveObjectToSection(id, fc.sectionId);
    const tied = before && after && flowKey(before) >= flowKey(after);
    const order = tied ? [...rest.slice(0, slot).map((c) => c.id), id, ...rest.slice(slot).map((c) => c.id)] : [id];
    const patch: Partial<Record<string, Record<string, AnyObject>>> = {};
    order.forEach((cid, i) => {
      const f = findObject(cid);
      if (!f) return;
      const bag = (patch[f.key] ??= { ...(state[f.key] as Record<string, AnyObject>) });
      const { side: _side, free: _free, cell: _cell, ...kept } = bag[cid] ?? f.obj;
      bag[cid] = (cid === id ? { ...kept, float: false, flowAt: tied ? i : orderBetween(before && flowKey(before), after && flowKey(after)) } : { ...f.obj, flowAt: i }) as AnyObject;
    });
    return set({ flowCarry: null, ...patch } as Partial<AppState>);
  }
  // a spot on a Free section: it stands there, in front
  if (moving) moveObjectToSection(id, fc.sectionId);
  const f = findObject(id);
  if (!f) return set({ flowCarry: null });
  const zs = objectsInSection(fc.sectionId).filter((c) => c.id !== id).map((c) => c.z ?? 0);
  const { side: _side, cell: _cell, ...kept } = f.obj;
  set({ flowCarry: null, [f.key]: { ...(state[f.key] as Record<string, AnyObject>), [id]: { ...kept, float: true, free: true, x: fc.x, y: fc.y, z: zs.length ? Math.max(...zs) + 1 : 0 } } } as Partial<AppState>);
}

/** a card was set down in this section just now, not put back (FlowLattice.tsx: what it leaves behind as it fades) */
let setDown = { sectionId: "", at: 0 };
export const wasSetDown = (sectionId: string) => setDown.sectionId === sectionId && performance.now() - setDown.at < 250;

/** write each Grid card of a section where `cells` stands it (only those that change), and stop carrying */
function writeCells(sectionId: string, cells: Map<string, Cell>, carried?: string) {
  const patch: Partial<Record<string, Record<string, AnyObject>>> = {};
  for (const [id, c] of cells) {
    const f = findObject(id);
    if (!f || f.obj.sectionId !== sectionId) continue;
    const o = f.obj;
    const was = gridPlaceFrom(o.cell);
    const moved = !was || was.c !== c.c || was.r !== c.r;
    if (!moved && !o.float && id !== carried) continue;
    const bag = (patch[f.key] ??= { ...(state[f.key] as Record<string, AnyObject>) });
    const { side: _side, free: _free, ...rest } = bag[id] ?? o;
    bag[id] = { ...rest, float: false, cell: { c: c.c, r: c.r } } as AnyObject;
  }
  set({ flowCarry: null, ...patch } as Partial<AppState>);
}

/**
 * Tidy, a person's press (never a side effect of switching modes: 2026-12-14, Josh: "if we need to re-organize then
 * that should be a feature"). Grid: the cards packed up in reading order, nothing left between them. Free: each
 * card stood on the cells in reading order, none over another. Flow: the order they read in now, top to bottom.
 */
export function tidySection(sectionId: string) {
  const sec = sectionById(sectionId);
  if (!sec || sec.host) return;
  const f = sectionFlow(sectionId);
  const mode = modeOf(sec);
  if (mode === "grid") return writeCells(sectionId, tidy(f.cells, f.grid.cols));
  const cards = objectsInSection(sectionId)
    .filter((o) => o.id !== sec.host && !o.pinned && !sideOf(o, sec))
    .map((o) => ({ o, p: effectivePos(o), s: objectPixelSize(o) }))
    .sort((a, b) => (Math.abs(a.p.y - b.p.y) > NOTE_H / 3 ? a.p.y - b.p.y : a.p.x - b.p.x));
  const patch: Partial<Record<string, Record<string, AnyObject>>> = {};
  const write = (o: AnyObject, next: Partial<AnyObject>) => {
    const k = findObject(o.id);
    if (!k) return;
    const bag = (patch[k.key] ??= { ...(state[k.key] as Record<string, AnyObject>) });
    bag[o.id] = { ...o, ...next } as AnyObject;
  };
  if (mode === "flow") cards.forEach(({ o }, i) => write(o, { flowAt: i }));
  else {
    const reach = (px: number) => reachOf(px, f.grid);
    const found = arrange(cards.map(({ o, s }) => ({ id: o.id, w: Math.min(f.grid.cols, reach(s.w)), h: reach(s.h) })), f.grid.cols, []);
    for (const { o } of cards) {
      const c = found.get(o.id);
      if (c) write(o, { float: true, x: rectOf(c, f.grid).x, y: rectOf(c, f.grid).y });
    }
  }
  set(patch as Partial<AppState>);
}

/** the scale a card docked to a side of its section is drawn at there (1 for any other card) */
export function sideScale(obj: AnyObject): number {
  return sideOf(obj) ? (sectionFlow(obj.sectionId).scale.get(obj.id) ?? 1) : 1;
}
/** a card as it stands docked to a side: as tall as its section makes it there (itself, anywhere else) */
export function sideSized<T extends AnyObject>(obj: T): T {
  if (!sideOf(obj) || !("h" in obj)) return obj;
  const f = sectionFlow(obj.sectionId);
  const h = f.tall.get(obj.id) ?? obj.h;
  const w = f.wide.get(obj.id) ?? (obj as { w: number }).w;
  return obj.h !== h || (obj as { w: number }).w !== w ? { ...obj, h, w } : obj;
}

/**
 * Where a card would stand in its section, docked each way (content px): at its left side, at its right side, and
 * in the flow. The guides a carried card is shown (components/DockGuides.tsx), laid out at the width and scale the
 * section has now.
 */
export function dockPreview(id: string): { sectionId: string; left: DockRect; right: DockRect; flow: DockRect } | null {
  const o = getObject(id);
  const st = getState();
  const sec = o ? st.sections[o.sectionId] : undefined;
  if (!o || !sec || sec.host || o.pinned || modeOf(sec) !== "flow") return null;
  const f = sectionFlow(sec.id);
  const card = sectionBaseRect(sec.virtual ? st.grid : (st.grids[sec.parent ?? ROOT] ?? DEFAULT_GRID), sec);
  const bodyH = card.h - 2 - SECTION_HEADER;
  const availH = Number.isFinite(bodyH) ? bodyH / Math.max(0.05, f.fit) - CONTENT_PAD * 2 : Infinity;
  const size = objectPixelSize(o);
  const at = (side?: "left" | "right"): DockRect => {
    const r = flowAt(sec, f.availW, availH, { id, float: false, side });
    const p = r.pos.get(id) ?? { x: 0, y: 0 };
    const k = r.scale.get(id) ?? 1;
    const h = r.tall.has(id) ? r.tall.get(id)! + ("sourceTableId" in o ? HEADER_H : 0) : size.h;
    return { x: p.x, y: p.y, w: (r.wide.get(id) ?? size.w) * k, h: h * k };
  };
  return { sectionId: sec.id, left: at("left"), right: at("right"), flow: at() };
}
export interface DockRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** where an object actually sits in section content space */
export function effectivePos(obj: AnyObject): { x: number; y: number } {
  const sec = sectionById(obj.sectionId);
  // where it was put, unless its section lays it out: its cells (Grid), the flow or a side (Flow)
  if (obj.float && !inGrid(obj, sec) && !(sec && !sec.host && modeOf(sec) === "flow")) return { x: obj.x, y: obj.y };
  return sectionLayout(obj.sectionId).get(obj.id) ?? { x: obj.x, y: obj.y };
}

/**
 * A card as it is drawn in its section's cells: the size of the cells it covers (a picture as wide as them, its
 * shape kept); and in a Flow section, no wider than the room it wraps in (flowBox). Itself anywhere else, and a Text
 * or a minimized card everywhere (their own size).
 */
export function gridSized<T extends AnyObject>(obj: T): T {
  // being resized it follows the pointer; its cells show where it will snap (FlowLattice)
  if (obj.folded || (obj as { line?: boolean }).line || state.resizing === obj.id || !(inGrid(obj) || inFlow(obj))) return obj;
  const px = sectionFlow(obj.sectionId).size.get(obj.id);
  if (!px) return obj;
  const h = "sourceTableId" in obj ? px.h - HEADER_H : px.h;
  const w = px.w;
  if ("cols" in obj) return obj.w === w && obj.h === h ? obj : { ...obj, w, h };
  return Math.abs((obj as { w: number }).w - w) < 0.01 && Math.abs((obj as { h: number }).h - h) < 0.01 ? obj : { ...obj, w, h };
}

/**
 * In front of every other card of its section (2026-12-13, Josh: "In free mode you should bring the object you are
 * holding to the forefront by default"): where cards lie over each other, the one picked up comes to the top.
 */
export function raiseCard(id: string, how: "front" | "forward" | "backward" | "back" = "front") {
  const found = findObject(id);
  if (!found) return;
  const o = found.obj;
  const others = objectsInSection(o.sectionId).filter((x) => x.id !== id && !inGrid(x));
  const zs = others.map((x) => x.z ?? 0);
  const me = o.z ?? 0;
  let z = me;
  if (how === "front") z = zs.length && Math.max(...zs) >= me ? Math.max(...zs) + 1 : me;
  else if (how === "back") z = zs.length && Math.min(...zs) <= me ? Math.min(...zs) - 1 : me;
  else {
    // past the next card in that direction
    const past = how === "forward" ? zs.filter((x) => x >= me).sort((a, b) => a - b)[0] : zs.filter((x) => x <= me).sort((a, b) => b - a)[0];
    if (past !== undefined) z = how === "forward" ? past + 1 : past - 1;
  }
  if (z === me) return;
  set({ [found.key]: { ...(state[found.key] as Record<string, AnyObject>), [id]: { ...o, z } } } as Partial<AppState>);
}

export function trackOffsets(tracks: number[]): number[] {
  const out = [0];
  for (const t of tracks) out.push(out[out.length - 1] + t);
  return out;
}

/** full cell-span rect of a section in grid world space */
export function sectionCellRect(grid: GridTracks, s: Section) {
  const xo = trackOffsets(grid.cols);
  const yo = trackOffsets(grid.rows);
  return {
    x: xo[s.c0],
    y: yo[s.r0],
    w: xo[s.c1 + 1] - xo[s.c0],
    h: yo[s.r1 + 1] - yo[s.r0],
  };
}

/** the card rect a section has in its cells (in from the cell span by the grid's room: protocol tracks.ts) */
export function sectionBaseRect(grid: GridTracks, s: Section) {
  const r = sectionCellRect(grid, s);
  const inset = sectionInset(grid);
  return {
    x: r.x + inset,
    y: r.y + inset,
    w: r.w - inset * 2,
    h: r.h - inset * 2,
  };
}

/**
 * The visible card rect. An expanded section grows from its top-left corner
 * until everything it holds shows at full size: it becomes its own grid, and
 * the wheel pans across it like any other part of the board.
 */
export function sectionCardRect(grid: GridTracks, s: Section) {
  const rest = sectionRestRect(grid, s);
  const e = sectionEase.get(s.id);
  if (!e) return rest;
  // the card's own transition, when it has one, is the clock; else time since the start (and never past 3× the time)
  const own = e.progress?.();
  const p = clock() - e.t0 > SECTION_EASE_MS * 3 ? 1 : (own ?? (clock() - e.t0) / SECTION_EASE_MS);
  if (p >= 1) {
    sectionEase.delete(s.id);
    return rest;
  }
  const k = settle(Math.max(0, p));
  return { x: e.from.x + (rest.x - e.from.x) * k, y: e.from.y + (rest.y - e.from.y) * k, w: e.from.w + (rest.w - e.from.w) * k, h: e.from.h + (rest.h - e.from.h) * k };
}

/** where the card comes to rest: what the DOM is given (its CSS eases it there) */
export function sectionRestRect(grid: GridTracks, s: Section) {
  const base = sectionBaseRect(grid, s);
  if (getState().expandedSection !== s.id || s.host) return base;
  const { extent } = sectionFlow(s.id);
  return { ...base, w: Math.max(base.w, extent.w + 2), h: Math.max(base.h, SECTION_HEADER + extent.h + 2) };
}

/**
 * Opening or closing a section eases its card over 0.5 s (App.css: .section-card,
 * var(--ease-settle)). sectionCardRect follows the same curve meanwhile, so the
 * wires and landings that read it travel with the card instead of jumping to
 * the end at once (the wire layer redraws every frame).
 */
const SECTION_EASE_MS = 500;
const sectionEase = new Map<string, { from: { x: number; y: number; w: number; h: number }; t0: number; progress?: () => number | null }>();
let clock = () => performance.now();

/**
 * A section card's size just changed in the DOM (opened or closed): from now,
 * sectionCardRect eases from `from` (where the card was drawn) to where it
 * rests, on the CSS's curve and time. SectionView calls it as the new size
 * lands, so the two start on the same frame.
 */
export function startSectionEase(id: string, from: { x: number; y: number; w: number; h: number }, progress?: () => number | null) {
  sectionEase.set(id, { from, t0: clock(), progress });
}
/** tests: a clock they turn by hand */
export function setSectionClock(fn: () => number) {
  clock = fn;
}

/** cubic-bezier(x1, y1, x2, y2) as a function of progress, as CSS draws it */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const bx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
  const by = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  const dx = (t: number) => 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= (bx(t) - x) / d;
    }
    // Newton can wander on a flat stretch: settle it by halving
    if (t < 0 || t > 1 || Math.abs(bx(t) - x) > 1e-4) {
      let lo = 0;
      let hi = 1;
      t = x;
      for (let i = 0; i < 30; i++) {
        if (bx(t) < x) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
    }
    return by(t);
  };
}
const settle = cubicBezier(0.22, 1.3, 0.36, 1);

export function gridSize(grid: GridTracks) {
  const xo = trackOffsets(grid.cols);
  const yo = trackOffsets(grid.rows);
  return { w: xo[xo.length - 1], h: yo[yo.length - 1] };
}

/**
 * Live (mid-spring) object positions in section content space, written by
 * the object components each animation frame — lets wires and snap targets
 * track cards while they're being dragged or reflowing.
 */
export const liveObjPos = new Map<string, { x: number; y: number }>();

/** world rect of a single grid cell */
export function gridCellRect(grid: GridTracks, c: number, r: number) {
  const xo = trackOffsets(grid.cols);
  const yo = trackOffsets(grid.rows);
  return { x: xo[c], y: yo[r], w: grid.cols[c], h: grid.rows[r] };
}

/** which grid cell contains a world point (null when outside the grid) */
export function cellAtWorld(x: number, y: number): { c: number; r: number } | null {
  const { grid } = getState();
  const xo = trackOffsets(grid.cols);
  const yo = trackOffsets(grid.rows);
  if (x < 0 || y < 0 || x >= xo[xo.length - 1] || y >= yo[yo.length - 1]) return null;
  let c = 0;
  while (c < grid.cols.length - 1 && x >= xo[c + 1]) c++;
  let r = 0;
  while (r < grid.rows.length - 1 && y >= yo[r + 1]) r++;
  return { c, r };
}

export function sectionCovering(c: number, r: number): Section | null {
  for (const s of Object.values(getState().sections)) {
    if (s.c0 <= c && c <= s.c1 && s.r0 <= r && r <= s.r1) return s;
  }
  return null;
}

/** grid cells not covered by any section */
export function emptyCells(): Array<{ c: number; r: number }> {
  const { grid } = getState();
  const out: Array<{ c: number; r: number }> = [];
  for (let c = 0; c < grid.cols.length; c++) {
    for (let r = 0; r < grid.rows.length; r++) {
      if (!sectionCovering(c, r)) out.push({ c, r });
    }
  }
  return out;
}

/** the app a section hosts, if it still lives there */
export function hostOf(sectionId: string): PanelMeta | null {
  const st = getState();
  const id = (st.sections[sectionId] ?? st.allSections[sectionId])?.host;
  const p = id ? st.panels[id] : undefined;
  return p && p.sectionId === sectionId ? p : null;
}

/**
 * A wire between two sections that both stepped back for an expanded one:
 * it fades with them (DESIGN §5 Section body). A wire with an end in the open
 * section stays, so you can see what it's connected to.
 */
export function wireBackstage(st: AppState, fromSection: string | undefined, toSection: string | undefined): boolean {
  const open = st.expandedSection;
  if (!open || !st.sections[open]) return false;
  return fromSection !== open && toSection !== open;
}

export function isHosted(obj: AnyObject): boolean {
  return getState().sections[obj.sectionId]?.host === obj.id;
}

/** the part of a section below its header — where a hosted app lives */
export function sectionBodyRect(grid: GridTracks, s: Section) {
  const card = sectionCardRect(grid, s);
  return { x: card.x, y: card.y + SECTION_HEADER, w: card.w, h: card.h - SECTION_HEADER };
}

/** world-space rect of an object (accounts for section position + fit); `s` is the scale it's drawn at */
export function objectWorldRect(obj: AnyObject) {
  return worldRect(obj, false);
}
/** where it comes to rest: its own place, and its section's fit once that has settled to the cards it holds now */
export function objectRestRect(obj: AnyObject) {
  return worldRect(obj, true);
}
function worldRect(obj: AnyObject, rest: boolean) {
  obj = shown(obj);
  const st = getState();
  const sec = st.sections[obj.sectionId];
  if (!sec) return null;
  if (sec.host === obj.id) return { ...sectionBodyRect(st.grid, sec), s: 1 }; // a hosted app is the section
  if (obj.pinned && pinnedOf(sec.id)?.id === obj.id) {
    // pinned: it spans the section's body from its top-left, at the scale that makes its width the section's
    const body = sectionBodyRect(st.grid, sec);
    const k = pinnedScale(sec, obj);
    return { x: body.x + 1, y: body.y + 1, w: body.w - 2, h: Math.min(body.h - 2, objectPixelSize(obj).h * k), s: k };
  }
  const card = sectionCardRect(st.grid, sec);
  const s = rest ? sectionFlow(sec.id).fit : sectionFit(sec.id);
  // docked to a side: where the flow puts it, at the scale that makes it the section's height
  const k = sideScale(obj);
  const size = objectPixelSize(sideSized(gridSized(obj)));
  const w = size.w * k;
  const h = size.h * k;
  const pos = rest || sideOf(obj, sec) ? effectivePos(obj) : (liveObjPos.get(obj.id) ?? effectivePos(obj));
  // a Flow section scrolls its wrapped cards (lib/flowScroll.ts); the ones pinned to its sides stay
  const up = inFlow(obj, sec) ? flowScrollOf(sec.id) : 0;
  // + the section card's 1 px border: its body is laid out inside it, and wires
  // must land where the DOM puts the card (ports sit on this rect's edges).
  // The body draws its content at the section's fit, scaled from its top-left.
  return {
    x: card.x + 1 + (CONTENT_PAD + pos.x) * s,
    y: card.y + 1 + SECTION_HEADER + (CONTENT_PAD + pos.y - up) * s,
    w: w * s,
    h: h * s,
    s,
  };
}

/**
 * The window a wire between two objects is seen through: when both sit in one
 * section's scrolling body, that body — so a wire to a card scrolled out of
 * view runs to the section's edge rather than across the grid. Otherwise none.
 */
export function wireClipRect(a: AnyObject, b: AnyObject) {
  const sec = sharedSection(a, b);
  return sec ? sectionBodyRect(getState().grid, sec) : null;
}

/** the section whose scrolling body holds both objects (neither a hosted app), if any */
export function sharedSection(a: AnyObject, b: AnyObject) {
  const sec = a.sectionId === b.sectionId ? getState().sections[a.sectionId] : undefined;
  return sec && sec.host !== a.id && sec.host !== b.id ? sec : null;
}

/** Point an SVG wire group at its clip window (a `clipPath` with one rect inside the group), or let it run free. */
export function applyWireClip(g: SVGGElement, clip: { x: number; y: number; w: number; h: number } | null) {
  const path = g.querySelector("clipPath");
  const rect = path?.querySelector("rect");
  if (!clip || !path || !rect) {
    g.removeAttribute("clip-path");
    return;
  }
  rect.setAttribute("x", String(clip.x));
  rect.setAttribute("y", String(clip.y));
  rect.setAttribute("width", String(clip.w));
  rect.setAttribute("height", String(clip.h));
  g.setAttribute("clip-path", `url(#${path.id})`);
}

// ---------- store ----------

const firstSectionId = uid("sec");

const firstSection: Section = { id: firstSectionId, name: "Section 1", c0: 0, r0: 0, c1: 0, r1: 0 };
const firstGrid: GridTracks = { cols: [DEFAULT_COL_W], rows: [DEFAULT_ROW_H] };

let state: AppState = {
  grid: firstGrid,
  sections: { [firstSectionId]: firstSection },
  allSections: { [firstSectionId]: firstSection },
  grids: { [ROOT]: firstGrid },
  level: null,
  tables: {},
  maps: {},
  notes: {},
  media: {},
  panels: {},
  links: {},
  activeSectionId: firstSectionId,
  focusLevel: "grid",
  activeObjectId: null,
  snapRequest: { kind: "all", nonce: Math.random() },
  sectionDragTarget: null,
  flowCarry: null,
  resizing: null,
  pendingRemoval: null,
  pickedSections: [],
  archivedSections: {},
  chromeSection: null,
  expandedSection: null,
  layoutEpoch: 0,
  peeked: [],
};

const listeners = new Set<() => void>();

/**
 * Sync bridge: the board's Y.Doc (sync/board.ts) registers here. Every local
 * change is offered to it; remote changes come back through applyRemote()
 * and are not echoed.
 */
let syncHook: ((next: AppState, prev: AppState) => void) | null = null;
let applyingRemote = false;

export function setSyncHook(fn: typeof syncHook) {
  syncHook = fn;
}

/** the store as it starts: one blank section, no cards (an empty grid is seeded from this, never from the last one) */
export function blankStore() {
  const id = uid("sec");
  applyRemote({
    level: null,
    allSections: { [id]: { ...firstSection, id } },
    grids: { [ROOT]: DEFAULT_GRID },
    archivedSections: {},
    tables: {},
    maps: {},
    notes: {},
    media: {},
    panels: {},
    links: {},
  });
}

export function applyRemote(partial: Partial<AppState>) {
  applyingRemote = true;
  try {
    state = settleLevels(state, { ...state, ...partial }, partial, false);
    emit();
  } finally {
    applyingRemote = false;
  }
}

let holds = 0;
let missed = false;
function emit() {
  if (holds) {
    missed = true;
    return;
  }
  for (const fn of listeners) fn();
}
/**
 * The state changes and is saved as ever, and the page draws none of it until the returned function is called: what is
 * already moving gets its first frame before a large redraw (quick/fly.ts).
 */
export function holdDrawing(): () => void {
  let held = true;
  holds++;
  return () => {
    if (!held) return;
    held = false;
    if (--holds) return;
    if (missed) {
      missed = false;
      emit();
    }
  };
}

/** draws cards that change section on their way there (quick/fly.ts); with nothing to draw them they are just there */
let flight: ((ids: string[], change: () => void) => void) | null = null;
export function setCardFlight(fn: typeof flight) {
  flight = fn;
}
export function seeMoved(ids: string[], change: () => void) {
  if (flight && ids.length) flight(ids, change);
  else change();
}

// dev: let the browser console (and headless checks) read the live model
// the test hooks: the dev server, and a build made for the e2e checks (E2E_BUILD sets VITE_E2E_HOOKS)
if ((import.meta.env?.DEV || import.meta.env?.VITE_E2E_HOOKS) && typeof window !== "undefined") (window as unknown as { __foundation: unknown }).__foundation = { getState: () => state, setState: (p: Partial<AppState>) => set(p), workbook, sectionCardRect, objectWorldRect, expandSection, sectionFlow, setSectionMode, flowScrollOf, scrollFlow, splitSection, addNote, setObjectSide };

export function getState(): AppState {
  return state;
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Changes only when cards or sections come or go (not on every drag frame):
 * for views that look things up by id, like a session's steps.
 */
export function useObjectSetVersion(): string {
  return useSyncExternalStore(subscribe, () => {
    const st = getState();
    return [st.panels, st.notes, st.tables, st.maps, st.media, st.sections].map((r) => Object.keys(r).length).join(",");
  });
}

/** the whole store: renders on every change. Board-wide layers read a slice instead (state/slices.ts) */
export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState);
}

/** one panel by id (or nothing): for a page that follows the machine card it came from */
export function usePanel(id: string | undefined): PanelMeta | undefined {
  return useSyncExternalStore(subscribe, () => (id ? state.panels[id] : undefined));
}

/** what one section draws from the store: its cards, its app, and which of them is active */
export interface SectionSnap {
  /** the cards in the section's flow (not its hosted app, nor the card pinned to it) */
  objects: AnyObject[];
  host: PanelMeta | null;
  /** the card pinned to the section: it spans it, under the flow */
  pinned: AnyObject | null;
  /** the active card, if it's one of this section's */
  activeObjectId: string | null;
  sectionFocus: boolean;
  pendingRemoval: boolean;
  /** picked with Shift, together with others (store pickSection) */
  picked: boolean;
  /** how the section presents its cards (see SectionFlow) — numbers, so an unchanged flow doesn't re-render */
  fit: number;
  clipped: boolean;
  availW: number;
  extentW: number;
  extentH: number;
  /** the cards docked to a side, with the scale and place of each (a string, so an unchanged one doesn't re-render) */
  sides: string;
  /** opened as its own grid in this window */
  expanded: boolean;
  /** its head and foot are out (its menu pressed, in this window) */
  chromeOpen: boolean;
  /** a Flow section: how far its flow runs past its body and how much the body shows (content px) */
  overflow: number;
  viewH: number;
  /** a card carried in it and the place it would land ("id:index"), so the others re-lay to make room; "" for none */
  carry: string;
}

function flowFields(sectionId: string) {
  const f = sectionFlow(sectionId);
  let sides = "";
  for (const [id, k] of f.scale) {
    const p = f.pos.get(id);
    sides += `${id}:${k.toFixed(4)}:${Math.round(p?.x ?? 0)}:${Math.round(p?.y ?? 0)}:${Math.round(f.tall.get(id) ?? 0)}:${Math.round(f.wide.get(id) ?? 0)};`;
  }
  // a note standing beside a card can move the cards after it (a Flow section, a card with no place of its own)
  for (const [id, list] of f.notes) for (const n of list) sides += `${id}:${n.id}:${n.side}:${Math.round(n.w)}:${Math.round(n.h)};`;
  return { fit: f.fit, clipped: f.clipped, availW: f.availW, extentW: f.extent.w, extentH: f.extent.h, sides, overflow: f.overflow, viewH: f.viewH };
}

const sectionSnaps = new Map<string, { st: AppState; snap: SectionSnap }>();

export function sectionSnap(sectionId: string): SectionSnap {
  const cached = sectionSnaps.get(sectionId);
  if (cached && cached.st === state) return cached.snap;
  const host = hostOf(sectionId);
  const pinned = pinnedOf(sectionId);
  const objects = objectsInSection(sectionId).filter((o) => o.id !== host?.id && o.id !== pinned?.id);
  const a = state.focusLevel === "object" ? state.activeObjectId : null;
  const next: SectionSnap = {
    objects,
    host,
    pinned,
    activeObjectId: a && (a === host?.id || a === pinned?.id || objects.some((o) => o.id === a)) ? a : null,
    sectionFocus: state.focusLevel === "section",
    pendingRemoval: state.pendingRemoval === sectionId,
    picked: state.pickedSections.includes(sectionId),
    ...flowFields(sectionId),
    expanded: state.expandedSection === sectionId,
    chromeOpen: state.chromeSection === sectionId,
    carry: state.flowCarry?.sectionId === sectionId ? carryKey(state.flowCarry) : state.resizing && objectsInSection(sectionId).some((o) => o.id === state.resizing) ? `resize:${state.resizing}` : "",
  };
  const prev = cached?.snap;
  // the same cards keep the same array, so the section's layout (and its cards' props) hold
  if (prev && prev.objects.length === objects.length && prev.objects.every((o, i) => o === objects[i])) next.objects = prev.objects;
  const same =
    prev &&
    prev.objects === next.objects &&
    prev.host === next.host &&
    prev.pinned === next.pinned &&
    prev.activeObjectId === next.activeObjectId &&
    prev.sectionFocus === next.sectionFocus &&
    prev.pendingRemoval === next.pendingRemoval &&
    prev.picked === next.picked &&
    prev.fit === next.fit &&
    prev.clipped === next.clipped &&
    prev.availW === next.availW &&
    prev.extentW === next.extentW &&
    prev.extentH === next.extentH &&
    prev.sides === next.sides &&
    prev.overflow === next.overflow &&
    prev.viewH === next.viewH &&
    prev.expanded === next.expanded &&
    prev.chromeOpen === next.chromeOpen &&
    prev.carry === next.carry;
  const snap = same ? prev : next;
  sectionSnaps.set(sectionId, { st: state, snap });
  return snap;
}

/**
 * One section's slice of the store. A section re-renders when its own cards
 * change, or the active card moves into, out of or within it — not when a
 * card elsewhere is pressed, dragged or typed in (which used to re-render
 * every section and every card on the board).
 */
export function useSection(sectionId: string): SectionSnap {
  return useSyncExternalStore(subscribe, () => sectionSnap(sectionId));
}

function set(partial: Partial<AppState>) {
  const prev = state;
  state = settleLevels(prev, { ...state, ...partial }, partial, !applyingRemote);
  if (!applyingRemote && syncHook) syncHook(state, prev);
  emit();
}

// ---------- grids within grids ----------

/** the sections whose grid is this one's (none: the board's own) */
export function childrenOf(id: string | null, all: Record<string, Section> = state.allSections): Section[] {
  return Object.values(all).filter((s) => (s.parent ?? null) === id);
}

/** a section that holds sections (a grid of its own) rather than cards */
export function isGridSection(id: string): boolean {
  return Object.values(state.allSections).some((s) => s.parent === id);
}

/** a section by id at any depth (the one in view first: an opened section's own cards show as it) */
export function sectionById(id: string): Section | undefined {
  return state.sections[id] ?? state.allSections[id];
}

/** where cards for this section really go: itself, or (a grid of sections) its first section, top-left first */
export function leafSection(id: string): string {
  let at = id;
  for (let guard = 0; guard < 16; guard++) {
    const kids = childrenOf(at).sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
    if (!kids.length) return at;
    at = kids[0].id;
  }
  return at;
}

/** the chain from the board down to a level: [] on the board, [Design] in it, [Design, Sketches] … */
export function levelPath(level: string | null = state.level): Section[] {
  const out: Section[] = [];
  let at = level ? state.allSections[level] : undefined;
  for (let guard = 0; at && guard < 16; guard++) {
    out.unshift(at);
    at = at.parent ? state.allSections[at.parent] : undefined;
  }
  return out;
}

const DEFAULT_GRID: GridTracks = { cols: [DEFAULT_COL_W], rows: [DEFAULT_ROW_H] };

/**
 * A section opened that holds cards: one section filling its grid, at the
 * size that shows them all at full size (as Expand did before it opened a
 * grid), at least as big as the section was.
 */
function leafGrid(st: AppState, sec: Section): GridTracks {
  const own = st.grids[sec.id];
  if (own) return own;
  const base = sectionBaseRect(st.grids[sec.parent ?? ROOT] ?? DEFAULT_GRID, sec);
  const w = Number.isFinite(base.w) ? base.w : DEFAULT_COL_W - SECTION_INSET * 2;
  const h = Number.isFinite(base.h) ? base.h : DEFAULT_ROW_H - SECTION_INSET * 2;
  const { extent } = flowAt(sec, Math.max(360, w - CONTENT_PAD * 2));
  return {
    cols: [Math.round(Math.max(w, extent.w + 2) + SECTION_INSET * 2)],
    rows: [Math.round(Math.max(h, SECTION_HEADER + extent.h + 2) + SECTION_INSET * 2)],
  };
}

/** the grid and sections one level shows */
function levelView(st: AppState, level: string | null): { grid: GridTracks; sections: Record<string, Section> } {
  if (!level) {
    const sections: Record<string, Section> = {};
    for (const s of childrenOf(null, st.allSections)) sections[s.id] = s;
    return { grid: st.grids[ROOT] ?? DEFAULT_GRID, sections };
  }
  const kids = childrenOf(level, st.allSections);
  const grid = st.grids[level] ?? (kids.length ? DEFAULT_GRID : leafGrid(st, st.allSections[level]));
  const sections: Record<string, Section> = {};
  if (kids.length) for (const s of kids) sections[s.id] = s;
  else {
    const me = st.allSections[level];
    sections[level] = { ...me, parent: level, virtual: true, c0: 0, r0: 0, c1: grid.cols.length - 1, r1: grid.rows.length - 1 };
  }
  return { grid, sections };
}

/**
 * Keep the whole and the view in step. A level change (or a remote change to
 * the whole) derives the view; a local edit to the view (`sections`, `grid`)
 * is folded back into the whole. Adding or splitting beside an opened
 * section's own cards makes them a real section first, so the opened section
 * becomes a grid of sections.
 */
function settleLevels(prev: AppState, next: AppState, partial: Partial<AppState>, local: boolean): AppState {
  // the opened section went away (removed here or by someone else): back to the nearest level that's left
  let level = next.level;
  while (level && !next.allSections[level]) level = prev.allSections[level]?.parent ?? null;
  if (level !== next.level) next = { ...next, level };
  // an edit to what's in view: made here, or handed in whole as one level (not the whole board's sections)
  const viewEdit =
    ("sections" in partial || "grid" in partial) && next.level === prev.level && (local || !("allSections" in partial || "grids" in partial));
  if (!viewEdit) {
    if (next.level === prev.level && next.allSections === prev.allSections && next.grids === prev.grids && !("level" in partial)) return next;
    const view = levelView(next, next.level);
    // the view is the same objects when nothing it shows changed, so sections don't re-render for nothing
    const sameSections =
      Object.keys(view.sections).length === Object.keys(prev.sections).length && Object.entries(view.sections).every(([id, s]) => sameSection(prev.sections[id], s));
    const fixed = { ...next, grid: sameGrid(prev.grid, view.grid) ? prev.grid : view.grid, sections: sameSections ? prev.sections : view.sections };
    if (!fixed.sections[fixed.activeSectionId]) {
      const first = Object.keys(fixed.sections)[0];
      if (first) fixed.activeSectionId = first;
    }
    return fixed;
  }
  // a local edit at this level: fold it into the whole
  const L = next.level;
  const all: Record<string, Section> = { ...(partial.allSections ?? prev.allSections) };
  const grids = { ...(partial.grids ?? prev.grids) };
  for (const s of Object.values(all)) if ((s.parent ?? null) === L) delete all[s.id];
  let sections = next.sections;
  const virtual = L ? sections[L] : undefined;
  const others = Object.values(sections).filter((s) => !s.virtual);
  let out = next;
  let materialized = false;
  if (L && virtual?.virtual) {
    if (others.length === 0) {
      // still one section of cards: what changed on it is the opened section's own
      all[L] = { ...all[L], name: virtual.name, host: virtual.host };
    } else {
      // made real: the cards (and a hosted app) move into a section of their own, in this grid
      materialized = true;
      const real: Section = { id: uid("sec"), name: virtual.name, c0: virtual.c0, r0: virtual.r0, c1: virtual.c1, r1: virtual.r1, parent: L, ...(virtual.host ? { host: virtual.host } : {}) };
      all[L] = { ...all[L], host: undefined };
      sections = { ...sections };
      delete sections[L];
      sections[real.id] = real;
      const moved: Partial<AppState> = {};
      for (const key of ["tables", "maps", "notes", "media", "panels"] as const) {
        const rec = out[key] as Record<string, AnyObject>;
        if (!Object.values(rec).some((o) => o.sectionId === L)) continue;
        const copy = { ...rec };
        for (const o of Object.values(copy)) if (o.sectionId === L) copy[o.id] = { ...o, sectionId: real.id };
        (moved as Record<string, unknown>)[key] = copy;
      }
      out = {
        ...out,
        ...moved,
        sections,
        activeSectionId: out.activeSectionId === L ? real.id : out.activeSectionId,
        sectionDragTarget: out.sectionDragTarget?.sectionId === L ? { ...out.sectionDragTarget, sectionId: real.id } : out.sectionDragTarget,
      };
    }
  }
  for (const s of Object.values(sections)) {
    if (s.virtual) continue;
    all[s.id] = (s.parent ?? null) === L ? s : L ? { ...s, parent: L } : withoutParent(s);
  }
  // an opened section's tracks are kept once they change, or once its cards became a section of their own
  if (out.grid !== prev.grid || materialized || (!L && !grids[ROOT])) grids[L ?? ROOT] = out.grid;
  // sections whose grid is gone go with it, and so do their cards
  const gone = new Set<string>();
  for (let changed = true; changed; ) {
    changed = false;
    for (const s of Object.values(all)) {
      if (s.parent && !all[s.parent]) {
        delete all[s.id];
        delete grids[s.id];
        gone.add(s.id);
        changed = true;
      }
    }
  }
  for (const id of Object.keys(grids)) if (id !== ROOT && !all[id]) delete grids[id];
  if (gone.size) {
    for (const key of ["tables", "maps", "notes", "media", "panels"] as const) {
      const rec = out[key] as Record<string, AnyObject>;
      if (!Object.values(rec).some((o) => gone.has(o.sectionId))) continue;
      const copy = { ...rec };
      for (const o of Object.values(copy)) if (gone.has(o.sectionId)) delete copy[o.id];
      out = { ...out, [key]: copy };
    }
  }
  // (virtual sections never enter the whole; the view keeps a materialised one as real)
  // the view holds the same section objects as the whole (with their parent), the opened section's own cards aside
  const view: Record<string, Section> = {};
  let viewChanged = false;
  for (const [id, s] of Object.entries(out.sections)) {
    const v = s.virtual ? s : (all[id] ?? s);
    if (v !== s) viewChanged = true;
    view[id] = v;
  }
  return { ...out, sections: viewChanged ? view : out.sections, allSections: all, grids };
}

function withoutParent(s: Section): Section {
  if (!("parent" in s)) return s;
  const { parent: _p, ...rest } = s;
  return rest;
}

function sameSection(a: Section | undefined, b: Section): boolean {
  return !!a && a.name === b.name && a.c0 === b.c0 && a.c1 === b.c1 && a.r0 === b.r0 && a.r1 === b.r1 && a.host === b.host && a.parent === b.parent && a.virtual === b.virtual && a.mode === b.mode && a.layout === b.layout;
}

function sameGrid(a: GridTracks, b: GridTracks): boolean {
  return a.room === b.room && a.cols.length === b.cols.length && a.rows.length === b.rows.length && a.cols.every((v, i) => v === b.cols[i]) && a.rows.every((v, i) => v === b.rows[i]);
}

/**
 * Open a section full-screen as its own grid (sections are grids within
 * themselves), or with null go back up one level. The camera frames the new
 * level; going up, it frames the section you came out of. Local to this window.
 */
export function openLevel(id: string | null) {
  const from = state.level;
  if (id === from) return;
  if (id && !state.allSections[id]) return;
  // going up: frame the section you came out of, as it sits in the grid you're back in
  const path = levelPath(from);
  const at = id === null ? 0 : path.findIndex((s) => s.id === id) + 1;
  const cameFrom = at > 0 || id === null ? path[at] : undefined;
  set({
    level: id,
    expandedSection: null,
    focusLevel: "section",
    activeObjectId: null,
    ...(cameFrom ? { activeSectionId: cameFrom.id } : {}),
    snapRequest: cameFrom ? { kind: "section", id: cameFrom.id, nonce: Math.random() } : { kind: "all", nonce: Math.random() },
  });
}

/** one level up (Esc, the breadcrumb's back) */
export function levelUp() {
  const at = state.level ? state.allSections[state.level] : undefined;
  if (at) openLevel(at.parent ?? null);
}

// ---------- snap / focus ----------

export function requestSnap(target: SnapTarget) {
  // a note asked for by name (a search, a link, an agent's pointing) that lies in a pile: its pile is where it is
  const n = target.kind === "object" ? state.notes[target.id] : undefined;
  const top = n && topOf(n, state.notes);
  if (top) target = { ...target, id: top.id } as SnapTarget;
  set({ snapRequest: { ...target, nonce: Math.random() } });
}

export function setActiveSection(id: string) {
  if (state.activeSectionId === id && state.focusLevel === "section" && !state.activeObjectId)
    return;
  set({ activeSectionId: id, focusLevel: "section", activeObjectId: null });
}

export function setActiveObject(id: string) {
  const found = findObject(id);
  if (!found) return;
  if (state.activeObjectId === id && state.focusLevel === "object") return;
  set({
    activeObjectId: id,
    activeSectionId: found.obj.sectionId,
    focusLevel: "object",
  });
}

export function setFocusGrid() {
  if (state.focusLevel === "grid") return;
  set({ focusLevel: "grid", activeObjectId: null });
}

/** step one level up: object → section → grid */
export function focusUp() {
  if (state.focusLevel === "object") {
    set({ focusLevel: "section", activeObjectId: null });
    requestSnap({ kind: "section", id: state.activeSectionId });
  } else if (state.focusLevel === "section") {
    set({ focusLevel: "grid", activeObjectId: null });
    requestSnap({ kind: "all" });
  } else {
    requestSnap({ kind: "all" });
  }
}

export function getObject(id: string): AnyObject | null {
  return findObject(id)?.obj ?? null;
}

/** spatially nearest section in a direction (for section-level arrows) */
export function neighborSection(fromId: string, dir: "left" | "right" | "up" | "down"): Section | null {
  const st = getState();
  const cur = st.sections[fromId];
  if (!cur) return null;
  const cr = sectionCellRect(st.grid, cur);
  const cx = cr.x + cr.w / 2;
  const cy = cr.y + cr.h / 2;
  let best: { s: Section; score: number } | null = null;
  for (const s of Object.values(st.sections)) {
    if (s.id === fromId) continue;
    const r = sectionCellRect(st.grid, s);
    const x = r.x + r.w / 2;
    const y = r.y + r.h / 2;
    const dx = x - cx;
    const dy = y - cy;
    let primary = 0;
    let cross = 0;
    if (dir === "left") [primary, cross] = [-dx, Math.abs(dy)];
    else if (dir === "right") [primary, cross] = [dx, Math.abs(dy)];
    else if (dir === "up") [primary, cross] = [-dy, Math.abs(dx)];
    else [primary, cross] = [dy, Math.abs(dx)];
    if (primary <= 1) continue; // wrong direction
    const score = primary + cross * 2;
    if (!best || score < best.score) best = { s, score };
  }
  return best?.s ?? null;
}

// ---------- section actions ----------

/** a grid starts with its first section, so a new one is at least its second */
const nextSectionName = () => nextName("Section", Object.values(state.sections), 2);

/**
 * Split a section like a spreadsheet: if it spans multiple tracks, hand the
 * later tracks to the new section; if it spans exactly one, subdivide that
 * track in half — every other section touching the track shifts or widens.
 */
export function splitSection(sectionId: string, dir: "h" | "v") {
  const s = state.sections[sectionId];
  if (!s) return;
  const grid: GridTracks = { ...state.grid, cols: [...state.grid.cols], rows: [...state.grid.rows] };
  const sections: Record<string, Section> = { ...state.sections };
  const fresh: Section = {
    id: uid("sec"),
    name: nextSectionName(),
    c0: 0,
    r0: 0,
    c1: 0,
    r1: 0,
  };

  if (dir === "h") {
    const span = s.c1 - s.c0 + 1;
    if (span > 1) {
      const mid = s.c0 + Math.ceil(span / 2);
      Object.assign(fresh, { c0: mid, c1: s.c1, r0: s.r0, r1: s.r1 });
      sections[sectionId] = { ...s, c1: mid - 1 };
    } else {
      const k = s.c0;
      const w = grid.cols[k];
      grid.cols.splice(k, 1, Math.round(w / 2), Math.round(w / 2));
      for (const o of Object.values(sections)) {
        if (o.id === sectionId) continue;
        const n = { ...o };
        if (n.c0 > k) n.c0++;
        if (n.c1 >= k) n.c1++;
        sections[o.id] = n;
      }
      Object.assign(fresh, { c0: k + 1, c1: k + 1, r0: s.r0, r1: s.r1 });
      sections[sectionId] = { ...s };
    }
  } else {
    const span = s.r1 - s.r0 + 1;
    if (span > 1) {
      const mid = s.r0 + Math.ceil(span / 2);
      Object.assign(fresh, { r0: mid, r1: s.r1, c0: s.c0, c1: s.c1 });
      sections[sectionId] = { ...s, r1: mid - 1 };
    } else {
      const k = s.r0;
      const h = grid.rows[k];
      grid.rows.splice(k, 1, Math.round(h / 2), Math.round(h / 2));
      for (const o of Object.values(sections)) {
        if (o.id === sectionId) continue;
        const n = { ...o };
        if (n.r0 > k) n.r0++;
        if (n.r1 >= k) n.r1++;
        sections[o.id] = n;
      }
      Object.assign(fresh, { r0: k + 1, r1: k + 1, c0: s.c0, c1: s.c1 });
      sections[sectionId] = { ...s };
    }
  }

  sections[fresh.id] = fresh;
  set({
    grid,
    sections,
    activeSectionId: fresh.id,
    snapRequest: { kind: "section", id: fresh.id, nonce: Math.random() },
  });
}

/**
 * Add a fresh section beside an existing one — inserts a new track next to
 * the section's span (spreadsheet insert-column/row: later sections shift,
 * ranges crossing the insertion point widen).
 */
export function addSectionAdjacent(
  sectionId: string,
  dir: "right" | "below" | "left" | "above",
  start: SectionStart = "empty",
) {
  const s = state.sections[sectionId];
  if (!s) return;
  const id = openSection(stretchBy(s, dir), dir === "right" || dir === "left" ? state.grid.cols[dir === "right" ? s.c1 : s.c0] : state.grid.rows[dir === "below" ? s.r1 : s.r0]);
  startSection(id, start);
  return id;
}

/** a fresh section on a new track opened on a line (protocol tracks.ts); the one in use now */
function openSection(at: LineStretch, size: number): string {
  const open = openTrack(state.grid, Object.values(state.sections), at, size);
  const fresh: Section = { id: uid("sec"), name: nextSectionName(), ...open.span };
  set({ grid: open.grid, sections: Object.fromEntries([...open.sections, fresh].map((s) => [s.id, s])), activeSectionId: fresh.id, focusLevel: "section", activeObjectId: null });
  return fresh.id;
}

/** the track a section put on a line opens: as large as the one before it, or a low band across the line */
export function lineAddSize({ axis, line }: Pick<LineStretch, "axis" | "line">, across: boolean): number {
  return across ? trackPx(state.grid, BAND_PX[axis]) : (axis === "col" ? state.grid.cols : state.grid.rows)[Math.max(0, line)];
}

/**
 * A section put on the line between two others (2026-12-23, the owner: "a section should be put between sections";
 * GridGutters' bead): in that stretch, as large as the one before it; or `across` as much of the line as no section
 * lies over, a low band. The camera stays: the person is looking at the line, and what is past it slides along.
 */
export function addSectionOnLine(at: LineStretch, { across = false, start = "empty" }: { across?: boolean; start?: SectionStart } = {}): string {
  const id = openSection(across ? { ...at, ...runOf(state.grid, Object.values(state.sections), at) } : at, lineAddSize(at, across));
  if (!across) fillSection(id, start);
  return id;
}

/**
 * Remove a section and everything in it. A neighbor sharing the exact same
 * track span on one axis absorbs the freed space; tracks no section uses
 * anymore are pruned (spreadsheet delete-column/row).
 */
export function removeSection(id: string) {
  const doomed = state.sections[id];
  if (!doomed || Object.keys(state.sections).length <= 1) return;

  // drop the section's objects
  const tables = { ...state.tables };
  const maps = { ...state.maps };
  const notes = { ...state.notes };
  const media = { ...state.media };
  for (const t of Object.values(tables)) {
    if (t.sectionId === id) {
      workbook.removeTable(t.id);
      delete tables[t.id];
    }
  }
  for (const m of Object.values(maps)) if (m.sectionId === id) delete maps[m.id];
  for (const n of Object.values(notes)) if (n.sectionId === id) delete notes[n.id];
  for (const m of Object.values(media)) {
    if (m.sectionId === id) {
      URL.revokeObjectURL(m.src);
      delete media[m.id];
    }
  }

  const sections: Record<string, Section> = { ...state.sections };
  delete sections[id];
  const grid: GridTracks = { ...state.grid, cols: [...state.grid.cols], rows: [...state.grid.rows] };
  closeSectionHole(grid, sections, doomed);

  const nextActive =
    state.activeSectionId === id ? Object.keys(sections)[0] : state.activeSectionId;
  const objGone =
    state.activeObjectId !== null && !getObjectIn(state.activeObjectId, tables, maps, notes, media);
  set({
    grid,
    sections,
    tables,
    maps,
    notes,
    media,
    activeSectionId: nextActive,
    ...(objGone ? { activeObjectId: null, focusLevel: "grid" as const } : {}),
    snapRequest: { kind: "all", nonce: Math.random() },
    pendingRemoval: null,
    pickedSections: state.pickedSections.filter((x) => x !== id),
    chromeSection: state.chromeSection === id ? null : state.chromeSection,
  });
}

/**
 * The grid without a section that has left it (removed or archived). It goes back to how it was before the section
 * was added: its rows (or columns) come out, and a section that spans across them shrinks back (2026-12-02, Josh:
 * "When I deleted the table it merged the top and bottom, it should have returned to its previous state"). Only when
 * its tracks are shared does a neighbour grow into the hole instead. Then tracks nothing spans are pruned. Mutates.
 */
function closeSectionHole(grid: GridTracks, sections: Record<string, Section>, doomed: Section) {
  if (!removeBand(grid, sections, doomed, "rows") && !removeBand(grid, sections, doomed, "cols")) {
    const others = Object.values(sections);
    const above = others.find((o) => o.c0 === doomed.c0 && o.c1 === doomed.c1 && o.r1 === doomed.r0 - 1);
    const below = others.find((o) => o.c0 === doomed.c0 && o.c1 === doomed.c1 && o.r0 === doomed.r1 + 1);
    const left = others.find((o) => o.r0 === doomed.r0 && o.r1 === doomed.r1 && o.c1 === doomed.c0 - 1);
    const right = others.find((o) => o.r0 === doomed.r0 && o.r1 === doomed.r1 && o.c0 === doomed.c1 + 1);
    if (above) sections[above.id] = { ...above, r1: doomed.r1 };
    else if (below) sections[below.id] = { ...below, r0: doomed.r0 };
    else if (left) sections[left.id] = { ...left, c1: doomed.c1 };
    else if (right) sections[right.id] = { ...right, c0: doomed.c0 };
  }
  pruneEmptyTracks(grid, sections);
}

// ---------- archived sections ----------

/**
 * Whether a section in view can be archived, and why not: never the grid's last section (as with remove), an opened
 * section filling its grid, or a section that is a grid of sections (its inner sections would have no grid to sit in).
 */
export function archivePlan(id: string): { ok: true } | { why: string } {
  const s = state.sections[id];
  if (!s) return { why: "That section isn't on this grid" };
  if (s.virtual) return { why: "Go back up a level to archive this section" };
  if (Object.values(state.sections).filter((x) => !x.virtual).length <= 1) return { why: "A grid keeps at least one section" };
  if (isGridSection(id)) return { why: "A section that is a grid of its own can't be archived yet" };
  return { ok: true };
}

/**
 * Archive a section (2026-12-09, Josh: "archive … instead of delete"): it leaves the grid as a removed one does (its
 * band comes out, or a neighbour takes the room), but nothing in it is removed: every card keeps its `sectionId`,
 * every table its cells, every wire its ends, every file its upload. It waits in `archivedSections` until restored.
 */
export function archiveSection(id: string): boolean {
  if (!("ok" in archivePlan(id))) return false;
  const doomed = state.sections[id];
  const sections: Record<string, Section> = { ...state.sections };
  delete sections[id];
  const grid: GridTracks = { ...state.grid, cols: [...state.grid.cols], rows: [...state.grid.rows] };
  closeSectionHole(grid, sections, doomed);
  const inIt = (oid: string | null) => !!oid && findObject(oid)?.obj.sectionId === id;
  set({
    grid,
    sections,
    archivedSections: { ...state.archivedSections, [id]: { ...doomed, archived: true, archivedAt: Date.now() } },
    activeSectionId: state.activeSectionId === id ? Object.keys(sections)[0] : state.activeSectionId,
    ...(inIt(state.activeObjectId) ? { activeObjectId: null, focusLevel: "grid" as const } : {}),
    pendingRemoval: state.pendingRemoval === id ? null : state.pendingRemoval,
    pickedSections: state.pickedSections.filter((x) => x !== id),
    chromeSection: state.chromeSection === id ? null : state.chromeSection,
  });
  return true;
}

/**
 * Bring an archived section back, with everything it kept: it returns at the right edge of the grid in view as a new
 * column across all its rows (a normal column's width), and the camera goes to it. Back in an opened section of cards,
 * the store makes that one a section of its own beside it (settleLevels), as adding beside it does.
 */
export function restoreSection(id: string): string | null {
  const a = state.archivedSections[id];
  if (!a || state.allSections[id] || state.sections[id]) return null;
  const { archived: _a, archivedAt: _at, parent: _p, virtual: _v, ...rest } = a;
  const grid: GridTracks = { ...state.grid, cols: [...state.grid.cols, trackPx(state.grid, DEFAULT_COL_W)], rows: [...state.grid.rows] };
  const c = grid.cols.length - 1;
  const archivedSections = { ...state.archivedSections };
  delete archivedSections[id];
  set({
    grid,
    sections: { ...state.sections, [id]: { ...rest, c0: c, c1: c, r0: 0, r1: grid.rows.length - 1 } },
    archivedSections,
    activeSectionId: id,
    focusLevel: "section",
    activeObjectId: null,
    snapRequest: { kind: "section", id, nonce: Math.random() },
  });
  return id;
}

/** the cards an archived section keeps (every one, whatever its kind) */
export function archivedCardCount(id: string): number {
  return allObjects().filter((o) => o.sectionId === id).length;
}

/** put a section's head and foot out (its menu pressed), or back with null; one section at a time, in this window */
export function setSectionChrome(id: string | null) {
  if (state.chromeSection !== id) set({ chromeSection: id });
}

/**
 * Take a removed section's band of rows (or columns) out of the grid, when nothing else lives only inside it:
 * every other section touching the band spans across it and is longer than it, so each shrinks back by the band
 * and nothing is left without a cell. The undo of addSectionAdjacent's inserted track. Mutates; false when the
 * band is shared (a neighbour in the same rows, say), leaving everything as it was.
 */
export function removeBand(grid: GridTracks, sections: Record<string, Section>, doomed: Pick<Section, "r0" | "r1" | "c0" | "c1">, axis: "rows" | "cols"): boolean {
  const [a0, a1] = axis === "rows" ? [doomed.r0, doomed.r1] : [doomed.c0, doomed.c1];
  const lo = (o: Section) => (axis === "rows" ? o.r0 : o.c0);
  const hi = (o: Section) => (axis === "rows" ? o.r1 : o.c1);
  const tracks = axis === "rows" ? grid.rows : grid.cols;
  const n = a1 - a0 + 1;
  if (tracks.length - n < 1) return false;
  const others = Object.values(sections);
  if (!others.length) return false;
  for (const o of others) {
    if (hi(o) < a0 || lo(o) > a1) continue;
    if (!(lo(o) <= a0 && hi(o) >= a1 && hi(o) - lo(o) + 1 > n)) return false;
  }
  tracks.splice(a0, n);
  for (const o of others) {
    let l = lo(o);
    let h = hi(o);
    if (l > a1) {
      l -= n;
      h -= n;
    } else if (h >= a0) h -= n;
    sections[o.id] = axis === "rows" ? { ...o, r0: l, r1: h } : { ...o, c0: l, c1: h };
  }
  return true;
}

function getObjectIn(
  id: string,
  ...records: Array<Record<string, AnyObject>>
): AnyObject | undefined {
  for (const r of records) if (r[id]) return r[id];
  return undefined;
}

/** drop tracks that no section spans anymore, shifting spans down */
/**
 * A section left a rectangle of cells empty: grow neighbours into it rather
 * than leave a void. On any side, the sections touching the hole that
 * together cover that whole side (and stay within it) extend across; the side
 * needing the fewest sections wins (one aligned neighbour is the tidiest).
 * Mutates `sections`; returns false when no side lines up (the cells stay
 * empty, each offering "+ Section").
 */
export function fillHole(sections: Record<string, Section>, hole: { c0: number; c1: number; r0: number; r1: number }): boolean {
  const others = Object.values(sections);
  type Side = { list: Section[]; grow: (o: Section) => Section };
  const tiles = (list: Section[], lo: (o: Section) => number, hi: (o: Section) => number, from: number, to: number) => {
    const sorted = [...list].sort((a, b) => lo(a) - lo(b));
    let at = from;
    for (const o of sorted) {
      if (lo(o) !== at || hi(o) > to) return false;
      at = hi(o) + 1;
    }
    return at === to + 1;
  };
  const sides: Side[] = [];
  const above = others.filter((o) => o.r1 === hole.r0 - 1 && o.c0 >= hole.c0 && o.c1 <= hole.c1);
  if (tiles(above, (o) => o.c0, (o) => o.c1, hole.c0, hole.c1)) sides.push({ list: above, grow: (o) => ({ ...o, r1: hole.r1 }) });
  const left = others.filter((o) => o.c1 === hole.c0 - 1 && o.r0 >= hole.r0 && o.r1 <= hole.r1);
  if (tiles(left, (o) => o.r0, (o) => o.r1, hole.r0, hole.r1)) sides.push({ list: left, grow: (o) => ({ ...o, c1: hole.c1 }) });
  const below = others.filter((o) => o.r0 === hole.r1 + 1 && o.c0 >= hole.c0 && o.c1 <= hole.c1);
  if (tiles(below, (o) => o.c0, (o) => o.c1, hole.c0, hole.c1)) sides.push({ list: below, grow: (o) => ({ ...o, r0: hole.r0 }) });
  const right = others.filter((o) => o.c0 === hole.c1 + 1 && o.r0 >= hole.r0 && o.r1 <= hole.r1);
  if (tiles(right, (o) => o.r0, (o) => o.r1, hole.r0, hole.r1)) sides.push({ list: right, grow: (o) => ({ ...o, c0: hole.c0 }) });
  if (!sides.length) return false;
  const best = sides.reduce((a, b) => (b.list.length < a.list.length ? b : a));
  for (const o of best.list) sections[o.id] = best.grow(o);
  return true;
}

function pruneEmptyTracks(grid: GridTracks, sections: Record<string, Section>) {
  const secList = () => Object.values(sections);
  for (let c = grid.cols.length - 1; c >= 0; c--) {
    if (grid.cols.length <= 1) break;
    if (secList().some((o) => o.c0 <= c && c <= o.c1)) continue;
    grid.cols.splice(c, 1);
    for (const o of secList()) {
      const n = { ...o };
      if (n.c0 > c) n.c0--;
      if (n.c1 >= c) n.c1--;
      sections[o.id] = n;
    }
  }
  for (let r = grid.rows.length - 1; r >= 0; r--) {
    if (grid.rows.length <= 1) break;
    if (secList().some((o) => o.r0 <= r && r <= o.r1)) continue;
    grid.rows.splice(r, 1);
    for (const o of secList()) {
      const n = { ...o };
      if (n.r0 > r) n.r0--;
      if (n.r1 >= r) n.r1--;
      sections[o.id] = n;
    }
  }
}

export function setSectionDragTarget(target: AppState["sectionDragTarget"]) {
  const a = state.sectionDragTarget;
  if (
    a?.sectionId === target?.sectionId &&
    a?.c === target?.c &&
    a?.r === target?.r &&
    a?.edge === target?.edge
  )
    return;
  set({ sectionDragTarget: target });
}

/**
 * Move a section to another grid cell: swap spans when dropping onto a
 * sibling, occupy the cell when dropping onto empty grid.
 */
export function moveSectionTo(id: string, c: number, r: number) {
  const s = state.sections[id];
  if (!s) return;
  if (s.c0 <= c && c <= s.c1 && s.r0 <= r && r <= s.r1) return; // dropped on itself
  const sections: Record<string, Section> = { ...state.sections };
  const target = sectionCovering(c, r);
  if (target) {
    sections[id] = { ...s, c0: target.c0, c1: target.c1, r0: target.r0, r1: target.r1 };
    sections[target.id] = { ...target, c0: s.c0, c1: s.c1, r0: s.r0, r1: s.r1 };
  } else {
    sections[id] = { ...s, c0: c, c1: c, r0: r, r1: r };
    // where it was is a hole now: the neighbours that line up grow into it
    const rest = { ...sections };
    delete rest[id];
    fillHole(rest, s);
    Object.assign(sections, rest);
  }
  const grid: GridTracks = { ...state.grid, cols: [...state.grid.cols], rows: [...state.grid.rows] };
  pruneEmptyTracks(grid, sections);
  set({ grid, sections, activeSectionId: id });
}

/** which side of the board a world point lies beyond (null when inside the grid) */
export function edgeAtWorld(x: number, y: number): BoardEdge | null {
  const size = gridSize(getState().grid);
  const out = { left: -x, right: x - size.w, top: -y, bottom: y - size.h };
  let best: BoardEdge | null = null;
  let d = 0;
  for (const k of Object.keys(out) as BoardEdge[]) {
    if (out[k] > d) {
      d = out[k];
      best = k;
    }
  }
  return best;
}

/**
 * Move a section off its cell and append it along a whole side of the board:
 * a new track opens on that side and the section spans the full board beside
 * it. The hole it leaves is absorbed by an aligned neighbour, and tracks
 * nothing spans any more are pruned.
 */
export function moveSectionToEdge(id: string, edge: BoardEdge) {
  const s = state.sections[id];
  if (!s) return;
  const grid: GridTracks = { ...state.grid, cols: [...state.grid.cols], rows: [...state.grid.rows] };
  const sections: Record<string, Section> = { ...state.sections };
  delete sections[id];
  fillHole(sections, s);
  const xo = trackOffsets(grid.cols);
  const yo = trackOffsets(grid.rows);
  // the new track takes the section's own size, within a normal track's
  const width = Math.min(trackPx(grid, DEFAULT_COL_W), Math.max(trackPx(grid, MIN_COL_W), xo[s.c1 + 1] - xo[s.c0]));
  const height = Math.min(trackPx(grid, DEFAULT_ROW_H), Math.max(trackPx(grid, MIN_ROW_H), yo[s.r1 + 1] - yo[s.r0]));
  if (edge === "left" || edge === "right") {
    if (edge === "left") {
      grid.cols.unshift(width);
      for (const o of Object.values(sections)) sections[o.id] = { ...o, c0: o.c0 + 1, c1: o.c1 + 1 };
    } else grid.cols.push(width);
    const c = edge === "left" ? 0 : grid.cols.length - 1;
    sections[id] = { ...s, c0: c, c1: c, r0: 0, r1: grid.rows.length - 1 };
  } else {
    if (edge === "top") {
      grid.rows.unshift(height);
      for (const o of Object.values(sections)) sections[o.id] = { ...o, r0: o.r0 + 1, r1: o.r1 + 1 };
    } else grid.rows.push(height);
    const r = edge === "top" ? 0 : grid.rows.length - 1;
    sections[id] = { ...s, r0: r, r1: r, c0: 0, c1: grid.cols.length - 1 };
  }
  pruneEmptyTracks(grid, sections);
  set({ grid, sections, activeSectionId: id });
}

/** create a fresh section in an uncovered grid cell, started as the person's default (lib/sectionStart.ts) */
export function createSectionAt(c: number, r: number, start: SectionStart = sectionStartDefault()) {
  if (sectionCovering(c, r)) return;
  const fresh: Section = {
    id: uid("sec"),
    name: nextSectionName(),
    c0: c,
    c1: c,
    r0: r,
    r1: r,
  };
  set({
    sections: { ...state.sections, [fresh.id]: fresh },
    activeSectionId: fresh.id,
    snapRequest: { kind: "section", id: fresh.id, nonce: Math.random() },
  });
  startSection(fresh.id, start);
}

/**
 * A section a person adds starts as a sheet (2026-11-18, Josh: "I'd like for the creation of a new section to
 * actually have a few full-screen primitives starting with tables, the table should span to the full width of
 * the section"): a table pinned to it, sized to fill it, drawn on the section's own paper. Unpin it and it is
 * a card like any other; an app opened into a section that still holds only its untouched sheet takes the
 * section instead (addPanel).
 */
function startWithSheet(sectionId: string) {
  const t = createTable(sectionId, undefined, undefined, { quiet: true });
  setObjectPinned(t.id, true);
}

/**
 * Start a fresh section as one of the primitives (lib/sectionStart.ts, 2026-12-02): empty (the default until the
 * person picks another), the sheet above, a note or a map. "app" leaves it empty here: the + that made it opens
 * the command bar (SectionView). The camera goes to the section either way.
 */
export function startSection(sectionId: string, start: SectionStart) {
  fillSection(sectionId, start);
  set({ activeSectionId: sectionId, focusLevel: "section", activeObjectId: null, snapRequest: { kind: "section", id: sectionId, nonce: Math.random() } });
}

function fillSection(sectionId: string, start: SectionStart) {
  if (start === "table") startWithSheet(sectionId);
  else if (start === "note") addNote(sectionId, undefined, { focus: false });
  else if (start === "map") createMap(sectionId);
}

/** a table nobody has written in */
function tableIsBlank(id: string): boolean {
  const t = workbook.getTable(id);
  if (!t) return true;
  for (const c of t.cells.values()) if (c.raw) return false;
  return true;
}

/** the untouched sheet a section started with, when that is all it holds */
function startingSheet(sectionId: string): TableMeta | null {
  const objs = objectsInSection(sectionId);
  const only = objs.length === 1 ? objs[0] : null;
  return only && "cols" in only && only.pinned && tableIsBlank(only.id) ? only : null;
}

// ---------- sections picked together ----------

/**
 * Pick sections together (2026-12-09, Josh: "shift select multiple sections whether they are blank or filled").
 * `toggle` adds or drops one (the section in use joins first, so Shift-click on a second one picks both);
 * `clear` lets them all go. Only sections of the grid in view.
 */
export function pickSection(id: string | null, how: "toggle" | "clear" = "toggle") {
  if (how === "clear" || !id) {
    if (state.pickedSections.length) set({ pickedSections: [] });
    return;
  }
  if (!state.sections[id] || state.sections[id].virtual) return;
  let picked = state.pickedSections.filter((x) => state.sections[x]);
  if (!picked.length && state.activeSectionId !== id && state.sections[state.activeSectionId] && state.focusLevel !== "grid") picked = [state.activeSectionId];
  picked = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
  set({ pickedSections: picked, activeSectionId: id, focusLevel: "section", activeObjectId: null });
}

/**
 * Whether these sections can become one, and which keeps its name: they must fill a rectangle of the grid between
 * them, and none may be a grid of its own. The keeper is the top-left one.
 */
export function mergePlan(ids: string[], sections: Record<string, Section> = state.sections, isGrid: (id: string) => boolean = isGridSection): { keep: string; box: Pick<Section, "c0" | "r0" | "c1" | "r1"> } | { why: string } {
  const picked = [...new Set(ids)].map((id) => sections[id]).filter((s): s is Section => !!s && !s.virtual);
  if (picked.length < 2) return { why: "Pick two or more sections" };
  if (picked.some((s) => isGrid(s.id))) return { why: "A section that is a grid of its own can't be merged" };
  const box = { c0: Math.min(...picked.map((s) => s.c0)), r0: Math.min(...picked.map((s) => s.r0)), c1: Math.max(...picked.map((s) => s.c1)), r1: Math.max(...picked.map((s) => s.r1)) };
  const area = picked.reduce((n, s) => n + (s.c1 - s.c0 + 1) * (s.r1 - s.r0 + 1), 0);
  if (area !== (box.c1 - box.c0 + 1) * (box.r1 - box.r0 + 1)) return { why: "Pick sections that make a rectangle together" };
  const keep = [...picked].sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0)[0];
  return { keep: keep.id, box };
}

/**
 * Merge picked sections into one: the top-left one grows over the rectangle they made and takes every card of
 * the others into its flow. Nothing is removed but the emptied sections; an app one of them hosted becomes a card
 * (the keeper keeps hosting its own only when nothing else came in).
 */
export function mergeSections(ids: string[]): string | null {
  const plan = mergePlan(ids);
  if ("why" in plan) return null;
  const gone = new Set(ids.filter((id) => id !== plan.keep && state.sections[id]));
  const keeper = state.sections[plan.keep];
  const sections: Record<string, Section> = { ...state.sections };
  let moved = 0;
  const carry = <T extends AnyObject>(rec: Record<string, T>): Record<string, T> => {
    let out = rec;
    for (const o of Object.values(rec)) {
      if (!gone.has(o.sectionId)) continue;
      if (out === rec) out = { ...rec };
      const { side: _side, ...rest } = o;
      out[o.id] = { ...rest, sectionId: plan.keep, float: false, pinned: false } as T;
      moved++;
    }
    return out;
  };
  const tables = carry(state.tables);
  const maps = carry(state.maps);
  const notes = carry(state.notes);
  const media = carry(state.media);
  const panels = carry(state.panels);
  for (const id of gone) delete sections[id];
  sections[plan.keep] = { ...keeper, ...plan.box, host: moved ? undefined : keeper.host };
  set({ sections, tables, maps, notes, media, panels, pickedSections: [], activeSectionId: plan.keep, focusLevel: "section", activeObjectId: null });
  return plan.keep;
}

/** split each picked section the same way (the grid stays framed as it is) */
export function splitSections(ids: string[], dir: "h" | "v") {
  const was = state.snapRequest;
  for (const id of ids) if (state.sections[id]) splitSection(id, dir);
  set({ pickedSections: [], snapRequest: was });
}

/**
 * A section's cards laid as an organized grid (the flow: each makes room for the others) or free-floating (each
 * stands where it is put, and they may overlap). Going free, every card keeps the place it has now; going back,
 * they all rejoin the flow.
 */
/**
 * Lay an organized section out another way (2026-12-12, Josh: "a WYSWIG version of [flexbox] to lay things out and
 * have them auto-layout in the section"): the direction its cards run, the gap between them, how each line is spread
 * and its cards set, and the equal columns the room is cut into. Only the section is written; every card follows it,
 * and a card floating on the section stays where it was put.
 */
export function setSectionLayout(id: string, patch: Partial<SectionLayout>) {
  const s = state.sections[id];
  if (!s || modeOf(s) === "free") return;
  const next = sectionLayoutFrom({ ...s.layout, ...patch });
  if (sameLayout(s.layout, next)) return;
  const { layout: _was, ...rest } = s;
  set({ sections: { ...state.sections, [id]: next ? { ...rest, layout: next } : rest } });
}

/**
 * A section's mode (2026-12-14, Josh: "let's make that a three mode option"): Grid, Flow or Free. Every card keeps
 * what it can of where it is. Into Free, each stands where it stood. Into Grid, each takes the cell it stands over
 * (the later ones step down off any it lands on). Into Flow, they wrap in the order they read now, top to bottom
 * and left to right. A card pinned to a side is pinned only in Flow: leaving Flow, it is a card among the others.
 */
export function setSectionMode(id: string, mode: SectionMode) {
  const s = state.sections[id];
  if (!s || s.host || modeOf(s) === mode) return;
  const g = sectionFlow(id).grid;
  const up = flowScrollOf(id);
  // the order they read in now: by row, then along it (cards within a third of a note's height are on one row)
  const reading = objectsInSection(id)
    .filter((o) => o.id !== s.host && !o.pinned)
    .map((o) => ({ id: o.id, ...effectivePos(o) }))
    .sort((a, b) => (Math.abs(a.y - b.y) > NOTE_H / 3 ? a.y - b.y : a.x - b.x));
  const place = new Map(reading.map((r, i) => [r.id, i]));
  const from = modeOf(s);
  const cellsNow = sectionFlow(id).cells;
  // has the section been in this mode before? Then each card goes back where it was in it, and one that is new
  // since takes a place of its own; the first time, they start from where they stand (2026-12-14, Josh: "Free
  // should remember the positions in free, flow … in flow, and grid … respectively")
  const been = objectsInSection(id).some((o) => { const k = modePlacesFrom(o.modePlace); return k?.sec === id && !!k[mode]; });
  let last = objectsInSection(id).reduce((m, o) => Math.max(m, flowKey(o)), 0);
  const fix = <T extends AnyObject>(rec: Record<string, T>): Record<string, T> => {
    let out = rec;
    for (const o of Object.values(rec)) {
      if (o.sectionId !== id || o.id === s.host || o.pinned) continue;
      if (out === rec) out = { ...rec };
      const p = effectivePos(o);
      const y = inFlow(o, s) ? Math.max(0, p.y - up) : p.y;
      const c = cellsNow.get(o.id);
      const sw = modeSwitch(o, id, from, mode, { x: p.x, y, ...(c ? { cell: { c: c.c, r: c.r } } : {}) });
      if (sw.had) {
        out[o.id] = sw.card;
        continue;
      }
      const { side: _side, free: _free, ...rest } = sw.card;
      if (!been) {
        // the first time in this mode: from where it stands now
        if (mode === "free") out[o.id] = { ...rest, float: true, x: p.x, y } as T;
        else if (mode === "grid") out[o.id] = { ...rest, float: false, cell: cellAtPx(p.x, y, g) } as T;
        else out[o.id] = { ...rest, float: false, flowAt: place.get(o.id) ?? 0 } as T;
      } else if (mode === "grid") {
        // new since: the first free cells, the end of the flow, the first open place
        const { cell: _cell, ...bare } = rest;
        out[o.id] = { ...bare, float: false } as T;
      } else if (mode === "flow") out[o.id] = { ...rest, float: false, flowAt: ++last } as T;
      else out[o.id] = { ...rest, float: false } as T;
    }
    return out;
  };
  const { mode: _was, ...rest } = s;
  setFlowScroll(id, 0);
  set({
    tables: fix(state.tables),
    maps: fix(state.maps),
    notes: fix(state.notes),
    media: fix(state.media),
    panels: fix(state.panels),
    sections: { ...state.sections, [id]: mode === "grid" ? rest : { ...rest, mode } },
  });
}

/**
 * Unlock a card (2026-12-09, Josh: "unlock an object to be free floating so that it can overlap other objects and
 * not push them out"): it floats where it stands and the flow closes under it. Locked again, it still floats, and
 * the others make room for it.
 */
export function setObjectFree(id: string, free: boolean) {
  const found = findObject(id);
  if (!found || !!found.obj.free === free || found.obj.pinned || isHosted(found.obj) || modeOf(sectionById(found.obj.sectionId)) !== "grid") return;
  const p = effectivePos(found.obj);
  const { side: _side, free: _free, ...rest } = found.obj;
  set({ [found.key]: { ...(state[found.key] as Record<string, AnyObject>), [id]: { ...rest, float: true, x: p.x, y: p.y, ...(free ? { free: true } : {}) } } } as Partial<AppState>);
}

export function renameSection(id: string, name: string) {
  const s = state.sections[id];
  if (!s || !name.trim()) return;
  set({ sections: { ...state.sections, [id]: { ...s, name: name.trim() } } });
}

/** ask a section to show its remove-confirmation popover */
export function requestRemoveSection(id: string | null) {
  if (state.pendingRemoval !== id) set({ pendingRemoval: id });
}

/**
 * Open a section as its own grid (or close it, with null): it grows to show
 * everything at full size, the rest of the board steps back, and the camera
 * frames it. Local to this window: nobody else's view changes.
 */
export function expandSection(id: string | null) {
  // since 2026-11-11 a section opens full-screen as a grid of its own (openLevel); null goes back up a level
  if (id === null) return levelUp();
  if (state.sections[id]?.virtual) return; // already open
  openLevel(id);
}

// ---------- track resizing (spreadsheet column/row semantics) ----------

/** the least and the most a drag gives a track of the grid in view: a section's own bounds, with the room round it */
export function trackBounds(axis: "col" | "row"): [min: number, max: number] {
  const [min, max] = axis === "col" ? [MIN_COL_W, 2600] : [MIN_ROW_H, 2400];
  return [trackPx(state.grid, min), trackPx(state.grid, max)];
}

/** the room between the sections of the grid in view (protocol tracks.ts): each section keeps its size and its cards */
export function setGridRoom(room: GridRoom) {
  if (roomOf(state.grid) !== room) set({ grid: withRoom(state.grid, room) });
}

/** several tracks of one axis at once, as one change (picked section lines moved together: lib/gridLines.ts) */
export function resizeTracks(axis: "col" | "row", sizes: Map<number, number>) {
  const list = [...(axis === "col" ? state.grid.cols : state.grid.rows)];
  const [min, max] = trackBounds(axis);
  let changed = false;
  for (const [i, v] of sizes) {
    if (i < 0 || i >= list.length) continue;
    const next = Math.max(min, Math.min(max, Math.round(v)));
    if (next !== list[i]) (list[i] = next), (changed = true);
  }
  if (changed) set({ grid: { ...state.grid, [axis === "col" ? "cols" : "rows"]: list } });
}

// ---------- float / dock ----------

type ObjKey = "tables" | "maps" | "notes" | "media" | "panels";

function findObject(id: string): { key: ObjKey; obj: AnyObject } | null {
  for (const key of ["tables", "maps", "notes", "media", "panels"] as ObjKey[]) {
    const obj = (state[key] as Record<string, AnyObject>)[id];
    if (obj) return { key, obj };
  }
  return null;
}

/** the map a card's meta lives in */
function slotOf(obj: AnyObject): "tables" | "maps" | "notes" | "media" | "panels" {
  return isPanel(obj) ? "panels" : "cols" in obj ? "tables" : "sourceTableId" in obj ? "maps" : "text" in obj ? "notes" : "media";
}
function patchObject(id: string, patch: Partial<ObjectBase>, more: Partial<AppState> = {}) {
  const obj = getObject(id);
  if (!obj) return;
  const slot = slotOf(obj);
  set({ [slot]: { ...state[slot], [id]: { ...obj, ...patch } }, ...more } as Partial<AppState>);
}

/** what can be pinned to a section today: tables (a hosted app is the same idea for apps: setSectionHost) */
export function canPin(obj: AnyObject): boolean {
  return "cols" in obj;
}

/**
 * Pin a card to its section, or let it go. Pinned, it leaves the flow and spans the section on its own
 * paper; a table grows (never shrinks) to as many columns and rows as fill the section. One to a section:
 * pinning another lets the first go. Unpinned, it is a docked card again, at the size it has.
 */
export function setObjectPinned(id: string, pinned: boolean) {
  const obj = getObject(id);
  if (!obj || !canPin(obj) || !!obj.pinned === pinned) return;
  const sec = state.sections[obj.sectionId] ?? state.allSections[obj.sectionId];
  if (!sec) return;
  if (!pinned) return patchObject(id, { pinned: false, float: false });
  // the others in the section let go
  let tables = state.tables;
  for (const o of objectsInSection(sec.id)) if (o.pinned && o.id !== id && "cols" in o) tables = { ...tables, [o.id]: { ...o, pinned: false } };
  if ("cols" in obj) {
    const card = sectionBaseRect(sec.virtual ? state.grid : (state.grids[sec.parent ?? ROOT] ?? DEFAULT_GRID), sec);
    const bodyW = card.w - 2;
    const bodyH = card.h - 2 - SECTION_HEADER;
    const cols = Math.max(obj.cols, Number.isFinite(bodyW) ? Math.floor((bodyW - ROWNUM_W) / CELL_W) : obj.cols, 1);
    const k = Number.isFinite(bodyW) ? bodyW / (ROWNUM_W + cols * CELL_W) : 1;
    const rows = Math.max(obj.rows, Number.isFinite(bodyH) ? Math.floor((bodyH / k - HEADER_H - COLHEAD_H) / CELL_H) : obj.rows, 1);
    if (cols !== obj.cols || rows !== obj.rows) workbook.resize(id, cols, rows);
    tables = { ...tables, [id]: { ...obj, cols, rows, pinned: true, folded: false, float: false } };
    set({ tables, ...unhostFor(sec.id) });
  }
}

/**
 * Cards pasted onto the grid (lib/cardClipboard.ts, state/cardClip.ts), as one change: each into its kind's
 * slice, a table into the workbook with its cells. A hosted app in the section gives way, as for any card added
 * there. The last one is selected, so ⌘C right after copies what was just pasted.
 */
export function putCards(cards: Array<{ card: AnyObject; cells?: Record<string, string> }>, sectionId: string) {
  if (!cards.length) return;
  const next: Partial<Record<ReturnType<typeof slotOf>, Record<string, AnyObject>>> = {};
  for (const { card } of cards) {
    const slot = slotOf(card);
    next[slot] = { ...((next[slot] ?? state[slot]) as Record<string, AnyObject>), [card.id]: card };
    if ("cols" in card) workbook.addTable(card.id, card.name, card.cols, card.rows);
  }
  const last = cards[cards.length - 1].card;
  set({ ...(next as Partial<AppState>), ...unhostFor(sectionId), activeSectionId: sectionId, activeObjectId: last.id, focusLevel: "object" });
  for (const { card, cells } of cards) {
    if (!("cols" in card) || !cells) continue;
    for (const [k, raw] of Object.entries(cells)) {
      const [c, r] = k.split(",").map(Number);
      if (Number.isInteger(c) && Number.isInteger(r) && raw) workbook.setCell(card.id, c, r, raw);
    }
  }
}

/** minimize a card to its title bar, or bring it back */
export function setObjectFolded(id: string, folded: boolean) {
  const obj = getObject(id);
  if (!obj || !!obj.folded === folded) return;
  patchObject(id, { folded });
}

/** how many rows a long table shows (null: all of them, always), and whether it is open now */
export function setTableShown(id: string, to: { showRows?: number | null; allRows?: boolean }) {
  const t = state.tables[id];
  if (!t) return;
  const { showRows: was, allRows: _open, ...rest } = t;
  const showRows = to.showRows === undefined ? was : (to.showRows ?? undefined);
  set({ tables: { ...state.tables, [id]: { ...rest, ...(showRows ? { showRows } : {}), ...(showRows && to.allRows ? { allRows: true } : {}) } } });
}

/** fold every table of a section to its bar, or open them all, as one change (one pinned to the section stays its ground) */
export function setTablesFolded(sectionId: string, folded: boolean) {
  const turn = Object.values(state.tables).filter((t) => t.sectionId === sectionId && !t.pinned && !!t.folded !== folded);
  if (turn.length) set({ tables: { ...state.tables, ...Object.fromEntries(turn.map((t) => [t.id, { ...t, folded }])) } });
}

/** take a card off the grid, whatever kind it is (a card that asks first does so on its own frame: ObjectFrame) */
export function removeObject(id: string) {
  const obj = getObject(id);
  if (!obj) return;
  if (isPanel(obj)) removePanel(id);
  else if ("cols" in obj) removeTable(id);
  else if ("sourceTableId" in obj) removeMap(id);
  else if ("text" in obj) removeNote(id);
  else removeMedia(id);
}

export function setObjectFloat(id: string, float: boolean) {
  const found = findObject(id);
  if (!found || (found.obj.float === float && !found.obj.side)) return;
  // a Flow section has no floating cards: picked up, a card pinned to a side goes back among the others
  if (modeOf(sectionById(found.obj.sectionId)) === "flow") float = false;
  // when releasing into float, freeze the current flow position so the
  // object doesn't jump
  const pos = float ? effectivePos(found.obj) : { x: found.obj.x, y: found.obj.y };
  // floating, or docked into the flow: either way it has left its side
  const { side: _was, ...rest } = found.obj;
  set({
    [found.key]: {
      ...(state[found.key] as Record<string, AnyObject>),
      [id]: { ...rest, float, x: pos.x, y: pos.y },
    },
  } as Partial<AppState>);
}

/**
 * Where a card lies, in two words (2026-12-10, Josh: "I don't understand frame it in terms of the context menu action,
 * I think it should be grid or free float so that the note can be placed above images and not create a reflow of the
 * organization"): `grid`, in its section's flow with the others, which make room for it; `float`, free over the other
 * cards where it was, and nothing moves for it. One write either way.
 */
export type CardPlace = "grid" | "float";
export function cardPlace(o: Pick<AnyObject, "float" | "free">): CardPlace {
  // unlocked it lies over the others; anything else in a Grid section stands in its cells (store.inGrid)
  return o.float && o.free ? "float" : "grid";
}
export function setObjectPlace(id: string, place: CardPlace) {
  const found = findObject(id);
  if (!found || found.obj.pinned || isHosted(found.obj) || cardPlace(found.obj) === place || modeOf(sectionById(found.obj.sectionId)) !== "grid") return;
  const { side: _side, free: _free, ...rest } = found.obj;
  const p = effectivePos(found.obj);
  const next = place === "float" ? { ...rest, float: true, free: true, x: p.x, y: p.y } : { ...rest, float: false, cell: cellAtPx(p.x, p.y, sectionFlow(found.obj.sectionId).grid) };
  set({ [found.key]: { ...(state[found.key] as Record<string, AnyObject>), [id]: next } } as Partial<AppState>);
}

/**
 * Pin a card to its section's left or right side (2026-12-04, Josh: "dock it to the right side and left side of the
 * section and it scales with the section"): out of the flow, the section's height, the flow beside it; it stays while
 * the flow scrolls. Only in a Flow section (2026-12-14, Josh: "this mode has the pin to right side or left side
 * function, remove that from grid mode and free mode"). Not a card pinned to the section nor a hosted app (each
 * already fills its section). `null` puts it back into the flow.
 */
export function setObjectSide(id: string, side: "left" | "right" | null) {
  const found = findObject(id);
  if (!found) return;
  const o = found.obj;
  if (!side) return setObjectFloat(id, false);
  if (o.pinned || isHosted(o) || o.side === side || modeOf(sectionById(o.sectionId)) !== "flow") return;
  const { free: _free, cell: _cell, ...rest } = o;
  set({ [found.key]: { ...(state[found.key] as Record<string, AnyObject>), [id]: { ...rest, side, float: false, folded: false } } } as Partial<AppState>);
}

/** the section under a world point (null on empty paper or off the grid) */
export function sectionAtWorld(x: number, y: number): Section | null {
  // an expanded section lies over its neighbours: it owns all of its paper
  const ex = state.expandedSection ? state.sections[state.expandedSection] : undefined;
  if (ex) {
    const r = sectionCardRect(state.grid, ex);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return ex;
  }
  const cell = cellAtWorld(x, y);
  return cell ? sectionCovering(cell.c, cell.r) : null;
}

/**
 * Put a card down where it was dropped: floating in its section, its top-left
 * centred-ish under the pointer (search pane drags). Keeps it inside the body.
 */
export function placeAtWorld(id: string, wx: number, wy: number) {
  const found = findObject(id);
  if (!found) return;
  const sec = state.sections[found.obj.sectionId];
  if (!sec || sec.host === id) return; // an app that became its section's app fills it
  const card = sectionCardRect(state.grid, sec);
  const s = sectionFit(sec.id);
  const { w } = objectPixelSize(found.obj);
  const x = Math.max(0, (wx - card.x - 1) / s - CONTENT_PAD - Math.min(w / 2, 120));
  const y = Math.max(0, (wy - card.y - 1 - SECTION_HEADER) / s - CONTENT_PAD - 16);
  set({
    [found.key]: { ...(state[found.key] as Record<string, AnyObject>), [id]: { ...found.obj, float: true, x, y } },
  } as Partial<AppState>);
}

/**
 * Carry a card into another section (dragged out of its own and let go over
 * this one). With `at` (the world point its top-left was let go at) it floats
 * there; without, it joins the section's flow. A hosted app gives way to the
 * card (unhostFor), and a section the card hosted lets it go.
 */
/** a world point in a section's content px (where a card dropped there at that point stands), clamped to its top left */
export function sectionContentAt(sectionId: string, wx: number, wy: number): { x: number; y: number } | null {
  const sec = sectionById(sectionId);
  if (!sec) return null;
  const card = sectionCardRect(state.grid, sec);
  const s = sectionFit(sec.id);
  return { x: Math.max(0, Math.round((wx - card.x - 1) / s - CONTENT_PAD)), y: Math.max(0, Math.round((wy - card.y - 1 - SECTION_HEADER) / s - CONTENT_PAD)) };
}

export function moveObjectToSection(id: string, sectionId: string, at?: { wx: number; wy: number } | null) {
  // onto a section that is a grid of sections: into its first one, joining the flow
  if (isGridSection(sectionId)) {
    sectionId = leafSection(sectionId);
    at = null;
  }
  const found = findObject(id);
  const sec = sectionById(sectionId);
  if (!found || !sec) return;
  const from = sectionById(found.obj.sectionId);
  // a section that hosted it lets it go; one hosting an app gives way to it (in view, or deeper)
  let sections = state.sections;
  let all = state.allSections;
  const unhost = (s: Section) => {
    if (state.sections[s.id]) sections = { ...sections, [s.id]: { ...s, host: undefined } };
    else all = { ...all, [s.id]: { ...s, host: undefined } };
  };
  if (from?.host === id) unhost(from);
  if (sec.host && sec.host !== id) unhost(sec);
  // with no place given it joins the others: the first free cells, the end of the flow, the first open place
  const last = modeOf(sec) === "flow" ? objectsInSection(sectionId).reduce((m, o) => Math.max(m, flowKey(o)), 0) + 1 : undefined;
  let pos: { x: number; y: number; float: boolean; side?: undefined; free?: true; cell?: undefined; z?: number; flowAt?: number } = { x: 0, y: 0, float: false, side: undefined, cell: undefined, flowAt: last };
  if (at) {
    const { x, y } = sectionContentAt(sectionId, at.wx, at.wy)!;
    // the section takes it by its mode, where it was let go: a Grid one into its cells (2026-12-13, Josh: "we weren't
    // being strict about the grid mode of the section"), a Flow one into its order, a Free one there, in front
    const to = found.obj.sectionId !== sectionId ? landingAt(id, sectionId, x, y) : null;
    if (to) {
      setFlowCarry(id, { ...to, sectionId });
      return dropCarried(id);
    }
    const zs = objectsInSection(sectionId).map((o) => o.z ?? 0);
    pos = { x, y, float: true, free: true, z: zs.length ? Math.max(...zs) + 1 : 0 };
  }
  const inView = !!state.sections[sectionId];
  set({
    ...(sections !== state.sections ? { sections } : {}),
    ...(all !== state.allSections ? { allSections: all } : {}),
    [found.key]: { ...(state[found.key] as Record<string, AnyObject>), [id]: { ...found.obj, sectionId, ...pos } },
    ...(inView ? { activeSectionId: sectionId, activeObjectId: id } : {}),
  } as Partial<AppState>);
  bringPile(id, found.obj.sectionId, sectionId);
  // a card carried into another section is news to whoever reads that as a move (the Plan grid: plan/planLive.ts)
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("foundation:carried", { detail: { id, from: found.obj.sectionId, to: sectionId } }));
}

/**
 * Several cards put together in one section at once (a spoken "put the notes in Research", quick/run.ts): side by side,
 * in a column or packed, as one block clear of the cards already there, which stay where they are. One change, so it is
 * one step to take back. A card pinned over its section, or one that is its section's app, stays. Returns those moved.
 */
export function gatherCards(ids: string[], sectionId: string, how: QuickHow): string[] {
  const to = isGridSection(sectionId) ? leafSection(sectionId) : sectionId;
  const sec = state.sections[to];
  if (!sec || sec.host) return [];
  const cards = [...new Set(ids)].map((id) => getObject(id)).filter((o): o is AnyObject => !!o && !o.pinned && !!state.sections[o.sectionId] && !isHosted(o));
  if (!cards.length) return [];
  const moving = new Set(cards.map((o) => o.id));
  const f = sectionFlow(to);
  const mode = modeOf(sec);
  const rest = objectsInSection(to).filter((o) => !moving.has(o.id) && !o.pinned);
  const patch: Partial<Record<string, Record<string, AnyObject>>> = {};
  const write = (o: AnyObject, next: Partial<AnyObject>) => {
    const k = findObject(o.id)!;
    const bag = (patch[k.key] ??= { ...(state[k.key] as Record<string, AnyObject>) });
    const { side: _side, free: _free, cell: _cell, flowAt: _flowAt, ...kept } = k.obj;
    bag[o.id] = { ...kept, sectionId: to, ...next } as AnyObject;
  };
  if (mode === "flow") {
    const last = rest.reduce((m, o) => Math.max(m, flowKey(o)), 0);
    cards.forEach((o, i) => write(o, { float: false, flowAt: last + 1 + i }));
  } else {
    const reach = (px: number) => reachOf(px, f.grid);
    const items = cards.map((o) => {
      if (mode === "grid") return { id: o.id, ...gridBox(o, f.grid) };
      const s = objectPixelSize(o);
      return { id: o.id, w: Math.min(f.grid.cols, reach(s.w)), h: reach(s.h) };
    });
    const fixed = rest.map((o) => (mode === "grid" && f.cells.get(o.id)) || cellsUnder({ ...effectivePos(o), ...objectPixelSize(o) }, f.grid));
    const top = rest.reduce((m, o) => Math.max(m, o.z ?? 0), 0);
    [...block(items, f.grid.cols, how, fixed)].forEach(([id, c], i) => {
      const at = rectOf(c, f.grid);
      write(getObject(id)!, mode === "grid" ? { float: false, cell: { c: c.c, r: c.r } } : { float: true, free: true, x: at.x, y: at.y, z: top + 1 + i });
    });
  }
  set({ flowCarry: null, ...patch } as Partial<AppState>);
  for (const o of cards) bringPile(o.id, o.sectionId, to);
  // as a hand's carry says it (moveObjectToSection)
  if (typeof window !== "undefined") for (const o of cards) if (o.sectionId !== to) window.dispatchEvent(new CustomEvent("foundation:carried", { detail: { id: o.id, from: o.sectionId, to } }));
  return cards.map((o) => o.id);
}

/** a fresh, empty section in an uncovered cell, without moving the camera (a card is about to land in it) */
export function newSectionAt(c: number, r: number): string | null {
  if (sectionCovering(c, r) || c < 0 || r < 0 || c >= state.grid.cols.length || r >= state.grid.rows.length) return null;
  const fresh: Section = { id: uid("sec"), name: nextSectionName(), c0: c, c1: c, r0: r, r1: r };
  set({ sections: { ...state.sections, [fresh.id]: fresh } });
  return fresh.id;
}

/**
 * A fresh section along a whole side of the board: a new track opens there,
 * a normal track's size, and the section spans the board beside it (as a
 * section dropped past the edge does, moveSectionToEdge).
 */
export function newSectionAtEdge(edge: BoardEdge): string {
  const grid: GridTracks = { ...state.grid, cols: [...state.grid.cols], rows: [...state.grid.rows] };
  const sections: Record<string, Section> = { ...state.sections };
  const id = uid("sec");
  const name = nextSectionName();
  if (edge === "left" || edge === "right") {
    if (edge === "left") {
      grid.cols.unshift(trackPx(grid, DEFAULT_COL_W));
      for (const o of Object.values(sections)) sections[o.id] = { ...o, c0: o.c0 + 1, c1: o.c1 + 1 };
    } else grid.cols.push(trackPx(grid, DEFAULT_COL_W));
    const c = edge === "left" ? 0 : grid.cols.length - 1;
    sections[id] = { id, name, c0: c, c1: c, r0: 0, r1: grid.rows.length - 1 };
  } else {
    if (edge === "top") {
      grid.rows.unshift(trackPx(grid, DEFAULT_ROW_H));
      for (const o of Object.values(sections)) sections[o.id] = { ...o, r0: o.r0 + 1, r1: o.r1 + 1 };
    } else grid.rows.push(trackPx(grid, DEFAULT_ROW_H));
    const r = edge === "top" ? 0 : grid.rows.length - 1;
    sections[id] = { id, name, r0: r, r1: r, c0: 0, c1: grid.cols.length - 1 };
  }
  set({ grid, sections });
  return id;
}

// ---------- note actions ----------

/**
 * A hosted app fills its section, so a card added there would be hidden under
 * it: the app becomes a card in the flow beside it instead ("Show as a card"),
 * as an agent's add does (cardSection in the server's tools.ts).
 */
function unhostFor(sectionId: string): Partial<AppState> {
  const sec = state.sections[sectionId];
  if (!sec?.host) return {};
  return { sections: { ...state.sections, [sectionId]: { ...sec, host: undefined } } };
}

/** the note this window just made empty: its maker's caret goes in it (nobody else's does) */
let freshNote: string | null = null;
export function takeFreshNote(id: string): boolean {
  if (freshNote !== id) return false;
  freshNote = null;
  return true;
}

/**
 * A note: written as formatted text (bold, headings, lists: a toolbar, as in
 * a word processor), kept as markdown, which its card can show instead. With
 * no `text` it starts empty with its maker's caret in it; `at` puts it where
 * it was asked for.
 */
export function addNote(sectionId: string, text?: string, opts: { focus?: boolean; float?: boolean; x?: number; y?: number } = {}): NoteMeta {
  sectionId = leafSection(sectionId); // a section that is a grid of sections: its first one
  const meta: NoteMeta = {
    id: uid("note"),
    sectionId,
    name: nextName("Note", Object.values(state.notes)),
    x: opts.x ?? 0,
    y: opts.y ?? 0,
    w: NOTE_W,
    h: NOTE_H,
    text: text ?? "",
    float: opts.float ?? false,
    bornAt: Date.now(),
  };
  if (text === undefined) freshNote = meta.id;
  set({
    notes: { ...state.notes, [meta.id]: meta },
    ...unhostFor(sectionId),
    activeSectionId: sectionId,
    ...(opts.focus === false ? {} : { snapRequest: { kind: "object" as const, id: meta.id, nonce: Math.random() } }),
  });
  return meta;
}
/**
 * A Text (components/TextView.tsx) opens with its maker's caret in it.
 * Its box is sized by its words; `w` and `h` are kept for the section's flow and follow what it measures.
 */
export function addText(sectionId: string, opts: { text?: string; focus?: boolean; float?: boolean; x?: number; y?: number; px?: number; fx?: TextFx } = {}): NoteMeta {
  sectionId = leafSection(sectionId);
  const px = opts.px ?? TEXT_PX;
  const meta: NoteMeta = {
    id: uid("text"),
    sectionId,
    name: nextName("Text", Object.values(state.notes)),
    x: opts.x ?? 0,
    y: opts.y ?? 0,
    w: Math.round(px * 6),
    h: Math.round(px * 1.4),
    text: opts.text ?? "",
    float: opts.float ?? false,
    bornAt: Date.now(),
    line: true,
    ...(px !== TEXT_PX ? { px } : {}),
    ...(opts.fx ? { fx: opts.fx } : {}),
  };
  if (opts.text === undefined) freshNote = meta.id;
  set({
    notes: { ...state.notes, [meta.id]: meta },
    ...unhostFor(sectionId),
    activeSectionId: sectionId,
    ...(opts.focus === false ? {} : { snapRequest: { kind: "object" as const, id: meta.id, nonce: Math.random() } }),
  });
  return meta;
}

/** a Text's size, its box (measured from its words) and its look; each writes only what changed */
export function setTextLook(id: string, look: { px?: number; w?: number; h?: number; paper?: boolean; fx?: TextFx | null; font?: TextFont | null; ink?: MarkTone | null; list?: TextList | null; voice?: TextVoice | null }) {
  const n = state.notes[id];
  if (!n?.line) return;
  const next: NoteMeta = { ...n };
  if (look.px !== undefined) {
    const px = Math.round(Math.max(TEXT_PX_MIN, Math.min(TEXT_PX_MAX, look.px)));
    if (px === TEXT_PX) delete next.px;
    else next.px = px;
  }
  if (look.w !== undefined) next.w = Math.round(Math.max(24, Math.min(8000, look.w)));
  if (look.h !== undefined) next.h = Math.round(Math.max(16, Math.min(8000, look.h)));
  if (look.paper !== undefined) {
    if (look.paper) next.paper = true;
    else delete next.paper;
  }
  if (look.fx !== undefined) {
    if (look.fx) next.fx = look.fx;
    else delete next.fx;
  }
  for (const k of ["font", "ink", "list", "voice"] as const) {
    const v = look[k];
    if (v === undefined) continue;
    if (v) Object.assign(next, { [k]: v });
    else delete next[k];
  }
  if (next.px === n.px && next.w === n.w && next.h === n.h && next.paper === n.paper && next.fx === n.fx && next.font === n.font && next.ink === n.ink && next.list === n.list && next.voice === n.voice) return;
  set({ notes: { ...state.notes, [id]: next } });
}

/** a new note's size */
export const NOTE_W = 480;
export const NOTE_H = 320;

/** how large a note's text is set; "m" is the usual size and isn't written on the card */
export function setNoteSize(id: string, size: NoteSize) {
  const n = state.notes[id];
  if (!n || (n.size ?? "m") === size) return;
  const { size: _was, ...rest } = n;
  set({ notes: { ...state.notes, [id]: size === "m" ? rest : { ...rest, size } } });
}

/** take the paper from behind a note, or give it back */
export function setNoteBare(id: string, bare: boolean) {
  const n = state.notes[id];
  if (!n || !!n.bare === bare) return;
  const { bare: _was, ...rest } = n;
  set({ notes: { ...state.notes, [id]: bare ? { ...rest, bare: true } : rest } });
}

/** a margin note taken off its card (null): an ordinary note in its section's flow again (protocol NoteDoc.about) */
export function setNoteAbout(id: string, about: string | null) {
  const n = state.notes[id];
  if (!n || (n.about ?? null) === about) return;
  // where it stood was about that card
  const { about: _was, beside: _side, at: _at, ...rest } = n;
  set({ notes: { ...state.notes, [id]: about ? { ...rest, about } : rest } });
}

/** a margin note stood open beside its card on this side, or put back in the card's pill (null) */
export function setNoteBeside(id: string, side: NoteSide | null) {
  const n = state.notes[id];
  if (!n?.about || (n.beside ?? null) === side) return;
  // the cards stay where they stand: one placed clear of this note would be placed again without it
  const card = getObject(n.about);
  const sec = card && sectionById(card.sectionId);
  if (sec && !sec.host && modeOf(sec) === "grid") writeCells(sec.id, sectionFlow(sec.id).cells);
  const { beside: _was, ...rest } = n;
  set({ notes: { ...state.notes, [id]: side ? { ...rest, beside: side } : rest } });
}

const NO_STANDS: Stand[] = [];
const standsNow = new Map<string, { sig: string; stands: Stand[] }>();
/** where this card's notes stand open beside it, now: the same list until one of them moves (`cw`, `ch`: the card as it is drawn) */
export function standsBeside(cardId: string): Stand[] {
  if (!standersOf(state.notes).has(cardId)) return NO_STANDS;
  const o = getObject(cardId);
  const found = o && sectionFlow(o.sectionId).notes.get(cardId);
  if (!found) return NO_STANDS;
  const { w: cw, h: ch } = objectPixelSize(gridSized(o));
  const stands = found.map((s) => ({ ...s, cw, ch }));
  const sig = JSON.stringify(stands);
  const was = standsNow.get(cardId);
  if (was?.sig === sig) return was.stands;
  standsNow.set(cardId, { sig, stands });
  return stands;
}

/** the sides of its card this note could stand on now, and where on each (what a hand moving it is offered) */
export function sidesWithRoom(id: string): Map<StandSide, Stand> {
  const out = new Map<StandSide, Stand>();
  const me = [...standersOf(state.notes).values()].flat().find((n) => n.id === id);
  const o = me && getObject(me.card);
  const sec = o && sectionById(o.sectionId);
  if (!me || !o || !sec || sec.host || o.folded) return out;
  const f = sectionFlow(sec.id);
  const sides: StandSide[] = ["right", "left", "above", "below"];
  if (modeOf(sec) === "flow") {
    for (const side of sides) {
      const [s] = flowBlock(flowBox(o, f.room.w), [{ ...me, side }], f.room.w).stands;
      if (s?.side === side) out.set(side, s);
    }
    return out;
  }
  const seats = new Seats({ x: f.room.x0, y: 0, w: Math.max(f.room.w, f.extent.w - CONTENT_PAD * 2), h: Math.max(f.extent.h - CONTENT_PAD * 2, sectionShownH(sec, f.fit)) });
  for (const c of objectsInSection(sec.id)) {
    const p = f.pos.get(c.id);
    if (p) seats.card(c.id, { ...p, ...drawnThere(c, f.size.get(c.id)) });
  }
  let i = 0;
  for (const [card, list] of f.notes) for (const s of list) if (s.id !== id) seats.block(`note:${i++}`, { x: f.pos.get(card)!.x + s.x, y: f.pos.get(card)!.y + s.y, w: s.w, h: s.h });
  for (const side of sides) {
    const s = seats.could(me, side);
    if (s) out.set(side, s);
  }
  return out;
}
const sectionShownH = (sec: Section, fit: number) => {
  const card = sectionBaseRect(sec.virtual ? state.grid : (state.grids[sec.parent ?? ROOT] ?? DEFAULT_GRID), sec);
  const h = (card.h - 2 - SECTION_HEADER) / Math.max(0.05, fit) - CONTENT_PAD * 2;
  return Number.isFinite(h) ? h : 0;
};

/**
 * A person's margin note on a card (protocol NoteDoc.about), in that card's section; who left it is the server's to say
 * (protocol placed.ts). `at`: the place on the card it points at, where it stands open beside the card.
 */
export function addNoteAbout(cardId: string, text: string, at?: NotePoint): NoteMeta | null {
  const card = getObject(cardId);
  if (!card || !text) return null;
  const meta: NoteMeta = { id: uid("note"), sectionId: card.sectionId, name: nextName("Note", Object.values(state.notes)), x: 0, y: 0, w: NOTE_W, h: NOTE_H, text, float: false, bornAt: Date.now(), about: cardId, ...(at ? { beside: "auto" as const, at } : {}) };
  set({ notes: { ...state.notes, [meta.id]: meta } });
  return meta;
}

/** a note's name, changed on its card's bar (a double-click on it); the side menu's lists read it from the board */
export function renameNote(id: string, name: string) {
  const n = state.notes[id];
  const next = name.trim().slice(0, 120);
  if (!n || !next || n.name === next) return;
  set({ notes: { ...state.notes, [id]: { ...n, name: next } } });
}

export function updateNoteText(id: string, text: string) {
  const n = state.notes[id];
  if (!n) return;
  set({ notes: { ...state.notes, [id]: { ...n, text } } });
}

export function removeNote(id: string) {
  const pile = pileUnderNote(id, state.notes);
  // the top of a pile goes and the next one takes its place
  if (pile.length) liftOffPile(id);
  const { [id]: gone, ...rest } = state.notes;
  if (!gone) return;
  set({ notes: rest, ...focusCleanup(id) });
}

// ---------- a pile of notes (lib/notePile.ts) ----------

/** where a card stands, and how large: what the top of a pile hands to the note that takes its place */
const STANDS = ["x", "y", "w", "h", "float", "free", "side", "cell", "flowAt", "modePlace", "z"] as const;
function standingAs(n: NoteMeta, at: NoteMeta): NoteMeta {
  const next = { ...n } as Record<string, unknown>;
  for (const k of STANDS) {
    if (at[k] === undefined) delete next[k];
    else next[k] = at[k];
  }
  return next as unknown as NoteMeta;
}

/** write a pile in this order, its top first, standing where `at` stands */
function pileIn(order: string[], at: NoteMeta): Record<string, NoteMeta> {
  const [top, ...rest] = order;
  const { under: _u, underAt: _a, folded: _f, ...own } = state.notes[top!]!;
  const notes = { ...state.notes, [top!]: standingAs(own, at) };
  rest.forEach((id, i) => (notes[id] = { ...notes[id]!, under: top!, underAt: i, sectionId: at.sectionId }));
  return notes;
}

/** the pile's order, its top first (a lone note is a pile of one) */
export const pileOrder = (topId: string): string[] => [topId, ...pileUnderNote(topId, state.notes).map((n) => n.id)];

/** note `sourceId`, with what lies under it, put on note `targetId` and its pile: it is the top one now */
export function stackNote(targetId: string, sourceId: string): boolean {
  if (!canPile(sourceId, targetId, state.notes)) return false;
  const target = state.notes[targetId]!;
  set({
    notes: pileIn([...pileOrder(sourceId), ...pileOrder(targetId)], target),
    activeObjectId: sourceId,
    activeSectionId: target.sectionId,
    focusLevel: "object",
  });
  return true;
}

/** turn a pile: the next note comes up (+1), or the bottom one (-1) */
export function turnPile(topId: string, step: number): string | null {
  const order = pileOrder(topId);
  if (order.length < 2) return null;
  const next = turned(order, step);
  set({ notes: pileIn(next, state.notes[topId]!), ...(state.activeObjectId === topId ? { activeObjectId: next[0]! } : {}) });
  return next[0]!;
}

/** the top note comes off its pile, a card of its own again; the next one takes the pile's place */
export function liftOffPile(topId: string): string | null {
  const [, ...rest] = pileOrder(topId);
  if (!rest.length) return null;
  set({ notes: pileIn(rest, state.notes[topId]!) });
  return rest[0]!;
}

/** every note of a pile a card again: each finds a place of its own, stepped off the top one where cards lie freely */
export function spreadPile(topId: string) {
  const top = state.notes[topId];
  const [, ...rest] = pileOrder(topId);
  if (!top || !rest.length) return;
  const notes = { ...state.notes };
  rest.forEach((id, i) => {
    const { under: _u, underAt: _a, cell: _c, modePlace: _m, flowAt: _o, ...own } = notes[id]!;
    notes[id] = { ...own, float: top.float, x: top.x + (top.w + 24) * (i + 1), y: top.y };
  });
  set({ notes });
}

/** the pile under a note goes with it into another section */
function bringPile(topId: string, from: string, to: string) {
  if (from === to) return;
  const with_ = Object.values(state.notes).filter((n) => n.under === topId && n.sectionId === from);
  if (with_.length) set({ notes: { ...state.notes, ...Object.fromEntries(with_.map((n) => [n.id, { ...n, sectionId: to }])) } });
}

export function moveNote(id: string, x: number, y: number) {
  const n = state.notes[id];
  if (!n) return;
  set({ notes: { ...state.notes, [id]: { ...n, x: Math.max(0, x), y: Math.max(0, y) } } });
}

export function resizeNote(id: string, w: number, h: number) {
  const n = state.notes[id];
  if (!n) return;
  set({
    notes: {
      ...state.notes,
      [id]: { ...n, w: Math.max(220, Math.min(1200, w)), h: Math.max(120, Math.min(1400, h)) },
    },
  });
}

// ---------- media actions (images & videos from disk) ----------

export function addMedia(
  sectionId: string,
  src: string,
  media: "image" | "video" | "audio",
  name: string,
  w: number,
  h: number,
  opts: { focus?: boolean } = {},
): MediaMeta {
  sectionId = leafSection(sectionId); // a section that is a grid of sections: its first one
  // fit oversized media to a sane card size, keep aspect
  const maxW = 560;
  const maxH = 460;
  const scale = Math.min(1, maxW / w, maxH / h);
  const meta: MediaMeta = {
    id: uid("media"),
    sectionId,
    name,
    x: 0,
    y: 0,
    w: Math.max(180, Math.round(w * scale)),
    h: Math.max(120, Math.round(h * scale)),
    src,
    media,
    autoplay: true,
    muted: true,
    float: false,
    bornAt: Date.now(),
  };
  set({
    media: { ...state.media, [meta.id]: meta },
    ...unhostFor(sectionId),
    activeSectionId: sectionId,
    ...(opts.focus === false ? {} : { snapRequest: { kind: "object" as const, id: meta.id, nonce: Math.random() } }),
  });
  return meta;
}

/**
 * A voice or video note, once its clip has landed (notes/NoteRecorder.tsx): one change that already carries
 * `note` and the shared `/files/<id>` src (never a blob: URL), so everyone, and the timeline, sees it whole.
 * It never plays by itself, and plays with its sound.
 */
export function addMediaNote(
  sectionId: string,
  card: { media: "audio" | "video"; name: string; w: number; h: number; note: NonNullable<MediaMeta["note"]> },
  opts: { focus?: boolean } = {},
): MediaMeta {
  sectionId = leafSection(sectionId);
  const meta: MediaMeta = {
    id: uid("media"),
    sectionId,
    name: card.name,
    x: 0,
    y: 0,
    w: card.w,
    h: card.h,
    src: `/files/${card.note.fileId}`,
    media: card.media,
    autoplay: false,
    muted: false,
    note: card.note,
    float: false,
    bornAt: Date.now(),
  };
  set({
    media: { ...state.media, [meta.id]: meta },
    ...unhostFor(sectionId),
    activeSectionId: sectionId,
    ...(opts.focus === false ? {} : { snapRequest: { kind: "object" as const, id: meta.id, nonce: Math.random() } }),
  });
  return meta;
}

/**
 * A YouTube video as a card (protocol MediaDoc.embed). It rests as its still: it doesn't play by itself unless a
 * person turns on "Play on focus", and it starts with its sound (it only ever starts on a person's press or focus).
 */
export function addYouTube(
  sectionId: string,
  v: { id: string; short: boolean; start?: number; src: string; name: string; w: number; h: number },
  opts: { focus?: boolean } = {},
): MediaMeta {
  sectionId = leafSection(sectionId);
  const meta: MediaMeta = {
    id: uid("media"),
    sectionId,
    name: v.name,
    x: 0,
    y: 0,
    w: v.w,
    h: v.h,
    src: v.src,
    media: "video",
    autoplay: false,
    muted: false,
    embed: { site: "youtube", id: v.id, ...(v.short ? { short: true } : {}), ...(v.start ? { start: v.start } : {}) },
    float: false,
    bornAt: Date.now(),
  };
  set({
    media: { ...state.media, [meta.id]: meta },
    ...unhostFor(sectionId),
    activeSectionId: sectionId,
    ...(opts.focus === false ? {} : { snapRequest: { kind: "object" as const, id: meta.id, nonce: Math.random() } }),
  });
  return meta;
}

/** change a YouTube card: another video, its controls or its loop (and its name and address with a new video) */
export function setYouTube(id: string, patch: { embed?: Partial<NonNullable<MediaMeta["embed"]>>; src?: string; name?: string; w?: number; h?: number }) {
  const m = state.media[id];
  if (!m?.embed) return;
  const { embed, ...rest } = patch;
  const next: MediaMeta = { ...m, ...rest, embed: { ...m.embed, ...embed } };
  // a field set to undefined goes (a new video without a start time)
  for (const k of Object.keys(next.embed!) as Array<keyof NonNullable<MediaMeta["embed"]>>) if (next.embed![k] === undefined) delete next.embed![k];
  set({ media: { ...state.media, [id]: next } });
}

/** swap a local preview for the shared URL once the upload lands */
/** `keepBlob`: the local copy stays (lib/fileSrc.ts keepLocalCopy shows it in place of the server's) */
export function setMediaSrc(id: string, src: string, opts: { keepBlob?: boolean } = {}) {
  const m = state.media[id];
  if (!m) return;
  if (m.src.startsWith("blob:") && !opts.keepBlob) setTimeout(() => URL.revokeObjectURL(m.src), 4000);
  set({ media: { ...state.media, [id]: { ...m, src } } });
}

export function removeMedia(id: string) {
  const { [id]: gone, ...rest } = state.media;
  if (!gone) return;
  if (gone.src.startsWith("blob:")) URL.revokeObjectURL(gone.src);
  set({ media: rest, ...focusCleanup(id) });
}

export function moveMedia(id: string, x: number, y: number) {
  const m = state.media[id];
  if (!m) return;
  set({ media: { ...state.media, [id]: { ...m, x: Math.max(0, x), y: Math.max(0, y) } } });
}

export function resizeMedia(id: string, w: number, h: number) {
  const m = state.media[id];
  if (!m) return;
  set({
    media: {
      ...state.media,
      [id]: { ...m, w: Math.max(160, Math.min(1400, w)), h: Math.max(100, Math.min(1200, h)) },
    },
  });
}

export function setMediaFlag(id: string, patch: Partial<Pick<MediaMeta, "autoplay" | "muted" | "invert">>) {
  const m = state.media[id];
  if (!m) return;
  set({ media: { ...state.media, [id]: { ...m, ...patch } } });
}

// ---------- a picture card's stack, fit and crop (lib/mediaStack.ts) ----------

/**
 * Picture card `sourceId` dropped onto picture card `targetId` in the same section: its pictures join the
 * target's stack and its card goes. Only the card record goes: the uploaded file stays on the server, archived,
 * and the picture is drawn from it in the stack (so its blob: preview is not revoked; a card still uploading
 * can't be stacked). False when the two can't be stacked.
 */
export function stackMedia(targetId: string, sourceId: string): boolean {
  const target = state.media[targetId];
  const source = state.media[sourceId];
  if (!target || !source || targetId === sourceId || target.sectionId !== source.sectionId || !canStack(source, target)) return false;
  const { [sourceId]: _gone, ...rest } = state.media;
  set({
    media: { ...rest, [targetId]: applyPatch(target, addToStack(target, source)) },
    // the stack it went into is what is held now (its arrow keys turn the pictures)
    activeObjectId: targetId,
    activeSectionId: target.sectionId,
    focusLevel: "object",
  });
  return true;
}

/** change how picture `index` of a card sits in its frame: its fit, its crop, its inversion on dark */
export function setMediaView(id: string, index: number, view: PictureView) {
  const m = state.media[id];
  if (!m) return;
  set({ media: { ...state.media, [id]: applyPatch(m, setView(m, index, view)) } });
}

/** a picture cut out as `cut` (its new file), or its background put back: false when that picture isn't there any more */
export function setMediaCut(id: string, of: string, cut: string | null): boolean {
  const m = state.media[id];
  const at = m ? pictures(m).findIndex((p) => p.src === of) : -1;
  const next = at < 0 ? null : cut ? cutOutOf(m, at, cut) : putBackOf(m, at);
  if (next) set({ media: { ...state.media, [id]: next } });
  return !!next;
}

/** show another picture of a stack: `step` the next (+1) or the one before (-1), or `to` one by its place */
export function showMediaPicture(id: string, how: { step: number } | { to: number }) {
  const m = state.media[id];
  if (!m) return;
  set({ media: { ...state.media, [id]: applyPatch(m, "step" in how ? stepStack(m, how.step) : showPicture(m, how.to)) } });
}

/** take picture `index` out of a stack: it is a card again, beside the stack, at the size its card had */
export function takeFromStack(id: string, index: number, at?: { x: number; y: number }): MediaMeta | null {
  const m = state.media[id];
  const took = m && takeOut(m, index);
  if (!m || !took) return null;
  const { out } = took;
  const card: MediaMeta = {
    id: uid("media"),
    sectionId: m.sectionId,
    name: out.name,
    // pulled off the pile and put down (`at`, the section's content px): it floats there; from the tray, beside it
    x: at ? Math.max(0, Math.round(at.x)) : m.x + m.w + 24,
    y: at ? Math.max(0, Math.round(at.y)) : m.y,
    w: out.w,
    h: out.h,
    src: out.src,
    media: "image",
    autoplay: false,
    muted: true,
    float: at ? true : m.float,
    bornAt: Date.now(),
    ...(out.fit ? { fit: out.fit } : {}),
    ...(out.crop ? { crop: out.crop } : {}),
    ...(out.invert ? { invert: true } : {}),
    ...(out.cutFrom ? { cutFrom: out.cutFrom } : {}),
    ...(out.createdBy ? { createdBy: out.createdBy } : {}),
  };
  set({ media: { ...state.media, [id]: applyPatch(m, took.patch), [card.id]: card } });
  return card;
}

/**
 * A pile's data, out (2026-12-09, Josh: "creating the data output of the stack … a stack … acts as a data
 * structure"): a table beside it with a row for each picture, in the pile's order: the picture itself (a picture
 * column), its name and its file's address. A copy of what the pile holds now, made by a person's press; the pile is
 * not changed.
 */
export function stackToTable(id: string): TableMeta | null {
  const m = state.media[id];
  if (!m || !m.stack?.length) return null;
  const all = pictures(m);
  const p = effectivePos(m);
  const t = createTable(m.sectionId, p.x + m.w + 48, p.y, { quiet: true });
  resizeTable(t.id, 3, Math.max(all.length + 1, 2));
  ["Picture", "Name", "File"].forEach((h, c) => workbook.setCell(t.id, c, 0, h));
  all.forEach((pic, i) => {
    workbook.setCell(t.id, 0, i + 1, `img::${pic.name}::${pic.src}`);
    workbook.setCell(t.id, 1, i + 1, pic.name);
    workbook.setCell(t.id, 2, i + 1, pic.src);
  });
  setColumnType(t.id, 0, "image");
  renameTable(t.id, `${m.name.replace(/\.[a-z0-9]+$/i, "")} pile`);
  return state.tables[t.id] ?? null;
}

// ---------- table actions ----------

const DEFAULT_COLS = 4;
const DEFAULT_ROWS = 8;
let tableCount = 0;

export function createTable(sectionId: string, atX?: number, atY?: number, opts: { quiet?: boolean } = {}): TableMeta {
  sectionId = leafSection(sectionId); // a section that is a grid of sections: its first one
  const id = uid("table");
  tableCount++;
  let name = `Table ${tableCount}`;
  while (!tableNameFree(name)) {
    tableCount++;
    name = `Table ${tableCount}`;
  }
  const cols = DEFAULT_COLS;
  const rows = DEFAULT_ROWS;
  const meta: TableMeta = {
    id,
    sectionId,
    name,
    x: atX ?? 0,
    y: atY ?? 0,
    cols,
    rows,
    float: false,
    bornAt: Date.now(),
  };
  workbook.addTable(id, name, cols, rows);
  set({
    tables: { ...state.tables, [id]: meta },
    ...unhostFor(sectionId),
    activeSectionId: sectionId,
    ...(opts.quiet ? {} : { snapRequest: { kind: "object" as const, id, nonce: Math.random() } }),
  });
  return meta;
}

function tableNameFree(name: string): boolean {
  return !Object.values(state.tables).some(
    (t) => t.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
}

function focusCleanup(removedId: string): Partial<AppState> {
  if (state.activeObjectId !== removedId) return {};
  return { activeObjectId: null, focusLevel: "section" };
}

export function removeTable(id: string) {
  const { [id]: gone, ...rest } = state.tables;
  if (!gone) return;
  workbook.removeTable(id);
  set({ tables: rest, ...focusCleanup(id) });
}

export function moveTable(id: string, x: number, y: number) {
  const t = state.tables[id];
  if (!t) return;
  set({ tables: { ...state.tables, [id]: { ...t, x: Math.max(0, x), y: Math.max(0, y) } } });
}

export function renameTable(id: string, name: string): boolean {
  const t = state.tables[id];
  if (!t || name.trim() === "") return false;
  if (!workbook.renameTable(id, name.trim())) return false;
  set({ tables: { ...state.tables, [id]: { ...t, name: name.trim() } } });
  return true;
}

/** a table's lens on what's wired into it: the server refills it (an ordinary change: ⌘Z takes it back) */
export function setTableFeed(id: string, feed: TableFeed) {
  const t = state.tables[id];
  if (!t) return;
  const next: TableFeed = {};
  if (feed.filter?.trim()) next.filter = feed.filter.trim();
  if (feed.columns?.trim()) next.columns = feed.columns.trim();
  if (feed.limit) next.limit = feed.limit;
  if (JSON.stringify(next) === JSON.stringify(t.feed ?? {})) return;
  set({ tables: { ...state.tables, [id]: { ...t, feed: next } } });
}

/** a person pulled a column's edge (or a row's): its width (height) from now on; null back to standard */
function setSize(id: string, key: "colWidths" | "rowHeights", at: number, px: number | null, lo: number, hi: number, std: number) {
  const t = state.tables[id];
  if (!t || at < 0) return;
  const v = px === null ? null : Math.round(Math.max(lo, Math.min(hi, px)));
  const xs: (number | null)[] = [...(t[key] ?? [])];
  while (xs.length <= at) xs.push(null);
  xs[at] = v === std ? null : v;
  while (xs.length && xs[xs.length - 1] === null) xs.pop();
  if (JSON.stringify(xs) === JSON.stringify(t[key] ?? [])) return;
  const { [key]: _was, ...rest } = t;
  set({ tables: { ...state.tables, [id]: xs.length ? { ...rest, [key]: xs } : (rest as TableMeta) } });
}
export const setColWidth = (id: string, c: number, px: number | null) => setSize(id, "colWidths", c, px, COL_MIN, COL_MAX, CELL_W);
export const setRowHeight = (id: string, r: number, px: number | null) => setSize(id, "rowHeights", r, px, ROW_MIN, ROW_MAX, CELL_H);

export function resizeTable(id: string, cols: number, rows: number) {
  const t = state.tables[id];
  if (!t) return;
  // a table an agent or a wire made larger than a person's edit can is never cut down by asking for more
  cols = Math.max(1, Math.min(Math.max(TABLE_MAX_COLS, t.cols), cols));
  rows = Math.max(1, Math.min(Math.max(TABLE_MAX_ROWS, t.rows), rows));
  workbook.resize(id, cols, rows);
  set({ tables: { ...state.tables, [id]: shownShort(t, { ...t, cols, rows }) } });
}

/** rows a table can gain at once before its card on the grid shows its first ones and a line for the rest */
const CARD_ROWS = 40;
/** a table that outgrows its card is shown short there (TableDoc.showRows); one a person has set, or that was long already, stays */
const shownShort = (was: TableMeta, t: TableMeta): TableMeta => (t.rows > CARD_ROWS && was.rows <= CARD_ROWS && t.showRows === undefined && !t.allRows ? { ...t, showRows: TABLE_SHOWN } : t);

/** room for a cell at (c, r): the table grows to hold it, never shrinks. False when it is past the largest a table can be */
export function growTable(id: string, c: number, r: number): boolean {
  const t = state.tables[id];
  if (!t) return false;
  const cols = Math.max(t.cols, c + 1);
  const rows = Math.max(t.rows, r + 1);
  if (cols > Math.max(TABLE_MAX_COLS, t.cols) || rows > Math.max(TABLE_MAX_ROWS, t.rows)) return false;
  if (cols !== t.cols || rows !== t.rows) resizeTable(id, cols, rows);
  return true;
}

// spreadsheet structural edits — formulas are rewritten by the workbook

export function insertTableRows(id: string, at: number, count = 1) {
  const t = state.tables[id];
  if (!t || t.rows + count > TABLE_MAX_ROWS) return;
  workbook.insertRows(id, at, count);
  set({ tables: { ...state.tables, [id]: shownShort(t, withMergesOf(remapRows({ ...t, rows: t.rows + count }, (r) => (r < at ? r : r + count), t.rows), shiftMerges(readMerges(t.merges), "row", at, count))) } });
}

export function deleteTableRows(id: string, at: number, count = 1) {
  const t = state.tables[id];
  if (!t || t.rows - count < 1) return;
  workbook.deleteRows(id, at, count);
  set({ tables: { ...state.tables, [id]: withMergesOf(remapRows({ ...t, rows: t.rows - count }, (r) => (r < at ? r : r < at + count ? null : r - count), t.rows), shiftMerges(readMerges(t.merges), "row", at, -count)) } });
}

export function insertTableCols(id: string, at: number, count = 1) {
  const t = state.tables[id];
  if (!t || t.cols + count > TABLE_MAX_COLS) return;
  workbook.insertCols(id, at, count);
  set({ tables: { ...state.tables, [id]: withMergesOf(remapCols({ ...t, cols: t.cols + count }, (c) => (c < at ? c : c + count), t.cols), shiftMerges(readMerges(t.merges), "col", at, count)) } });
}

export function deleteTableCols(id: string, at: number, count = 1) {
  const t = state.tables[id];
  if (!t || t.cols - count < 1) return;
  workbook.deleteCols(id, at, count);
  set({ tables: { ...state.tables, [id]: withMergesOf(remapCols({ ...t, cols: t.cols - count }, (c) => (c < at ? c : c < at + count ? null : c - count), t.cols), shiftMerges(readMerges(t.merges), "col", at, -count)) } });
}

/** a table with these merges (none: the field goes) */
function withMergesOf(t: TableMeta, merges: CellMerge[]): TableMeta {
  const { merges: _m, ...rest } = t;
  return merges.length ? { ...rest, merges } : rest;
}

/** a table with these marks (none: the field goes) */
function withMarksOf(t: TableMeta, marks: CellMark[]): TableMeta {
  const { marks: _m, ...rest } = t;
  return marks.length ? { ...rest, marks } : rest;
}

/** the heights a table keeps by row, moved with its rows: `to(r)` says where row `r` went, null when it went away */
function remapRows(t: TableMeta, to: (r: number) => number | null, was?: number): TableMeta {
  // rows put in or taken out (`was`: how many there were) move the rows a mark covers; rows put in another order don't
  if (was !== undefined && t.marks) t = withMarksOf(t, remapMarks(readMarks(t.marks), "row", t.rows, was, to));
  if (t.cellFormat) t = withCellFormatsOf(t, remapCellFormats(t.cellFormat, "row", (r) => { const n = to(r); return n !== null && n < t.rows ? n : null; }));
  if (!t.rowHeights) return t;
  const out: (number | null)[] = Array.from({ length: t.rows }, () => null);
  t.rowHeights.forEach((x, r) => {
    const n = to(r);
    if (n !== null && n < t.rows) out[n] = x ?? null;
  });
  while (out.length && out[out.length - 1] === null) out.pop();
  const { rowHeights: _h, ...rest } = t;
  return out.length ? { ...rest, rowHeights: out } : rest;
}

/**
 * Cells merged into one (2026-12-14, Josh: "I'd like the ability to merge rows"). `each` "rows" merges each column's
 * cells down the block (rows into one), "cols" each row's across it, "all" the whole block. The top-left cell of
 * each new block keeps its words; the others are emptied, as a spreadsheet does. Returns how many filled cells were
 * emptied, so the person can be told.
 */
export function mergeTableCells(id: string, g: CellMerge, each: "all" | "rows" | "cols" = "all"): number {
  const t = state.tables[id];
  if (!t) return 0;
  const blocks: CellMerge[] =
    each === "rows"
      ? Array.from({ length: g.c1 - g.c0 + 1 }, (_, i) => ({ c0: g.c0 + i, c1: g.c0 + i, r0: g.r0, r1: g.r1 }))
      : each === "cols"
        ? Array.from({ length: g.r1 - g.r0 + 1 }, (_, i) => ({ c0: g.c0, c1: g.c1, r0: g.r0 + i, r1: g.r0 + i }))
        : [g];
  let merges = withoutMerges(readMerges(t.merges), g);
  let emptied = 0;
  const empty: Array<{ c: number; r: number; raw: string }> = [];
  for (const b of blocks) {
    merges = withMerge(merges, b);
    for (let r = b.r0; r <= b.r1; r++)
      for (let c = b.c0; c <= b.c1; c++) {
        if (c === b.c0 && r === b.r0) continue;
        if ((workbook.getCell(id, c, r)?.raw ?? "") !== "") {
          empty.push({ c, r, raw: "" });
          emptied++;
        }
      }
  }
  workbook.setCells(id, empty);
  set({ tables: { ...state.tables, [id]: withMergesOf(t, merges) } });
  return emptied;
}

/** every merge the block touches, taken apart (their cells come back empty, the words staying in the top-left one) */
export function unmergeTableCells(id: string, g: CellMerge) {
  const t = state.tables[id];
  if (!t) return;
  const merges = readMerges(t.merges);
  const left = withoutMerges(merges, g);
  if (left.length !== merges.length) set({ tables: { ...state.tables, [id]: withMergesOf(t, left) } });
}

/**
 * Merges after lines are put in a new order: `where(i)` is the new place of line `i`. One that lies on a single line
 * goes with it; one that spans lines stays only if each of its lines keeps its place (a caller asks `splitsMerges`
 * first and refuses the move otherwise).
 */
function reorderMerges(merges: CellMerge[], axis: "row" | "col", where: (i: number) => number): CellMerge[] {
  const [lo, hi] = axis === "row" ? (["r0", "r1"] as const) : (["c0", "c1"] as const);
  return merges.map((m) => (m[lo] === m[hi] ? { ...m, [lo]: where(m[lo]), [hi]: where(m[hi]) } : m));
}

/** whether putting lines in a new order would pull a merge spanning several of them apart */
function splitsMerges(t: TableMeta, axis: "row" | "col", where: (i: number) => number): boolean {
  const [lo, hi] = axis === "row" ? (["r0", "r1"] as const) : (["c0", "c1"] as const);
  return readMerges(t.merges).some((m) => {
    if (m[lo] === m[hi]) return false;
    for (let i = m[lo]; i <= m[hi]; i++) if (where(i) !== i) return true;
    return false;
  });
}

/**
 * What a table keeps by column (its types, filters and marks) moved with its columns: `to(c)` says where column `c`
 * went, null when it went away. A new column holds text, unfiltered and unmarked.
 */
function remapCols(t: TableMeta, to: (c: number) => number | null, was = t.cols): TableMeta {
  const byCol = <T,>(xs: (T | null | undefined)[] | undefined): (T | null)[] | undefined => {
    if (!xs) return undefined;
    const out: (T | null)[] = Array.from({ length: t.cols }, () => null);
    xs.forEach((x, c) => {
      const n = to(c);
      if (n !== null && n < t.cols) out[n] = x ?? null;
    });
    while (out.length && out[out.length - 1] === null) out.pop();
    return out.length ? out : undefined;
  };
  if (t.cellFormat) t = withCellFormatsOf(t, remapCellFormats(t.cellFormat, "col", (c) => { const n = to(c); return n !== null && n < t.cols ? n : null; }));
  const { colTypes: _t, filters: _f, marks: _m, colWidths: _w, ...rest } = t;
  const colTypes = byCol(t.colTypes);
  const filters = byCol(t.filters);
  const colWidths = byCol(t.colWidths);
  const marks = remapMarks(readMarks(t.marks), "col", t.cols, was, to);
  return { ...rest, ...(colTypes ? { colTypes } : {}), ...(filters ? { filters } : {}), ...(colWidths ? { colWidths } : {}), ...(marks.length ? { marks } : {}) };
}

/** a table with these cell formats (none: the field goes) */
function withCellFormatsOf(t: TableMeta, f: CellFormats | null): TableMeta {
  const { cellFormat: _f, ...rest } = t;
  return f ? { ...rest, cellFormat: f } : rest;
}

/**
 * How a block of a table's cells looks (2026-12-15, Josh: "top level formatting options … as well as the tables"; protocol
 * cellformat.ts): the patch goes on every cell in it, and keys an older tool wrote there stay. A viewer's board refuses
 * the write, as any other.
 */
export function setCellFormat(id: string, block: { c0: number; c1: number; r0: number; r1: number }, patch: CellFormatPatch) {
  const t = state.tables[id];
  if (!t) return;
  set({ tables: { ...state.tables, [id]: withCellFormatsOf(t, patchCellFormats(t.cellFormat, block, patch)) } });
}

/** cells' looks put down whole, each its own (a paste, a fill, the format painter) */
export function placeTableFormats(id: string, cells: Array<{ c: number; r: number; format: unknown }>) {
  const t = state.tables[id];
  if (!t || !cells.length) return;
  const next = withCellFormatsOf(t, placeCellFormats(t.cellFormat, cells));
  if (JSON.stringify(next.cellFormat) !== JSON.stringify(t.cellFormat)) set({ tables: { ...state.tables, [id]: next } });
}

/** a border on a block of cells (protocol cellformat.ts borderCellFormats) */
export function setCellBorders(id: string, block: { c0: number; c1: number; r0: number; r1: number }, kind: EdgeKind) {
  const t = state.tables[id];
  if (!t) return;
  set({ tables: { ...state.tables, [id]: withCellFormatsOf(t, borderCellFormats(t.cellFormat, block, kind)) } });
}

/** all of a table's marks at once, in the order they are tried */
export function setTableMarks(id: string, marks: CellMark[]) {
  const t = state.tables[id];
  if (!t) return;
  set({ tables: { ...state.tables, [id]: withMarksOf(t, marks) } });
}

/** the rows and columns that stay in sight in the full-size sheet; null: the header row, as a new table has it */
export function setTableFreeze(id: string, freeze: TableFreeze | null) {
  const t = state.tables[id];
  if (!t) return;
  const { freeze: _f, ...rest } = t;
  set({ tables: { ...state.tables, [id]: freeze ? { ...rest, freeze } : rest } });
}

/** every column's filter taken off */
export function clearTableFilters(id: string) {
  const t = state.tables[id];
  if (!t?.filters) return;
  const { filters: _f, ...rest } = t;
  set({ tables: { ...state.tables, [id]: rest } });
}

/** whether row 1 is the table's header: as a person said, else as it reads (words, no numbers) */
export function hasHeaderRow(t: Pick<TableMeta, "id" | "cols" | "rows" | "headerRow">): boolean {
  if (t.rows < 2) return false;
  if (t.headerRow !== undefined) return t.headerRow;
  return looksLikeHeader(Array.from({ length: t.cols }, (_, c) => cellShown(t.id, c, 0)));
}

/** the first row a sort or a filter touches: the one under the header, if there is one */
export const firstBodyRow = (t: Pick<TableMeta, "id" | "cols" | "rows" | "headerRow">) => (hasHeaderRow(t) ? 1 : 0);

/** what a cell shows, as a filter, a mark and a sort read it: a formula's value, else what was typed */
export function cellShown(id: string, c: number, r: number): unknown {
  const cell = workbook.getCell(id, c, r);
  if (!cell) return "";
  if (cell.error) return cell.error;
  return cell.value ?? cell.raw;
}

/** the rows a table shows: all of them but those a column's filter hides (the header always shows) */
export function visibleRows(t: Pick<TableMeta, "id" | "cols" | "rows" | "filters" | "headerRow">): number[] {
  const rows = Array.from({ length: t.rows }, (_, r) => r);
  const tests: Array<{ c: number; f: CellTest }> = [];
  (t.filters ?? []).forEach((f, c) => f && tests.push({ c, f }));
  if (!tests.length) return rows;
  const from = firstBodyRow(t);
  return rows.filter((r) => r < from || tests.every(({ c, f }) => passesTest(f, cellShown(t.id, c, r))));
}

/**
 * Rows put in a new order: `order[i]` is the row that goes to place `from + i`. Each cell's words move with their
 * row; a formula moving with them keeps pointing at the same neighbours, as a spreadsheet's sort does. References
 * from elsewhere keep their place. A row's height and a merge along one row go with it; a merge down several rows
 * can't be pulled apart, so the order is refused (false) when it would be.
 */
function reorderRows(id: string, from: number, order: number[]): boolean {
  const t = state.tables[id];
  if (!t) return false;
  const where = new Map(order.map((was, i) => [was, from + i]));
  const at = (r: number) => where.get(r) ?? r;
  if (splitsMerges(t, "row", at)) return false;
  const raws = order.map((r) => Array.from({ length: t.cols }, (_, c) => workbook.getCell(id, c, r)?.raw ?? ""));
  const moved: Array<{ c: number; r: number; raw: string }> = [];
  order.forEach((was, i) => {
    const to = from + i;
    if (was === to) return;
    for (let c = 0; c < t.cols; c++) {
      const raw = raws[i][c];
      const next = raw.startsWith("=") ? shiftRaw(raw, 0, to - was) : raw;
      if ((workbook.getCell(id, c, to)?.raw ?? "") !== next) moved.push({ c, r: to, raw: next });
    }
  });
  workbook.setCells(id, moved);
  const merges = readMerges(t.merges);
  const now = state.tables[id] ?? t;
  if (now.rowHeights || now.cellFormat || merges.length) set({ tables: { ...state.tables, [id]: withMergesOf(remapRows(now, at), reorderMerges(merges, "row", at)) } });
  return true;
}

/** sort the table's rows by a column (the header stays at the top; empty cells go last either way); false when a merge down several rows is in the way */
export function sortTableRows(id: string, col: number, dir: "asc" | "desc"): boolean {
  const t = state.tables[id];
  if (!t || col < 0 || col >= t.cols) return false;
  const from = firstBodyRow(t);
  const rows = Array.from({ length: t.rows - from }, (_, i) => from + i);
  const key = new Map(rows.map((r) => [r, cellShown(id, col, r)]));
  const blank = (v: unknown) => v === "" || v === null || v === undefined;
  const sorted = [...rows].sort((a, b) => {
    const ka = key.get(a);
    const kb = key.get(b);
    if (blank(ka) || blank(kb)) return blank(ka) === blank(kb) ? a - b : blank(ka) ? 1 : -1;
    const c = compareForSort(ka, kb);
    return (dir === "asc" ? c : -c) || a - b;
  });
  return reorderRows(id, from, sorted);
}

/** move `count` rows starting at `at` so they start at `to` (counted once they are taken out); false when a merge is in the way */
export function moveTableRows(id: string, at: number, count: number, to: number): boolean {
  const t = state.tables[id];
  if (!t || at < 0 || count < 1 || at + count > t.rows) return false;
  to = Math.max(0, Math.min(t.rows - count, to));
  if (to === at) return true;
  const all = Array.from({ length: t.rows }, (_, r) => r);
  all.splice(to, 0, ...all.splice(at, count));
  return reorderRows(id, 0, all);
}

/** move `count` columns starting at `at` so they start at `to`; their types, filters, marks and widths go with them; false when a merge is in the way */
export function moveTableCols(id: string, at: number, count: number, to: number): boolean {
  const t = state.tables[id];
  if (!t || at < 0 || count < 1 || at + count > t.cols) return false;
  to = Math.max(0, Math.min(t.cols - count, to));
  if (to === at) return true;
  const all = Array.from({ length: t.cols }, (_, c) => c);
  all.splice(to, 0, ...all.splice(at, count));
  const where = new Map(all.map((was, i) => [was, i]));
  const place = (c: number) => where.get(c) ?? c;
  if (splitsMerges(t, "col", place)) return false;
  const raws = all.map((c) => Array.from({ length: t.rows }, (_, r) => workbook.getCell(id, c, r)?.raw ?? ""));
  const moved: Array<{ c: number; r: number; raw: string }> = [];
  all.forEach((was, i) => {
    if (was === i) return;
    for (let r = 0; r < t.rows; r++) {
      const raw = raws[i][r];
      const next = raw.startsWith("=") ? shiftRaw(raw, i - was, 0) : raw;
      if ((workbook.getCell(id, i, r)?.raw ?? "") !== next) moved.push({ c: i, r, raw: next });
    }
  });
  workbook.setCells(id, moved);
  set({ tables: { ...state.tables, [id]: withMergesOf(remapCols(t, place), reorderMerges(readMerges(t.merges), "col", place)) } });
  return true;
}

/** a column's filter (null: none) */
export function setColumnFilter(id: string, col: number, test: CellTest | null) {
  const t = state.tables[id];
  if (!t || col < 0 || col >= t.cols) return;
  const filters = Array.from({ length: t.cols }, (_, i) => (i === col ? test : (t.filters?.[i] ?? null)));
  set({ tables: { ...state.tables, [id]: remapCols({ ...t, filters }, (c) => c) } });
}

/** a column's marks, all at once (an empty list takes them off) */
export function setColumnMarks(id: string, col: number, marks: Omit<CellMark, "col">[]) {
  const t = state.tables[id];
  if (!t || col < 0 || col >= t.cols) return;
  const next = [...readMarks(t.marks).filter((m) => m.col !== col), ...marks.map((m) => ({ ...m, col }))];
  const { marks: _m, ...rest } = t;
  set({ tables: { ...state.tables, [id]: next.length ? { ...rest, marks: next } : rest } });
}

/** whether row 1 is the header, as a person says it (a sort and a filter leave the header where it is) */
export function setTableHeaderRow(id: string, header: boolean) {
  const t = state.tables[id];
  if (!t || t.headerRow === header) return;
  set({ tables: { ...state.tables, [id]: { ...t, headerRow: header } } });
}

/** what a column holds (tablecells.ts): how its cells are drawn and edited; the cells themselves are not changed */
export function setColumnType(id: string, col: number, type: ColumnType) {
  const t = state.tables[id];
  if (!t || col < 0 || col >= t.cols) return;
  const colTypes = Array.from({ length: t.cols }, (_, i) => (i === col ? (type === "text" ? null : type) : (t.colTypes?.[i] ?? null)));
  while (colTypes.length && colTypes[colTypes.length - 1] === null) colTypes.pop();
  const { colTypes: _was, ...rest } = t;
  set({ tables: { ...state.tables, [id]: colTypes.length ? { ...rest, colTypes } : rest } });
}

// ---------- map actions ----------

const MAP_W = 640;
const MAP_H = 440;

export function createMap(sectionId: string, atX?: number, atY?: number): MapMeta {
  sectionId = leafSection(sectionId); // a section that is a grid of sections: its first one
  const id = uid("map");
  // a new map stands alone: it shows its own places, and a table is connected only by a person's choice
  // (2026-12-09, Josh: "The map object shouldn't automatically connect to a table")
  const meta: MapMeta = {
    id,
    sectionId,
    name: nextName("Map", Object.values(state.maps)),
    x: atX ?? 0,
    y: atY ?? 0,
    w: MAP_W,
    h: MAP_H,
    sourceTableId: null,
    places: [],
    pitched: true,
    float: false,
    bornAt: Date.now(),
  };
  set({
    maps: { ...state.maps, [id]: meta },
    ...unhostFor(sectionId),
    activeSectionId: sectionId,
    snapRequest: { kind: "object", id, nonce: Math.random() },
  });
  return meta;
}

export function removeMap(id: string) {
  const { [id]: gone, ...rest } = state.maps;
  if (!gone) return;
  set({ maps: rest, ...focusCleanup(id) });
}

export function moveMap(id: string, x: number, y: number) {
  const m = state.maps[id];
  if (!m) return;
  set({ maps: { ...state.maps, [id]: { ...m, x: Math.max(0, x), y: Math.max(0, y) } } });
}

export function resizeMap(id: string, w: number, h: number) {
  const m = state.maps[id];
  if (!m) return;
  set({
    maps: {
      ...state.maps,
      [id]: { ...m, w: Math.max(320, Math.min(1600, w)), h: Math.max(240, Math.min(1200, h)) },
    },
  });
}

export function bindMap(id: string, sourceTableId: string | null) {
  const m = state.maps[id];
  if (!m) return;
  set({ maps: { ...state.maps, [id]: { ...m, sourceTableId } } });
}

export function toggleMapPitch(id: string) {
  const m = state.maps[id];
  if (!m) return;
  set({ maps: { ...state.maps, [id]: { ...m, pitched: !m.pitched } } });
}

// a map's own places (protocol MapPlace): they ride the map's card, so they sync and undo with it

export function addMapPlace(id: string, place: Omit<MapPlace, "id" | "at">): MapPlace | null {
  const m = state.maps[id];
  if (!m) return null;
  const made: MapPlace = { ...place, id: uid("place"), at: Date.now() };
  set({ maps: { ...state.maps, [id]: { ...m, places: [...(m.places ?? []), made] } } });
  return made;
}

export function updateMapPlace(id: string, placeId: string, patch: Partial<Pick<MapPlace, "name" | "note" | "color">>) {
  const m = state.maps[id];
  if (!m?.places?.some((p) => p.id === placeId)) return;
  const places = m.places.map((p) => {
    if (p.id !== placeId) return p;
    const next: MapPlace = { ...p, ...patch };
    if (patch.name !== undefined) next.name = patch.name.trim() || p.name;
    if (patch.note !== undefined && !patch.note.trim()) delete next.note;
    if ("color" in patch && !patch.color) delete next.color;
    return next;
  });
  set({ maps: { ...state.maps, [id]: { ...m, places } } });
}

export function removeMapPlace(id: string, placeId: string) {
  const m = state.maps[id];
  if (!m?.places?.some((p) => p.id === placeId)) return;
  set({ maps: { ...state.maps, [id]: { ...m, places: m.places.filter((p) => p.id !== placeId) } } });
}

// ---------- panels (apps, links, files, machines, agents, connectors, asks) ----------

const PANEL_SIZE: Record<PanelMeta["panel"], [number, number]> = {
  app: [720, 520],
  link: [640, 460],
  file: [420, 340],
  machine: [760, 520],
  agent: [420, 360],
  connector: [460, 320],
  ask: [380, 220],
  stage: [460, 440],
  huddle: [560, 420],
  slack: [420, 520],
  crew: [380, 440],
  character: [460, 720],
  grid: [720, 520],
  kanban: [1480, 980],
  plancard: [400, 330],
  artcard: [380, 360],
  design: [1180, 900],
  pipeline: [1480, 330],
  collection: [360, 420],
  replay: [360, 120],
  local: [480, 420],
  uploader: [960, 1100],
  chat: [400, 560],
  node: [NODE_W, NODE_H],
  chart: [CHART_W, CHART_H],
  tool: [TOOL_W, TOOL_H],
  review: [REVIEW_W, REVIEW_H],
  checklist: [CHECKLIST_W, CHECKLIST_H],
  city: [CITY_CARD_W, CITY_CARD_H],
  vector: [VECTOR_ART.w, VECTOR_ART.h],
};

export function addPanel(
  sectionId: string,
  p: Partial<PanelMeta> & Pick<PanelMeta, "panel" | "name">,
  opts: { focus?: boolean } = {},
): PanelMeta {
  sectionId = leafSection(sectionId); // a section that is a grid of sections: its first one
  const [w, h] = PANEL_SIZE[p.panel];
  // an app opened into an empty section becomes that section's app
  const sec = state.sections[sectionId];
  // (a section that still holds only the untouched sheet it started with counts as empty: the sheet gives way)
  const sheet = sec && isHostable(p.panel) ? startingSheet(sectionId) : null;
  const hosts = Boolean(sec) && (objectsInSection(sectionId).length === 0 || !!sheet) && isHostable(p.panel);
  if (sheet) removeTable(sheet.id);
  const meta: PanelMeta = {
    id: uid("pnl"),
    sectionId,
    x: 0,
    y: 0,
    float: false,
    bornAt: Date.now(),
    w,
    h,
    ports: [],
    ...p,
  };
  set({
    panels: { ...state.panels, [meta.id]: meta },
    ...(hosts ? { sections: { ...state.sections, [sectionId]: { ...sec, host: meta.id, name: meta.name } } } : unhostFor(sectionId)),
    activeSectionId: sectionId,
    ...(opts.focus === false ? {} : { snapRequest: { kind: "object" as const, id: meta.id, nonce: Math.random() } }),
  });
  return meta;
}

/** A machine card in a section, not started yet (SPEC §3 Machines): a person picks an image and presses Start on it.
 *  One way in for the section's tools, its right-click menu and ⌘K. `at` places it where the person pointed. */
/** A machine card; `engine` is the person's pick from the VM menu (the card starts it there when that engine is up). Starts nothing. */
export function startMachine(sectionId: string, at: Partial<Pick<PanelMeta, "float" | "x" | "y">> = {}, engine?: "docker" | "kiri"): PanelMeta {
  return addPanel(sectionId, { panel: "machine", name: "Machine", machine: { name: `box-${Math.random().toString(16).slice(2, 6)}`, state: "absent", ...(engine ? { engine } : {}) }, ...at });
}

/** A full OS setup card. Adding it starts no process or installation. */
export function startVm(sectionId: string, at: Partial<Pick<PanelMeta, "float" | "x" | "y">> = {}): PanelMeta {
  return addPanel(sectionId, { panel: "machine", name: "WildOS VM", machine: { name: "WildOS", state: "absent", wantVm: true }, w: 800, h: 700, ...at });
}

/** A JetKVM card: a person picks a JetKVM on the company tailnet, then opens it (tailnet.ts). Opens nothing by itself. */
export function startRemote(sectionId: string, at: Partial<Pick<PanelMeta, "float" | "x" | "y">> = {}): PanelMeta {
  return addPanel(sectionId, { panel: "machine", name: "JetKVM", machine: { name: "remote", state: "absent", wantRemote: true }, w: 480, h: 400, ...at });
}

export function updatePanel(id: string, patch: Partial<PanelMeta>) {
  const p = state.panels[id];
  if (!p) return;
  set({ panels: { ...state.panels, [id]: { ...p, ...patch } } });
}

export function removePanel(id: string) {
  const { [id]: gone, ...rest } = state.panels;
  if (!gone) return;
  const links = Object.fromEntries(Object.entries(state.links).filter(([, l]) => l.from.panel !== id && l.to.panel !== id));
  const sec = state.sections[gone.sectionId];
  const sections = sec?.host === id ? { sections: { ...state.sections, [sec.id]: { ...sec, host: undefined } } } : {};
  set({ panels: rest, links, ...sections, ...focusCleanup(id) });
}

/** Host an app in its section (it fills it, ports on the section's edges), or let it go back to being a card. */
export function setSectionHost(sectionId: string, panelId: string | null) {
  const sec = state.sections[sectionId];
  if (!sec) return;
  const p = panelId ? state.panels[panelId] : null;
  set({
    sections: { ...state.sections, [sectionId]: { ...sec, host: p ? p.id : undefined, ...(p ? { name: p.name } : {}) } },
    ...(p ? { panels: { ...state.panels, [p.id]: { ...p, sectionId, float: false, x: 0, y: 0 } } } : {}),
  });
}

export function movePanel(id: string, x: number, y: number) {
  updatePanel(id, { x: Math.max(0, x), y: Math.max(0, y) });
}

export function resizePanel(id: string, w: number, h: number) {
  // a drawing can be as small as a logo
  const least = state.panels[id]?.panel === "vector" ? { w: 48, h: 32 } : { w: 240, h: 140 };
  updatePanel(id, { w: Math.max(least.w, Math.min(2400, w)), h: Math.max(least.h, Math.min(1800, h)) });
}

/** an app emitted a value on one of its output ports */
export function emitPort(panelId: string, portId: string, value: unknown) {
  const p = state.panels[panelId];
  if (!p) return;
  updatePanel(panelId, { outputs: { ...(p.outputs ?? {}), [portId]: value } });
}

export function addLink(link: Omit<LinkDoc, "id">): LinkDoc {
  const l: LinkDoc = { ...link, id: uid("lnk") };
  set({ links: { ...state.links, [l.id]: l } });
  return l;
}

/** put a wire back as it was, under its own id (the neuron view's history); false when one with that id is there */
export function putLink(link: LinkDoc): boolean {
  if (state.links[link.id]) return false;
  set({ links: { ...state.links, [link.id]: link } });
  return true;
}

export function removeLink(id: string) {
  const { [id]: gone, ...rest } = state.links;
  if (!gone) return;
  set({ links: rest });
}

/**
 * The value on a wire's source end, read as the server's `sourceValue` reads it (apps/server/src/machineio.ts): a
 * card's output, a note's words, a table's rows as a person sees them (a formula as what it comes to) or one cell.
 * The one answer for the client: a wire's sample and chip, its packets, an input's value.
 */
export function sourceValueOf(end: { panel: string; port: string }): unknown {
  const p = state.panels[end.panel];
  if (p) return p.outputs?.[end.port];
  const n = state.notes[end.panel];
  if (n) return n.text;
  if (!state.tables[end.panel]) return undefined;
  const t = workbook.getTable(end.panel);
  if (!t) return undefined;
  const shown = (c: { raw: string; value: unknown; ast: unknown } | undefined) => (!c ? "" : c.ast ? String(c.value ?? "") : c.raw);
  const ref = cellRef(end.port);
  if (ref) return shown(t.cells.get(`${ref.c},${ref.r}`));
  let maxC = -1;
  let maxR = -1;
  for (const [k, c] of t.cells) {
    if (!shown(c)) continue;
    const [col, row] = k.split(",").map(Number);
    maxC = Math.max(maxC, col);
    maxR = Math.max(maxR, row);
  }
  const rows: string[][] = [];
  for (let r = 0; r <= maxR; r++) rows.push(Array.from({ length: maxC + 1 }, (_, c) => shown(t.cells.get(`${c},${r}`))));
  return rows;
}

/** every wired source end and what is on it now, by card and port: what a wire's packets watch (shell/deliveries.ts) */
export function wireSources(): Record<string, { outputs: Record<string, unknown> }> {
  const out: Record<string, { outputs: Record<string, unknown> }> = {};
  for (const l of Object.values(state.links)) (out[l.from.panel] ??= { outputs: {} }).outputs[l.from.port] = sourceValueOf(l.from);
  return out;
}

/** the value arriving at an input port, following the wire back to its source */
export function inputValue(panelId: string, portId: string): unknown {
  for (const l of Object.values(state.links)) {
    if (l.to.panel === panelId && l.to.port === portId) return sourceValueOf(l.from);
  }
  return undefined;
}

/** a new named section at the right of the active one (⌘K → New section) */
export function appendSectionLocal(name: string) {
  const start = sectionStartDefault();
  addSectionAdjacent(state.activeSectionId, "right", start === "app" ? "empty" : start);
  renameSection(state.activeSectionId, name);
}
