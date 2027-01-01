/**
 * How a table's cell looks (2026-12-15, Josh: "please provide notes some level of top level formatting options for
 * the notes, as well as the tables, you can make that menu collapsible to maintain the minimal look of the
 * interface").
 *
 * Kept in the field schema 7 already gives a table, `TableDoc.cellFormat` (schema7.ts TableV7Fields): `"c,r"` → a
 * record. Flowform's migration writes its own keys there verbatim; this file reads only the keys below, each only
 * when it holds a value it knows, and a write keeps every other key as it was. A cell's words stay one string in
 * the table's Y.Map: a format changes how they are drawn, never what formulas, wires, CSV or agents read.
 *
 *   - bold, italic, underline, strike   true, or absent
 *   - size           the words' size in px, one of CELL_SIZES (absent: the table's own)
 *   - valign         "top" | "bottom" (absent: the middle)
 *   - align          "left" | "center" | "right" (absent: numbers right, words left)
 *   - ink, fill      one of the mark tones (tablecells.ts CELL_TONES), drawn from the data colours' tokens; a colour
 *                    an older tool wrote as a hex is not one, and is left alone
 *   - num            how a number shows: "plain" (as typed), "number" (grouped, two places), "currency", "percent",
 *                    "date" (a day count from 1899-12-30, as a spreadsheet keeps a date), "scientific", "compact" (1.2K)
 *   - dp             how many decimal places it shows, 0 to 8 (absent: as its kind shows them)
 *   - cur            the currency it is in, one of CELL_CURRENCIES (absent: US dollars)
 *   - wrap           true: the words wrap inside the cell instead of running out of it
 *   - border         true: the cell is boxed in ink
 *   - edges          some of its sides in ink, letters of "tlbr" in that order (older builds draw `border` only)
 */

import { CELL_TONES, type CellTone } from "./tablecells.ts";

export const CELL_ALIGNS = ["left", "center", "right"] as const;
export type CellAlign = (typeof CELL_ALIGNS)[number];
export const CELL_NUMS = ["plain", "number", "currency", "percent", "date", "scientific", "compact"] as const;
export type CellNum = (typeof CELL_NUMS)[number];

export const CELL_VALIGNS = ["top", "bottom"] as const;
export type CellValign = (typeof CELL_VALIGNS)[number];
export const CELL_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 32] as const;
/** the currencies a cell can be in, as Intl writes them */
export const CELL_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY", "CNY", "INR", "CHF", "MXN", "BRL", "KRW"] as const;
export type CellCurrency = (typeof CELL_CURRENCIES)[number];
export const MAX_DP = 8;

export interface CellFormat {
  bold?: true;
  italic?: true;
  underline?: true;
  strike?: true;
  size?: number;
  valign?: CellValign;
  dp?: number;
  cur?: CellCurrency;
  edges?: string;
  align?: CellAlign;
  ink?: CellTone;
  fill?: CellTone;
  num?: CellNum;
  wrap?: true;
  border?: true;
}
export type CellFormatKey = keyof CellFormat;
/** a change to some cells' look: a value sets it, null takes it off */
export type CellFormatPatch = { [K in CellFormatKey]?: CellFormat[K] | null };

/** what a table keeps: `"c,r"` → that cell's record (its known keys and anything else written there) */
export type CellFormats = Record<string, Record<string, unknown>>;

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const oneOf = <T extends string>(v: unknown, of: readonly T[]): T | undefined => (typeof v === "string" && (of as readonly string[]).includes(v) ? (v as T) : undefined);

/** a cell's look, read safely from a record a peer, an older build or a migration wrote */
export function readCellFormat(v: unknown): CellFormat {
  if (!isRec(v)) return {};
  const f: CellFormat = {};
  if (v.bold === true) f.bold = true;
  if (v.italic === true) f.italic = true;
  if (v.underline === true) f.underline = true;
  if (v.strike === true) f.strike = true;
  if ((CELL_SIZES as readonly unknown[]).includes(v.size)) f.size = v.size as number;
  const valign = oneOf(v.valign, CELL_VALIGNS);
  if (valign) f.valign = valign;
  if (Number.isInteger(v.dp) && (v.dp as number) >= 0 && (v.dp as number) <= MAX_DP) f.dp = v.dp as number;
  const cur = oneOf(v.cur, CELL_CURRENCIES);
  if (cur) f.cur = cur;
  if (typeof v.edges === "string" && /^(?=.)t?l?b?r?$/.test(v.edges)) f.edges = v.edges;
  const align = oneOf(v.align, CELL_ALIGNS);
  if (align) f.align = align;
  const ink = oneOf(v.ink, CELL_TONES);
  if (ink) f.ink = ink;
  const fill = oneOf(v.fill, CELL_TONES);
  if (fill) f.fill = fill;
  const num = oneOf(v.num, CELL_NUMS);
  if (num) f.num = num;
  if (v.wrap === true) f.wrap = true;
  if (v.border === true) f.border = true;
  return f;
}

