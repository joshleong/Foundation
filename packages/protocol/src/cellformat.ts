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
 *   - bold, italic   true, or absent
 *   - align          "left" | "center" | "right" (absent: numbers right, words left)
 *   - ink, fill      one of the mark tones (tablecells.ts MARK_TONES), drawn from the data colours' tokens; a colour
 *                    an older tool wrote as a hex is not one, and is left alone
 *   - num            how a number shows: "plain" (as typed), "number" (grouped, two places), "currency", "percent",
 *                    "date" (a day count from 1899-12-30, as a spreadsheet keeps a date)
 *   - wrap           true: the words wrap inside the cell instead of running out of it
 *   - border         true: the cell is boxed in ink
 */

import { MARK_TONES, type MarkTone } from "./tablecells.ts";

export const CELL_ALIGNS = ["left", "center", "right"] as const;
export type CellAlign = (typeof CELL_ALIGNS)[number];
export const CELL_NUMS = ["plain", "number", "currency", "percent", "date"] as const;
export type CellNum = (typeof CELL_NUMS)[number];

export interface CellFormat {
  bold?: true;
  italic?: true;
  align?: CellAlign;
  ink?: MarkTone;
  fill?: MarkTone;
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
  const align = oneOf(v.align, CELL_ALIGNS);
  if (align) f.align = align;
  const ink = oneOf(v.ink, MARK_TONES);
  if (ink) f.ink = ink;
  const fill = oneOf(v.fill, MARK_TONES);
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
export function formatCellNumber(value: unknown, num: CellNum | undefined, locale?: string): string | null {
  if (!num || num === "plain") return null;
  if (num === "date") {
    const t = typeof value === "number" ? EPOCH + Math.round(value * DAY_MS) : typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
    if (!Number.isFinite(t)) return null;
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(t);
  }
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() && Number.isFinite(Number(value.replace(/,/g, ""))) ? Number(value.replace(/,/g, "")) : NaN;
  if (!Number.isFinite(n)) return null;
  if (num === "percent") return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(n);
  if (num === "currency") return new Intl.NumberFormat(locale, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" }).format(n);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
}
