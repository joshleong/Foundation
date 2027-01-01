/**
 * Where everything in the full-size sheet stands (sheets/SheetGrid.tsx draws it): each column's and row's edge, the
 * ones in view, and the next cell the keyboard goes to. Pure, so it is tested on its own (test/sheet-grid.test.ts).
 *
 * The widths and heights are the table's own, shared with its card on the grid (TableDoc.colWidths, rowHeights). A row
 * is shorter here than on the card, by the same amount whatever its height. Past the table's last column and row the
 * sheet goes on, blank: writing in one of those cells makes the table that large.
 */
import type { CellMerge } from "@foundation/protocol";
import type { Pos, Range } from "./sheetOps";

export const COL_W = 148;
export const ROW_H = 28;
/** how much taller a row is on its card than in the sheet (the card's standard row is 40) */
export const ROW_LESS = 12;
export const HEAD_H = 26;
export const NUM_W = 48;
const ROW_LEAST = 20;

export interface Tracks {
  /** the left edge of each column and, last, the right edge of the last one (from the first column's left) */
  x: number[];
  y: number[];
  cols: number;
  rows: number;
}

/** a card row's height as the sheet's, and back */
export const sheetRowH = (cardH: number | null | undefined) => (typeof cardH === "number" ? Math.max(ROW_LEAST, Math.round(cardH) - ROW_LESS) : ROW_H);
export const cardRowH = (sheetH: number) => Math.round(sheetH) + ROW_LESS;

export function tracksOf(t: { colWidths?: (number | null)[]; rowHeights?: (number | null)[] }, cols: number, rows: number, hidden?: (r: number) => boolean): Tracks {
  const x = [0];
  const y = [0];
  for (let c = 0; c < cols; c++) x.push(x[c] + (t.colWidths?.[c] ?? COL_W));
  for (let r = 0; r < rows; r++) y.push(y[r] + (hidden?.(r) ? 0 : sheetRowH(t.rowHeights?.[r])));
  return { x, y, cols, rows };
}

/** which track a point falls in: the last whose start is at or before it (a hidden one, of no height, is never it) */
export function trackAt(edges: readonly number[], at: number): number {
  let lo = 0;
  let hi = edges.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (edges[mid] <= at) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}

/** the tracks a stretch of the sheet touches, with some either side so a scroll shows no gap */
export function tracksIn(edges: readonly number[], from: number, to: number, spare: number): [number, number] {
  return [Math.max(0, trackAt(edges, from) - spare), Math.min(edges.length - 2, trackAt(edges, to) + spare)];
}

export const boxOf = (k: Tracks, g: Range) => ({ left: k.x[g.c0], top: k.y[g.r0], width: k.x[Math.min(k.cols, g.c1 + 1)] - k.x[g.c0], height: k.y[Math.min(k.rows, g.r1 + 1)] - k.y[g.r0] });

/** the next row (or column) in sight from `at`, `by` steps on; it stays where it is when there is none */
export function stepOver(at: number, by: number, count: number, hidden: (i: number) => boolean): number {
  const dir = Math.sign(by);
  let now = at;
  for (let n = Math.abs(by); n > 0; n--) {
    let next = now + dir;
    while (next >= 0 && next < count && hidden(next)) next += dir;
    if (next < 0 || next >= count) break;
    now = next;
  }
  return now;
}

/** from a cell, past a merged block it is in, one step in a direction */
export function stepFrom(p: Pos, dc: number, dr: number, k: { cols: number; rows: number }, merge: CellMerge | undefined, hidden: (r: number) => boolean): Pos {
  const c = dc > 0 ? (merge?.c1 ?? p.c) : dc < 0 ? (merge?.c0 ?? p.c) : p.c;
  const r = dr > 0 ? (merge?.r1 ?? p.r) : dr < 0 ? (merge?.r0 ?? p.r) : p.r;
  return { c: Math.max(0, Math.min(k.cols - 1, c + dc)), r: dr ? stepOver(r, dr, k.rows, hidden) : r };
}

/**
 * Where Ctrl and an arrow goes: to the end of the run of filled cells it is in, or over the empty ones to the next
 * filled cell, or the table's edge, as a spreadsheet does.
 */
export function dataEdge(p: Pos, dc: number, dr: number, t: { cols: number; rows: number }, filled: (c: number, r: number) => boolean): Pos {
  const last = { c: t.cols - 1, r: t.rows - 1 };
  const ok = (q: Pos) => q.c >= 0 && q.r >= 0 && q.c <= last.c && q.r <= last.r;
  const edge: Pos = { c: dc > 0 ? last.c : dc < 0 ? 0 : p.c, r: dr > 0 ? last.r : dr < 0 ? 0 : p.r };
  const on = (q: Pos): Pos => ({ c: q.c + dc, r: q.r + dr });
  // from past the table, back to what is in it
  let q = dc < 0 && p.c > last.c ? { c: last.c, r: p.r } : dr < 0 && p.r > last.r ? { c: p.c, r: last.r } : on(p);
  if (!ok(q)) return ok(p) ? p : { c: Math.max(0, edge.c), r: Math.max(0, edge.r) };
  if (filled(p.c, p.r) && filled(q.c, q.r)) {
    while (ok(on(q)) && filled(on(q).c, on(q).r)) q = on(q);
    return q;
  }
  while (ok(q) && !filled(q.c, q.r)) q = on(q);
  return ok(q) ? q : edge;
}

/** the block of filled cells around a cell, edge to edge (Ctrl+A first picks this, then the whole table) */
export function regionAt(p: Pos, t: { cols: number; rows: number }, filled: (c: number, r: number) => boolean): Range {
  const g: Range = { c0: p.c, r0: p.r, c1: p.c, r1: p.r };
  if (p.c >= t.cols || p.r >= t.rows) return g;
  const row = (r: number) => {
    for (let c = Math.max(0, g.c0 - 1); c <= Math.min(t.cols - 1, g.c1 + 1); c++) if (filled(c, r)) return true;
    return false;
  };
  const col = (c: number) => {
    for (let r = Math.max(0, g.r0 - 1); r <= Math.min(t.rows - 1, g.r1 + 1); r++) if (filled(c, r)) return true;
    return false;
  };
  for (let more = true; more; ) {
    more = false;
    if (g.r0 > 0 && row(g.r0 - 1)) g.r0--, (more = true);
    if (g.r1 < t.rows - 1 && row(g.r1 + 1)) g.r1++, (more = true);
    if (g.c0 > 0 && col(g.c0 - 1)) g.c0--, (more = true);
    if (g.c1 < t.cols - 1 && col(g.c1 + 1)) g.c1++, (more = true);
  }
  return g;
}
