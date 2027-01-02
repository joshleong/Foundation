/**
 * A kept grid (2026-12-09): a grid as a file in the repository (`docs/grids/<name>.grid.json`), so it can be brought
 * back as a new grid, diffed, and stored beside a film of the agents that built it.
 *
 * What it holds is the board document's layout and words, as this module already types them: the grid's tracks, its
 * sections, its cards (a note with its words, a table with its cells) and the wires between them. Who built it is a
 * list of plain names (labels, never accounts), and files are referenced by id only (no bytes). It never holds a
 * token, a key, a conversation's words, an agent's reasoning, the activity log, who placed each card (`placed`: the
 * server's to say on the grid it is opened into), or any of the server-kept maps (huddles, seats, flows, machines …).
 *
 * Kept: notes (not a note page shown from its own board), tables, maps, pictures and sound, and panels of the kinds
 * in KEPT_PANELS. Anything else, and archived sections with their cards, is counted in `left` by kind and not kept.
 *
 * A kept grid is read as untrusted (`parseKeptGrid`): every card is rebuilt from the fields named here, a malformed
 * card or wire costs itself (counted in `dropped`), never the rest of the grid. `layKeptGrid` writes it into an empty
 * board with fresh ids.
 */

import * as Y from "yjs";
import { readCutFrom } from "./picturecut.ts";
import { CAD_NOTES_SHOWN, cadNoteFiles, cadNoteFrom, cadNotesByCard, setCadNote, type CadNote } from "./cadnotes.ts";
import { chartDocFrom } from "./charts.ts";
import { CAD_SUBTITLE_CHARS, partsPictureFrom } from "./cadparts.ts";
import { setVectorNodes, vectorArtFrom, vectorFiles, vectorNodesFrom, vectorNodesOf, type VectorNode } from "./vectors.ts";
import { roomOf } from "./tracks.ts";
import { gridPlaceFrom, modePlacesFrom, sectionLayoutFrom, sectionModeFields, sectionModeFrom } from "./layout.ts";
import { notePointFrom, noteSideFrom } from "./marginnotes.ts";
import { loopFileFrom, loopFileIds, pageLoopFrom } from "./loops.ts";
import { boardMaps, noteTextOf, readTracks, setNoteText, tableCellMap, tableCellsOf, type GridTracks, type LinkDoc, type MapDoc, type MediaDoc, type NoteDoc, type PanelDoc, type PanelKind, type Port, type SectionDoc, type TableDoc } from "./index.ts";

export const KEPT_GRID_FORMAT = "foundation.kept-grid";
export const KEPT_GRID_VERSION = 1;

/** the panel kinds a kept grid carries: a page, an app at its address, an archived file, a logic node, a chart of a table, a drawing */
export const KEPT_PANELS = ["link", "app", "file", "node", "chart", "vector"] as const satisfies readonly PanelKind[];

export type KeptNote = NoteDoc & { text: string };
export type KeptTable = TableDoc & { cells: Record<string, string> };
/** a file card with what was drawn on its model (cadnotes.ts), on the card so the file reads card by card */
export type KeptPanel = PanelDoc & { drawn?: CadNote[]; /** a drawing's shapes (vectors.ts) */ shapes?: VectorNode[] };
export type KeptCard = KeptNote | KeptTable | MapDoc | MediaDoc | KeptPanel;

export interface KeptGrid {
  format: typeof KEPT_GRID_FORMAT;
  version: typeof KEPT_GRID_VERSION;
  /** the board schema it was kept at (`meta.schema`) */
  schema: number;
  name: string;
  /** when it was kept (ISO 8601) */
  keptAt: string;
  /** who worked on it, people and agents, as names: labels only, never who placed a card on the grid it opens into */
  builtBy: string[];
  tracks: GridTracks;
  sections: SectionDoc[];
  cards: KeptCard[];
  wires: LinkDoc[];
  /** the archived files its cards show, by id (`/files/<id>`); the bytes stay in the archive they came from */
  files: string[];
  /** what was on the grid and not kept, by kind ("chat", "machine", "archived section", "note page" …) */
  left: Record<string, number>;
}

export class KeptGridError extends Error {}