/** the look of cell `c,r` in a table's formats */
export const cellFormatAt = (formats: unknown, c: number, r: number): CellFormat => (isRec(formats) ? readCellFormat(formats[`${c},${r}`]) : {});

/** one cell's record with a patch on it; every key the patch doesn't name stays. Null when nothing is left */
export function patchCellRecord(prev: unknown, patch: CellFormatPatch): Record<string, unknown> | null {
  const out: Record<string, unknown> = isRec(prev) ? { ...prev } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || (v as unknown) === false) delete out[k];
    else out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * A table's formats with a patch on every cell in the block (c0..c1, r0..r1, inclusive). Null when no cell keeps a
 * record (the field goes).
 */
export function patchCellFormats(formats: unknown, block: { c0: number; c1: number; r0: number; r1: number }, patch: CellFormatPatch): CellFormats | null {
  const out: CellFormats = {};
  if (isRec(formats)) for (const [k, v] of Object.entries(formats)) if (isRec(v) && k !== "__proto__") out[k] = v;
  for (let c = block.c0; c <= block.c1; c++) {
    for (let r = block.r0; r <= block.r1; r++) {
      const key = `${c},${r}`;
      const next = patchCellRecord(out[key], patch);
      if (next) out[key] = next;
      else delete out[key];
    }
  }
  return Object.keys(out).length ? out : null;
}

/** the table's formats with each of these cells' looks replaced whole (a paste, a fill, the format painter); null: none */
export function placeCellFormats(formats: unknown, cells: Iterable<{ c: number; r: number; format: unknown }>): CellFormats | null {
  const out: CellFormats = isRec(formats) ? ({ ...formats } as CellFormats) : {};
  for (const { c, r, format } of cells) {
    if (isRec(format) && Object.keys(format).length) out[`${c},${r}`] = { ...format };
    else delete out[`${c},${r}`];
  }
  return Object.keys(out).length ? out : null;
}

const EDGE_ORDER = ["t", "l", "b", "r"] as const;
export type CellEdge = (typeof EDGE_ORDER)[number];
export const EDGE_KINDS = ["all", "outline", "top", "bottom", "left", "right", "none"] as const;
export type EdgeKind = (typeof EDGE_KINDS)[number];

/** the sides of cell (c, r) a border put on a block gives it */
export function edgesFor(kind: EdgeKind, block: { c0: number; c1: number; r0: number; r1: number }, c: number, r: number): CellEdge[] {
  if (kind === "all") return [...EDGE_ORDER];
  const on = (k: EdgeKind) => kind === k || kind === "outline";
  const out: CellEdge[] = [];
  if (r === block.r0 && on("top")) out.push("t");
  if (c === block.c0 && on("left")) out.push("l");
  if (r === block.r1 && on("bottom")) out.push("b");
  if (c === block.c1 && on("right")) out.push("r");
  return out;
}

/** a table's formats with a border on a block: added to the sides its cells already have ("none" takes them all off) */
export function borderCellFormats(formats: unknown, block: { c0: number; c1: number; r0: number; r1: number }, kind: EdgeKind): CellFormats | null {
  let out: CellFormats | null = isRec(formats) ? (formats as CellFormats) : null;
  const cells: Array<{ c: number; r: number; format: unknown }> = [];
  for (let c = block.c0; c <= block.c1; c++)
    for (let r = block.r0; r <= block.r1; r++) {
      const add = edgesFor(kind, block, c, r);
      if (!add.length && kind !== "none") continue;
      const had = edgesOf(cellFormatAt(formats, c, r));
      const edges = EDGE_ORDER.filter((e) => kind !== "none" && (had.includes(e) || add.includes(e))).join("");
      cells.push({ c, r, format: patchCellRecord(isRec(formats) ? formats[`${c},${r}`] : undefined, { border: edges === "tlbr" ? true : null, edges: edges && edges !== "tlbr" ? edges : null }) });
    }
  if (cells.length) out = placeCellFormats(formats, cells);
  return out;
}

