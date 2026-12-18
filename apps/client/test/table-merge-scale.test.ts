/**
 * A table as a spreadsheet, 2026-12-14 (Josh: "Resizing the table should resize the whole table, not reveal more
 * columns and rows or empty space"; "I'd like the ability to merge rows and have traditional spreadsheet functions,
 * and the right coordinate system to back that up for references"): $ references that hold when a formula is copied,
 * ROW, COLUMN and ADDRESS, merged cells and how they move with the table, and a pulled corner that scales every
 * column and row.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { growToMerges, mergeAt, readMerges, shiftMerges } from "@foundation/protocol";
import {
  applyRemote,
  createTable,
  deleteTableRows,
  getState,
  insertTableCols,
  insertTableRows,
  mergeTableCells,
  moveTableRows,
  resizeTable,
  scaleTable,
  setRowHeight,
  sortTableRows,
  standardTableSize,
  tablePixelSize,
  tableTracks,
  unmergeTableCells,
  CELL_W,
  CELL_H,
  type Section,
} from "../src/state/store";
import { workbook, Workbook } from "../src/engine/workbook";
import { parseFormula, serializeAst } from "../src/engine/formula";
import { shiftRaw } from "../src/sheets/sheetOps";

const sec = (id: string): Section => ({ id, name: id, c0: 0, r0: 0, c1: 0, r1: 0 });
applyRemote({ grid: { cols: [1560], rows: [1160] }, sections: { S: sec("S") }, allSections: { S: sec("S") }, notes: {}, tables: {}, maps: {}, media: {}, panels: {}, links: {} });

function tableOf(rows: string[][]) {
  const t = createTable("S", 0, 0, { quiet: true });
  resizeTable(t.id, Math.max(...rows.map((r) => r.length)), rows.length);
  rows.forEach((row, r) => row.forEach((raw, c) => workbook.setCell(t.id, c, r, raw)));
  return t.id;
}
const raw = (id: string, c: number, r: number) => workbook.getCell(id, c, r)?.raw ?? "";

// ---------- the coordinate system ----------

test("a $ holds a column or a row: it is read, written back as typed, and kept when the formula is copied", () => {
  for (const f of ["$A$1", "A$1", "$A1", "SUM($A$1:B$3)", "Parts!$B2*2"]) assert.equal(serializeAst(parseFormula(f)), f);
  assert.equal(shiftRaw("=$A$1+A1", 1, 1), "=$A$1+B2");
  assert.equal(shiftRaw("=A$1*$B2", 2, 3), "=C$1*$B5");
  // a running total: the top of the range stays, its foot moves with the row
  assert.equal(shiftRaw("=SUM(A$1:A1)", 0, 1), "=SUM(A$1:A2)");
  assert.equal(shiftRaw("=SUM(A$1:A3)", 0, -2), "=SUM(A$1:A1)");
  // filled up past the held corner: the corners swap and each keeps its mark
  assert.equal(shiftRaw("=SUM(A$3:A4)", 0, -3), "=SUM(A1:A$3)");
});

test("a $ reference reads the same cell as a plain one, and a structural edit still moves it", () => {
  const wb = new Workbook();
  wb.addTable("t", "T", 3, 4);
  wb.setCell("t", 0, 0, "5");
  wb.setCell("t", 1, 0, "=$A$1*2");
  assert.equal(wb.getCell("t", 1, 0)?.value, 10);
  wb.insertRows("t", 0, 1);
  assert.equal(wb.getCell("t", 1, 1)?.raw, "=$A$2*2", "a row put in above moves what it points at, $ or not");
  assert.equal(wb.getCell("t", 1, 1)?.value, 10);
});

test("ROW, COLUMN and ADDRESS say where a cell is", () => {
  const wb = new Workbook();
  wb.addTable("t", "T", 4, 6);
  wb.setCell("t", 2, 4, "=ROW()");
  wb.setCell("t", 2, 5, "=COLUMN()");
  wb.setCell("t", 0, 0, "=ROW(B7)+COLUMN(D1)");
  wb.setCell("t", 1, 0, '=ADDRESS(3, 2)&" "&ADDRESS(3, 2, 4)&" "&ADDRESS(3, 28, 2)');
  assert.equal(wb.getCell("t", 2, 4)?.value, 5);
  assert.equal(wb.getCell("t", 2, 5)?.value, 3);
  assert.equal(wb.getCell("t", 0, 0)?.value, 11);
  assert.equal(wb.getCell("t", 1, 0)?.value, "$B$3 B3 AB$3");
});

// ---------- merged cells ----------

test("merges are read safely: bad, single-cell and overlapping ones are dropped, corners put in order", () => {
  assert.deepEqual(readMerges([{ c0: 2, r0: 3, c1: 0, r1: 1 }, { c0: 1, r0: 1, c1: 1, r1: 1 }, { c0: 1, r0: 2, c1: 3, r1: 2 }, "x", { c0: -1, r0: 0, c1: 1, r1: 1 }]), [{ c0: 0, r0: 1, c1: 2, r1: 3 }]);
  assert.deepEqual(readMerges(undefined), []);
});

test("a pick grows to take in every merge it touches", () => {
  const merges = [{ c0: 1, r0: 1, c1: 1, r1: 3 }, { c0: 0, r0: 3, c1: 0, r1: 4 }];
  assert.deepEqual(growToMerges({ c0: 1, r0: 0, c1: 2, r1: 1 }, merges), { c0: 1, r0: 0, c1: 2, r1: 3 });
  assert.deepEqual(growToMerges({ c0: 0, r0: 1, c1: 1, r1: 1 }, merges), { c0: 0, r0: 1, c1: 1, r1: 4 }, "the second merge is touched once the first is in");
  assert.equal(mergeAt(merges, 1, 3)?.r0, 1);
  assert.equal(mergeAt(merges, 0, 0), undefined);
});

test("merges move, grow and shrink with rows put in and taken out", () => {
  const m = [{ c0: 0, r0: 2, c1: 1, r1: 5 }];
  assert.deepEqual(shiftMerges(m, "row", 0, 2), [{ c0: 0, r0: 4, c1: 1, r1: 7 }]);
  assert.deepEqual(shiftMerges(m, "row", 3, 1), [{ c0: 0, r0: 2, c1: 1, r1: 6 }]);
  assert.deepEqual(shiftMerges(m, "row", 6, 1), m);
  assert.deepEqual(shiftMerges(m, "row", 3, -2), [{ c0: 0, r0: 2, c1: 1, r1: 3 }]);
  assert.deepEqual(shiftMerges(m, "row", 1, -2), [{ c0: 0, r0: 1, c1: 1, r1: 3 }]);
  assert.deepEqual(shiftMerges(m, "row", 2, -4), [], "all of its rows went");
  assert.deepEqual(shiftMerges([{ c0: 0, r0: 2, c1: 0, r1: 3 }], "row", 3, -1), [], "one cell left is no merge");
  assert.deepEqual(shiftMerges(m, "col", 1, 1), [{ c0: 0, r0: 2, c1: 2, r1: 5 }]);
});

test("merging keeps the top-left cell's words, empties the rest, and comes apart again", () => {
  const id = tableOf([
    ["Part", "Qty", "Note"],
    ["Hub", "4", "a"],
    ["Hub", "6", "b"],
    ["Fan", "1", "c"],
  ]);
  assert.equal(mergeTableCells(id, { c0: 0, r0: 1, c1: 0, r1: 2 }), 1);
  assert.deepEqual(readMerges(getState().tables[id].merges), [{ c0: 0, r0: 1, c1: 0, r1: 2 }]);
  assert.equal(raw(id, 0, 1), "Hub");
  assert.equal(raw(id, 0, 2), "", "the cell under it is emptied, as a spreadsheet does");
  // rows merged column by column: one merge per column
  mergeTableCells(id, { c0: 1, r0: 1, c1: 2, r1: 2 }, "rows");
  assert.equal(readMerges(getState().tables[id].merges).length, 3);
  assert.equal(raw(id, 2, 1), "a");
  assert.equal(raw(id, 2, 2), "");
  unmergeTableCells(id, { c0: 2, r0: 2, c1: 2, r1: 2 });
  assert.equal(readMerges(getState().tables[id].merges).length, 2);
  // a row put in above moves them; one put in through a merge stretches it
  insertTableRows(id, 0, 1);
  assert.deepEqual(readMerges(getState().tables[id].merges)[0], { c0: 0, r0: 2, c1: 0, r1: 3 });
  insertTableRows(id, 3, 1);
  assert.deepEqual(readMerges(getState().tables[id].merges)[0], { c0: 0, r0: 2, c1: 0, r1: 4 });
  insertTableCols(id, 0, 1);
  assert.deepEqual(readMerges(getState().tables[id].merges)[0], { c0: 1, r0: 2, c1: 1, r1: 4 });
});

test("a sort or a move that would pull a merge down several rows apart is refused; one along a row goes with it", () => {
  const id = tableOf([
    ["Part", "Qty"],
    ["b", "2"],
    ["a", "1"],
    ["c", "3"],
  ]);
  mergeTableCells(id, { c0: 0, r0: 1, c1: 1, r1: 1 });
  assert.equal(sortTableRows(id, 0, "asc"), true);
  assert.deepEqual(readMerges(getState().tables[id].merges), [{ c0: 0, r0: 2, c1: 1, r1: 2 }], "the merge along row 2 moved to row 3 with its words");
  assert.equal(raw(id, 0, 2), "b");
  mergeTableCells(id, { c0: 0, r0: 1, c1: 0, r1: 1 + 0 }); // one cell: nothing
  const id2 = tableOf([["a"], ["b"], ["c"], ["d"]]);
  mergeTableCells(id2, { c0: 0, r0: 1, c1: 0, r1: 2 });
  assert.equal(moveTableRows(id2, 0, 1, 3), false);
  assert.equal(raw(id2, 0, 0), "a", "nothing moved");
  assert.equal(moveTableRows(id2, 3, 1, 3), true);
});

test("rows taken out take their heights with them", () => {
  const id = tableOf([["a"], ["b"], ["c"]]);
  setRowHeight(id, 2, 90);
  deleteTableRows(id, 0, 1);
  assert.deepEqual(getState().tables[id].rowHeights, [null, 90]);
  insertTableRows(id, 0, 2);
  assert.deepEqual(getState().tables[id].rowHeights, [null, null, null, 90]);
});

// ---------- a pulled corner scales the whole table ----------

test("a pulled corner scales every column and row by the same share: the card is always its cells", () => {
  const id = tableOf([
    ["a", "b"],
    ["c", "d"],
  ]);
  const t0 = getState().tables[id];
  const from = tableTracks(t0);
  const size0 = tablePixelSize(t0);
  assert.deepEqual(from, { cols: [CELL_W, CELL_W], rows: [CELL_H, CELL_H] });
  // twice as wide in its cells, half again as tall
  const w = size0.w + 2 * CELL_W;
  const h = size0.h + CELL_H;
  scaleTable(id, from, w, h);
  const t1 = getState().tables[id];
  assert.deepEqual(t1.colWidths, [CELL_W * 2, CELL_W * 2]);
  assert.deepEqual(t1.rowHeights, [CELL_H * 1.5, CELL_H * 1.5]);
  assert.deepEqual(tablePixelSize(t1), { w, h }, "nothing hidden and nothing blank: the card is its cells");
  assert.equal(t1.w, undefined);
  // shrunk past the smallest a column may be: each stops at its bound
  scaleTable(id, from, 0, 0);
  assert.ok(getState().tables[id].colWidths!.every((x) => x !== null && x >= 56));
  // back to the standard sizes
  standardTableSize(id);
  assert.equal(getState().tables[id].colWidths, undefined);
  assert.equal(getState().tables[id].rowHeights, undefined);
});

test("a table an older build sized by its corner is drawn as large as its cells", () => {
  const id = tableOf([["a"]]);
  const t = { ...getState().tables[id], w: 900, h: 700 };
  assert.notDeepEqual(tablePixelSize(t), { w: 900, h: 700 });
});