// ---------- limits (a file is untrusted) ----------

const MAX_SECTIONS = 500;
const MAX_CARDS = 5000;
const MAX_WIRES = 5000;
const MAX_TRACKS = 400;
const MAX_TEXT = 200_000;
const MAX_CELLS = 20_000;
const MAX_NAME = 200;
const MAX_ID = 80;

// ---------- small readers ----------

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const int = (v: unknown, lo: number, hi: number): v is number => num(v) && Number.isInteger(v) && v >= lo && v <= hi;
const str = (v: unknown, max = MAX_NAME): string | undefined => (typeof v === "string" ? v.slice(0, max) : undefined);
const id = (v: unknown): string | undefined => (typeof v === "string" && v.length > 0 && v.length <= MAX_ID && /^[\w:.-]+$/.test(v) ? v : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);
const oneOf = <T extends string>(v: unknown, of: readonly T[]): T | undefined => (typeof v === "string" && (of as readonly string[]).includes(v) ? (v as T) : undefined);
/** plain JSON (arrays, records, strings, numbers, booleans, null), at most `max` characters as JSON; else undefined */
function json<T>(v: unknown, max = 20_000): T | undefined {
  if (v === undefined) return undefined;
  try {
    const s = JSON.stringify(v);
    return s && s.length <= max ? (JSON.parse(s) as T) : undefined;
  } catch {
    return undefined;
  }
}
/** a record without its undefined fields (a Y.Map entry is written whole, so nothing undefined goes in) */
function clean<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}
function tracksOf(v: unknown): number[] | undefined {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_TRACKS) return undefined;
  return v.every((x) => num(x) && x > 0 && x < 1e6) ? (v as number[]) : undefined;
}
function gridOf(v: unknown): GridTracks | undefined {
  if (!isRec(v)) return undefined;
  const cols = tracksOf(v.cols);
  const rows = tracksOf(v.rows);
  const room = roomOf(v);
  return cols && rows ? { cols, rows, ...(room === "close" ? {} : { room }) } : undefined;
}
/** a file's address as a card shows it: one of our own archived files, or an http(s) address */
function srcOf(v: unknown): string | undefined {
  if (typeof v !== "string" || v.length > 2000) return undefined;
  if (/^\/files\/[\w.-]{1,120}$/.test(v)) return v;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
const urlOf = (v: unknown) => (typeof v === "string" && !v.startsWith("/") ? srcOf(v) : undefined);
const fileIdOf = (src: string | undefined) => (src?.startsWith("/files/") ? src.slice("/files/".length) : undefined);

// ---------- one record at a time, from the fields named here ----------

function sectionFrom(v: unknown): SectionDoc | null {
  if (!isRec(v)) return null;
  const sid = id(v.id);
  const name = str(v.name);
  if (!sid || name === undefined || !int(v.c0, 0, MAX_TRACKS) || !int(v.r0, 0, MAX_TRACKS) || !int(v.c1, 0, MAX_TRACKS) || !int(v.r1, 0, MAX_TRACKS) || v.c1 < v.c0 || v.r1 < v.r0) return null;
  return clean<SectionDoc>({ id: sid, name, c0: v.c0, r0: v.r0, c1: v.c1, r1: v.r1, host: id(v.host), parent: id(v.parent), grid: gridOf(v.grid), ...sectionModeFields(sectionModeFrom(v)), layout: sectionLayoutFrom(v.layout) });
}

/** the fields every card has */
function baseOf(v: Rec) {
  const cid = id(v.id);
  const sectionId = id(v.sectionId);
  if (!cid || !sectionId || !num(v.x) || !num(v.y)) return null;
  return clean({
    id: cid,
    sectionId,
    name: str(v.name) ?? "",
    x: v.x,
    y: v.y,
    float: v.float === true,
    bornAt: num(v.bornAt) ? v.bornAt : 0,
    createdBy: str(v.createdBy, 80),
    pinned: bool(v.pinned),
    side: oneOf(v.side, ["left", "right"] as const),
    folded: bool(v.folded),
    free: bool(v.free),
    flowAt: num(v.flowAt) ? v.flowAt : undefined,
    cell: gridPlaceFrom(v.cell),
    modePlace: modePlacesFrom(v.modePlace),
    z: num(v.z) && Math.abs(v.z) < 1e9 ? v.z : undefined,
  });
}
const size = (v: Rec) => (num(v.w) && num(v.h) && v.w > 0 && v.h > 0 && v.w < 1e5 && v.h < 1e5 ? { w: v.w, h: v.h } : null);

function noteFrom(v: Rec): KeptNote | null {
  const base = baseOf(v);
  const wh = size(v);
  if (!base || !wh || typeof v.text !== "string" || v.text.length > MAX_TEXT || v.ref !== undefined) return null;
  return clean<KeptNote>({
    ...base,
    kind: "note",
    ...wh,
    text: v.text,
    size: oneOf(v.size, ["s", "m", "l", "xl", "xxl"] as const),
    bare: bool(v.bare),
    line: bool(v.line),
    px: num(v.px) ? v.px : undefined,
    paper: bool(v.paper),
    fx: oneOf(v.fx, ["wave", "rise", "shimmer", "type", "sparkle", "embers", "confetti"] as const),
    font: oneOf(v.font, ["sans", "serif", "mono"] as const),
    ink: oneOf(v.ink, ["good", "warn", "bad", "info", "violet"] as const),
    list: oneOf(v.list, ["bullet", "number"] as const),
    about: id(v.about),
    beside: noteSideFrom(v.beside),
    at: notePointFrom(v.at),
    under: id(v.under),
    underAt: num(v.underAt) ? v.underAt : undefined,
    style: json(v.style, 2000),
    fitContent: bool(v.fitContent),
  });
}

function tableFrom(v: Rec): KeptTable | null {
  const base = baseOf(v);
  if (!base || !int(v.cols, 1, 1000) || !int(v.rows, 1, 100_000) || !isRec(v.cells)) return null;
  const cells: Record<string, string> = {};
  const entries = Object.entries(v.cells);
  if (entries.length > MAX_CELLS) return null;
  for (const [k, raw] of entries) {
    if (!/^\d{1,5},\d{1,6}$/.test(k) || typeof raw !== "string" || raw.length > 10_000) return null;
    if (raw) cells[k] = raw;
  }
  const wh = size(v);
  return clean<KeptTable>({
    ...base,
    kind: "table",
    cols: v.cols,
    rows: v.rows,
    ...(wh ?? {}),
    cells,
    colTypes: json(v.colTypes),
    filters: json(v.filters),
    marks: json(v.marks),
    headerRow: bool(v.headerRow),
    header: bool(v.header),
    colWidths: json(v.colWidths),
    rowHeights: json(v.rowHeights),
    merges: json(v.merges),
    freeze: json(v.freeze),
    showRows: int(v.showRows, 1, 1000) ? v.showRows : undefined,
    // how its cells look (cellformat.ts): read card by card, as anything else in the file
    cellFormat: json(v.cellFormat, 200_000),
  });
}

function mapFrom(v: Rec): MapDoc | null {
  const base = baseOf(v);
  const wh = size(v);
  if (!base || !wh) return null;
  return clean<MapDoc>({ ...base, kind: "map", ...wh, sourceTableId: id(v.sourceTableId) ?? null, pitched: v.pitched === true, places: json(v.places, 100_000) });
}

function mediaFrom(v: Rec): MediaDoc | null {
  const base = baseOf(v);
  const wh = size(v);
  const src = srcOf(v.src);
  const media = oneOf(v.media, ["image", "video", "audio"] as const);
  if (!base || !wh || !src || !media) return null;
  const embed = isRec(v.embed) && v.embed.site === "youtube" && typeof v.embed.id === "string" && /^[\w-]{6,20}$/.test(v.embed.id) ? clean({ site: "youtube" as const, id: v.embed.id, short: bool(v.embed.short), start: num(v.embed.start) ? v.embed.start : undefined, controls: bool(v.embed.controls), loop: bool(v.embed.loop) }) : undefined;
  const stack = Array.isArray(v.stack)
    ? v.stack
        .slice(0, 100)
        .map((s) => {
          if (!isRec(s)) return null;
          const ssrc = srcOf(s.src);
          const swh = size(s);
          return ssrc && swh ? clean({ src: ssrc, name: str(s.name) ?? "", ...swh, fit: oneOf(s.fit, ["contain", "cover"] as const), crop: json<{ x: number; y: number; w: number; h: number }>(s.crop, 200), invert: bool(s.invert), cutFrom: readCutFrom(s.cutFrom), createdBy: str(s.createdBy, 80) }) : null;
        })
        .filter((s): s is NonNullable<typeof s> => !!s)
    : undefined;
  return clean<MediaDoc>({
    ...base,
    kind: "media",
    ...wh,
    src,
    media,
    autoplay: v.autoplay === true,
    muted: v.muted === true,
    invert: bool(v.invert),
    cutFrom: readCutFrom(v.cutFrom),
    embed,
    stack: stack?.length ? stack : undefined,
    stackAt: int(v.stackAt, 0, 100) ? v.stackAt : undefined,
    fit: oneOf(v.fit, ["contain", "cover"] as const),
    crop: json(v.crop, 200),
    rotation: oneOf(String(v.rotation), ["0", "1", "2", "3"] as const) ? (Number(v.rotation) as 0 | 1 | 2 | 3) : undefined,
    flipH: bool(v.flipH),
    flipV: bool(v.flipV),
    loop: bool(v.loop),
    still: media === "video" ? loopFileFrom(v.still) : undefined,
    bare: media === "video" ? bool(v.bare) : undefined,
    naturalW: num(v.naturalW) ? v.naturalW : undefined,
    naturalH: num(v.naturalH) ? v.naturalH : undefined,
  });
}

function portsOf(v: unknown): Port[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 64) return null;
  const out: Port[] = [];
  for (const p of v) {
    if (!isRec(p)) return null;
    const pid = id(p.id);
    const dir = oneOf(p.dir, ["in", "out"] as const);
    if (!pid || !dir) return null;
    out.push(clean<Port>({ id: pid, name: str(p.name, 80) ?? pid, dir, type: str(p.type, 40) }));
  }
  return out;
}