/** the sides of a cell that are in ink */
export const edgesOf = (f: Pick<CellFormat, "border" | "edges">): string => (f.border ? "tlbr" : (f.edges ?? ""));

/**
 * The formats after a table's rows (or columns) moved, were put in or taken out: `to` says where line `i` went (null:
 * it was taken out), so a cell's look goes where its words went.
 */
export function remapCellFormats(formats: unknown, axis: "row" | "col", to: (i: number) => number | null): CellFormats | null {
  if (!isRec(formats)) return null;
  const out: CellFormats = {};
  for (const [k, v] of Object.entries(formats)) {
    const m = /^(\d+),(\d+)$/.exec(k);
    if (!m || !isRec(v)) continue;
    const c = Number(m[1]);
    const r = Number(m[2]);
    const n = to(axis === "row" ? r : c);
    if (n === null) continue;
    out[axis === "row" ? `${c},${n}` : `${n},${r}`] = v;
  }
  return Object.keys(out).length ? out : null;
}

/** whether every cell in the block has this look (a toggle turns it off then, on otherwise) */
export function blockHas(formats: unknown, block: { c0: number; c1: number; r0: number; r1: number }, key: CellFormatKey, value: unknown = true): boolean {
  for (let c = block.c0; c <= block.c1; c++) for (let r = block.r0; r <= block.r1; r++) if (cellFormatAt(formats, c, r)[key] !== value) return false;
  return true;
}

const DAY_MS = 86_400_000;
/** a spreadsheet's day zero: 1899-12-30, so that 1 is 1899-12-31 and 45 000 is in 2023 */
const EPOCH = Date.UTC(1899, 11, 30);

/**
 * A number as its format shows it. `plain` (or none) is null: the cell shows what it showed before. A date from a
 * day count, or from a value already written as an ISO day.
 */
export function formatCellNumber(value: unknown, num: CellNum | undefined, locale?: string, how: { dp?: number; cur?: string } = {}): string | null {
  const { dp } = how;
  // places asked for with no kind: the number as it is, to that many
  if (dp !== undefined && (!num || num === "plain")) return typeof value === "number" && Number.isFinite(value) ? nf(locale, { useGrouping: false, minimumFractionDigits: dp, maximumFractionDigits: dp }).format(value) : null;
  if (!num || num === "plain") return null;
  if (num === "date") {
    const t = typeof value === "number" ? EPOCH + Math.round(value * DAY_MS) : typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
    if (!Number.isFinite(t)) return null;
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(t);
  }
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() && Number.isFinite(Number(value.replace(/,/g, ""))) ? Number(value.replace(/,/g, "")) : NaN;
  if (!Number.isFinite(n)) return null;
  const places = dp === undefined ? {} : { minimumFractionDigits: dp, maximumFractionDigits: dp };
  if (num === "percent") return nf(locale, { style: "percent", maximumFractionDigits: 2, ...places }).format(n);
  if (num === "currency") return nf(locale, { style: "currency", currency: how.cur ?? "USD", currencyDisplay: "narrowSymbol", ...places }).format(n);
  if (num === "scientific") return nf(locale, { notation: "scientific", maximumFractionDigits: 2, ...places }).format(n);
  if (num === "compact") return nf(locale, { notation: "compact", maximumFractionDigits: 1, ...places }).format(n);
  return nf(locale, { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2, ...places }).format(n);
}

/** number formatters, kept: making one costs far more than using it, and a sheet draws hundreds of cells at a time */
const made = new Map<string, Intl.NumberFormat>();
function nf(locale: string | undefined, o: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale ?? ""}|${JSON.stringify(o)}`;
  let f = made.get(key);
  if (!f) made.set(key, (f = new Intl.NumberFormat(locale, o)));
  return f;
}

/** how a percentage a person typed shows ("12.5%" is kept as written and reads 0.125): as a percentage, to its places */
export function percentLook(typed: string): CellFormat | null {
  const m = /^-?(?:\d[\d,]*(?:\.(\d+))?|\.(\d+))%$/.exec(typed.trim());
  if (!m) return null;
  const dp = Math.min(MAX_DP, (m[1] ?? m[2] ?? "").length);
  return { num: "percent", ...(dp ? { dp } : {}) };
}
