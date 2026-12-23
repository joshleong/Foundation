/**
 * A table as it was, ready to draw (ReplayView.tsx OldCard): what each cell read then, on the tracks the live table
 * has, so the past and the live card stand on each other line for line. A formula shows what it came to in that
 * document (packages/protocol/src/sheet/boardValues.ts), never in the live sheet.
 */

import * as Y from "yjs";
import { boardWorkbook, cellFormatAt, formatCellNumber, tableCellsOf, type TableDoc } from "@foundation/protocol";
import { formatValue, yearColumns } from "../lib/cellText";
import { COLHEAD_H, colWidthOf, HEADER_H, rowHeightOf, ROWNUM_W } from "../state/store";

/** a sheet of thousands of rows is drawn as far as a card is ever tall */
const MOST = 3_000;

export interface PastCell {
  text: string;
  num: boolean;
  bold: boolean;
  align?: "left" | "center" | "right";
}
export interface PastTable {
  cols: number[];
  rows: number[];
  /** by row, then column; an empty cell is null */
  cells: Array<Array<PastCell | null>>;
}

export function pastTable(doc: Y.Doc, t: TableDoc, room: { w: number; h: number }): PastTable {
  const most = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
  const cols: number[] = [];
  for (let c = 0, x = ROWNUM_W; c < most(t.cols) && c < 60 && x < room.w; c++) x += cols[cols.push(colWidthOf(t, c)) - 1];
  const rows: number[] = [];
  for (let r = 0, y = HEADER_H + COLHEAD_H; r < most(t.rows) && y < room.h && rows.length * cols.length < MOST; r++) y += rows[rows.push(rowHeightOf(t, r)) - 1];
  const sheet = boardWorkbook(doc)?.getTable(t.id)?.cells;
  const raw = sheet ? null : tableCellsOf(doc, t.id);
  const years = yearColumns(sheet ?? []);
  const cells = rows.map((_, r) =>
    cols.map((_, c): PastCell | null => {
      const key = `${c},${r}`;
      const cell = sheet?.get(key);
      if (!cell) return raw?.[key] ? { text: String(raw[key]), num: false, bold: false } : null;
      const f = cellFormatAt(t.cellFormat, c, r);
      const text = cell.error ? cell.error : ((f.num && formatCellNumber(cell.value, f.num)) || formatValue(cell.value, years.has(c)));
      return { text, num: typeof cell.value === "number" && !cell.error, bold: !!f.bold, align: f.align };
    }),
  );
  return { cols, rows, cells };
}