function panelFrom(v: Rec): KeptPanel | null {
  const base = baseOf(v);
  const wh = size(v);
  const panel = oneOf(v.panel, KEPT_PANELS);
  const ports = portsOf(v.ports);
  if (!base || !wh || !panel || !ports) return null;
  const chart = panel === "chart" ? chartDocFrom(v.chart) : undefined;
  if (chart === null) return null;
  const drawn = panel === "file" && Array.isArray(v.drawn) ? v.drawn.slice(0, CAD_NOTES_SHOWN).map(cadNoteFrom).filter((n): n is CadNote => !!n) : [];
  return clean<KeptPanel>({
    ...base,
    kind: "panel",
    drawn: drawn.length ? drawn : undefined,
    panel,
    ...wh,
    ports,
    url: panel === "link" || panel === "app" ? urlOf(v.url) : undefined,
    repo: panel === "app" ? str(v.repo, 200) : undefined,
    mcp: panel === "app" ? urlOf(v.mcp) : undefined,
    via: panel === "link" || panel === "app" ? oneOf(v.via, ["browser", "frame"] as const) : undefined,
    fileId: panel === "file" && typeof v.fileId === "string" && /^[\w.-]{1,120}$/.test(v.fileId) ? v.fileId : undefined,
    mime: panel === "file" ? str(v.mime, 120) : undefined,
    subtitle: panel === "file" ? str(v.subtitle, CAD_SUBTITLE_CHARS) : undefined,
    picture: panel === "file" ? (partsPictureFrom(v.picture) ?? undefined) : undefined,
    text: typeof v.text === "string" && v.text.length <= MAX_TEXT ? v.text : undefined,
    loop: panel === "link" || panel === "app" ? (pageLoopFrom(v.loop) ?? undefined) : undefined,
    logic: panel === "node" ? json(v.logic, 20_000) : undefined,
    chart,
    art: panel === "vector" ? vectorArtFrom(v.art) : undefined,
    shapes: panel === "vector" ? vectorNodesFrom(v.shapes) : undefined,
  });
}

/** a card read from untrusted data, rebuilt from the fields named here; null when it is malformed or not a kind kept */
export function keptCardFrom(v: unknown): KeptCard | null {
  if (!isRec(v)) return null;
  switch (v.kind) {
    case "note":
      return noteFrom(v);
    case "table":
      return tableFrom(v);
    case "map":
      return mapFrom(v);
    case "media":
      return mediaFrom(v);
    case "panel":
      return panelFrom(v);
    default:
      return null;
  }
}

function wireFrom(v: unknown): LinkDoc | null {
  if (!isRec(v) || !isRec(v.from) || !isRec(v.to)) return null;
  const wid = id(v.id);
  const fp = id(v.from.panel);
  const fport = id(v.from.port);
  const tp = id(v.to.panel);
  const tport = id(v.to.port);
  if (!wid || !fp || !fport || !tp || !tport) return null;
  return clean<LinkDoc>({ id: wid, from: { panel: fp, port: fport }, to: { panel: tp, port: tport }, label: str(v.label, 200), createdBy: str(v.createdBy, 80) });
}

// ---------- keeping a grid ----------

/**
 * A board document as a kept grid: its layout and words, and nothing else. `name` and `builtBy` are the caller's
 * labels (the board's row name; the names of the people and agents who worked on it).
 */
export function keepGrid(doc: Y.Doc, o: { name: string; builtBy: string[]; keptAt?: string }): KeptGrid {
  const m = boardMaps(doc);
  const left: Record<string, number> = {};
  const leave = (kind: string) => (left[kind] = (left[kind] ?? 0) + 1);
  // a section is on the grid when neither it nor any section it sits in is archived
  const all = [...m.sections.values()];
  const byId = new Map(all.map((s) => [s.id, s]));
  const onGrid = (s: SectionDoc) => {
    for (let at: SectionDoc | undefined = s, guard = 0; at && guard < 32; at = at.parent ? byId.get(at.parent) : undefined, guard++) if (at.archived) return false;
    return true;
  };
  const sections: SectionDoc[] = [];
  for (const raw of all) {
    const s = sectionFrom(raw);
    if (!s || !onGrid(raw)) {
      leave("archived section");
      continue;
    }
    sections.push(s);
  }
  const kept = new Set(sections.map((s) => s.id));
  const cards: KeptCard[] = [];
  const drawn = cadNotesByCard(doc);
  for (const raw of m.objects.values()) {
    const r = raw as unknown as Rec;
    if (!kept.has(String(r.sectionId))) {
      leave("card in an archived section");
      continue;
    }
    const withWords = r.kind === "note" && r.ref === undefined ? { ...r, text: noteTextOf(doc, raw as NoteDoc) } : r.kind === "table" ? { ...r, cells: tableCellsOf(doc, String(r.id)) } : r.kind === "panel" ? { ...r, drawn: drawn.get(String(r.id)), ...(r.panel === "vector" ? { shapes: vectorNodesOf(doc, String(r.id)) } : {}) } : r;
    const card = keptCardFrom(withWords);
    if (!card) {
      leave(r.kind === "panel" ? String(r.panel) : r.kind === "note" && r.ref !== undefined ? "note page" : String(r.kind));
      continue;
    }
    cards.push(card);
  }
  // a hosted app that wasn't kept leaves its section unhosted
  const cardIds = new Set(cards.map((c) => c.id));
  for (const s of sections) if (s.host && !cardIds.has(s.host)) delete s.host;
  const wires: LinkDoc[] = [];
  for (const raw of m.links.values()) {
    const w = wireFrom(raw);
    if (w && cardIds.has(w.from.panel) && cardIds.has(w.to.panel)) wires.push(w);
    else leave("wire");
  }
  const files = new Set<string>();
  for (const c of cards) {
    if (c.kind === "media") {
      for (const src of [c, ...(c.stack ?? [])].flatMap((p) => [p.src, p.cutFrom?.src])) {
        const f = fileIdOf(src);
        if (f) files.add(f);
      }
    }
    if (c.kind === "panel" && c.fileId) files.add(c.fileId);
    for (const f of loopFileIds(c)) files.add(f);
    if (c.kind === "panel") for (const f of [...cadNoteFiles(c.drawn ?? []), ...vectorFiles(c.shapes ?? [])]) files.add(f);
  }
  const schema = m.meta.get("schema");
  const order = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {
    format: KEPT_GRID_FORMAT,
    version: KEPT_GRID_VERSION,
    schema: typeof schema === "number" ? schema : 0,
    name: o.name.slice(0, MAX_NAME),
    keptAt: o.keptAt ?? new Date().toISOString(),
    builtBy: [...new Set(o.builtBy.map((n) => n.trim().slice(0, 80)).filter(Boolean))].sort(),
    tracks: readTracks(doc),
    sections: sections.sort(order),
    cards: cards.sort(order),
    wires: wires.sort(order),
    files: [...files].sort(),
    left,
  };
}

// ---------- reading one back ----------

/**
 * A kept grid read from untrusted data. The envelope must be one (format, version, a name, tracks); then each
 * section, card and wire is read on its own, and one that is malformed (or whose section or ends aren't there) is
 * dropped and counted, never the grid.
 */
export function parseKeptGrid(raw: unknown): { grid: KeptGrid; dropped: number } {
  if (!isRec(raw)) throw new KeptGridError("A kept grid is a JSON object");
  if (raw.format !== KEPT_GRID_FORMAT) throw new KeptGridError(`Not a kept grid: its format isn't "${KEPT_GRID_FORMAT}"`);
  if (raw.version !== KEPT_GRID_VERSION) throw new KeptGridError(`A kept grid of version ${String(raw.version).slice(0, 12)}: this server reads version ${KEPT_GRID_VERSION}`);
  const tracks = gridOf(raw.tracks);
  if (!tracks) throw new KeptGridError("A kept grid needs its tracks (cols and rows)");
  if (!Array.isArray(raw.sections) || raw.sections.length > MAX_SECTIONS) throw new KeptGridError(`A kept grid's sections are a list of at most ${MAX_SECTIONS}`);
  if (!Array.isArray(raw.cards) || raw.cards.length > MAX_CARDS) throw new KeptGridError(`A kept grid's cards are a list of at most ${MAX_CARDS}`);
  if (raw.wires !== undefined && (!Array.isArray(raw.wires) || raw.wires.length > MAX_WIRES)) throw new KeptGridError(`A kept grid's wires are a list of at most ${MAX_WIRES}`);
  let dropped = 0;
  const seen = new Set<string>();
  const sections: SectionDoc[] = [];
  for (const v of raw.sections) {
    const s = sectionFrom(v);
    if (!s || seen.has(s.id)) dropped++;
    else (seen.add(s.id), sections.push(s));
  }
  // a section whose parent isn't in the file sits on the grid itself
  const sectionIds = new Set(sections.map((s) => s.id));
  for (const s of sections) if (s.parent && !sectionIds.has(s.parent)) delete s.parent;
  const cards: KeptCard[] = [];
  for (const v of raw.cards) {
    const c = keptCardFrom(v);
    if (!c || !sectionIds.has(c.sectionId) || seen.has(c.id)) dropped++;
    else (seen.add(c.id), cards.push(c));
  }
  const cardIds = new Set(cards.map((c) => c.id));
  for (const s of sections) if (s.host && !cardIds.has(s.host)) delete s.host;
  const wires: LinkDoc[] = [];
  for (const v of (raw.wires as unknown[] | undefined) ?? []) {
    const w = wireFrom(v);
    if (!w || seen.has(w.id) || !cardIds.has(w.from.panel) || !cardIds.has(w.to.panel)) dropped++;
    else (seen.add(w.id), wires.push(w));
  }
  const builtBy = Array.isArray(raw.builtBy) ? raw.builtBy.filter((n): n is string => typeof n === "string").map((n) => n.trim().slice(0, 80)).filter(Boolean).slice(0, 200) : [];
  const files = Array.isArray(raw.files) ? raw.files.filter((f): f is string => typeof f === "string" && /^[\w.-]{1,120}$/.test(f)).slice(0, MAX_CARDS) : [];
  const left: Record<string, number> = {};
  if (isRec(raw.left)) for (const [k, n] of Object.entries(raw.left).slice(0, 100)) if (int(n, 0, 1e9)) left[k.slice(0, 80)] = n;
  return {
    grid: {
      format: KEPT_GRID_FORMAT,
      version: KEPT_GRID_VERSION,
      schema: int(raw.schema, 0, 1000) ? raw.schema : 0,
      name: str(raw.name)?.trim() || "Kept grid",
      keptAt: str(raw.keptAt, 40) ?? "",
      builtBy: [...new Set(builtBy)],
      tracks,
      sections,
      cards,
      wires,
      files,
      left,
    },
    dropped,
  };
}

/**
 * Lay a kept grid (already parsed) into an empty board, every section, card, wire and port reference given a fresh
 * id by `fresh(prefix)`. Call inside a transaction. Returns the new card ids, old to new.
 */
export function layKeptGrid(doc: Y.Doc, grid: KeptGrid, fresh: (prefix: string) => string): Map<string, string> {
  const m = boardMaps(doc);
  const sec = new Map(grid.sections.map((s) => [s.id, fresh("sec")]));
  const card = new Map(grid.cards.map((c) => [c.id, fresh(c.kind === "panel" ? "pnl" : c.kind)]));
  m.grid.set("tracks", { ...grid.tracks, cols: [...grid.tracks.cols], rows: [...grid.tracks.rows] });
  for (const s of grid.sections) {
    const host = s.host ? card.get(s.host) : undefined;
    const parent = s.parent ? sec.get(s.parent) : undefined;
    m.sections.set(sec.get(s.id)!, clean({ ...s, id: sec.get(s.id)!, host, parent, grid: s.grid ? { ...s.grid, cols: [...s.grid.cols], rows: [...s.grid.rows] } : undefined }));
  }
  for (const c of grid.cards) {
    const nid = card.get(c.id)!;
    const sectionId = sec.get(c.sectionId)!;
    if (c.kind === "note") {
      const { text, ...rest } = c;
      const about = rest.about ? card.get(rest.about) : undefined;
      // a margin note whose card was not kept is an ordinary note: it stands beside nothing
      // and a note whose pile's top was not kept lies in no pile
      const under = rest.under ? card.get(rest.under) : undefined;
      m.objects.set(nid, clean({ ...rest, id: nid, sectionId, about, ...(about ? {} : { beside: undefined, at: undefined }), under, underAt: under ? rest.underAt : undefined }));
      setNoteText(doc, nid, text);
    } else if (c.kind === "table") {
      const { cells, ...rest } = c;
      m.objects.set(nid, { ...rest, id: nid, sectionId });
      const map = tableCellMap(doc, nid);
      for (const [k, raw] of Object.entries(cells)) map.set(k, raw);
    } else if (c.kind === "map") {
      m.objects.set(nid, { ...c, id: nid, sectionId, sourceTableId: c.sourceTableId ? (card.get(c.sourceTableId) ?? null) : null });
    } else if (c.kind === "panel") {
      const { drawn, shapes, ...rest } = c;
      // a chart reads the table that came with it; one whose table was not kept reads none, and says so
      const chart = rest.chart && { ...rest.chart, table: rest.chart.table ? (card.get(rest.chart.table) ?? null) : null };
      // a picture's parts are its own; the model it was made from is the one that came with it, or none
      const picture = rest.picture && { ...rest.picture, model: card.get(rest.picture.model) ?? "none" };
      m.objects.set(nid, { ...rest, ...(chart ? { chart } : {}), ...(picture ? { picture } : {}), id: nid, sectionId });
      for (const n of drawn ?? []) setCadNote(doc, nid, n);
      if (shapes) setVectorNodes(doc, nid, shapes);
    } else {
      m.objects.set(nid, { ...c, id: nid, sectionId });
    }
  }
  for (const w of grid.wires) {
    const wid = fresh("link");
    m.links.set(wid, clean({ ...w, id: wid, from: { panel: card.get(w.from.panel)!, port: w.from.port }, to: { panel: card.get(w.to.panel)!, port: w.to.port } }));
  }
  return card;
}
