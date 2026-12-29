/**
 * A table as a spreadsheet (2026-12-09, Josh: "fully flesh out the features of a spreadsheet in here"): sorting and
 * moving rows and columns with their formulas, a column's filter and marks (tablecells.ts CellTest), the header row,
 * the menu's tiles, and the functions added after formula.js.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareForSort, looksLikeHeader, passesTest } from "@foundation/protocol";
import {
  applyRemote,
  createTable,
  deleteTableCols,
  getState,
  hasHeaderRow,
  insertTableCols,
  moveTableCols,
  moveTableRows,
  resizeTable,
  setColumnFilter,
  setColumnMarks,
  setColumnType,
  setTableHeaderRow,
  sortTableRows,
  visibleRows,
  type Section,
} from "../src/state/store";
import { workbook } from "../src/engine/workbook";
import { menuLines } from "../src/components/menuLayout";
import { Workbook } from "../src/engine/workbook.ts";

const sec = (id: string): Section => ({ id, name: id, c0: 0, r0: 0, c1: 0, r1: 0 });
applyRemote({ grid: { cols: [1560], rows: [1160] }, sections: { S: sec("S") }, allSections: { S: sec("S") }, notes: {}, tables: {}, maps: {}, media: {}, panels: {}, links: {} });

/** a fresh table holding `rows` (row 1 first) */
function tableOf(rows: string[][]) {
  const t = createTable("S", 0, 0, { quiet: true });
  resizeTable(t.id, Math.max(...rows.map((r) => r.length)), rows.length);
  rows.forEach((row, r) => row.forEach((raw, c) => workbook.setCell(t.id, c, r, raw)));
  return t.id;
}
const column = (id: string, c: number) => Array.from({ length: getState().tables[id].rows }, (_, r) => workbook.getCell(id, c, r)?.raw ?? "");
const shown = (id: string, c: number, r: number) => workbook.getCell(id, c, r)?.value;

test("a test reads numbers as numbers and words without regard to case", () => {
  assert.equal(passesTest({ op: "gt", value: "10" }, "12"), true);
  assert.equal(passesTest({ op: "gt", value: "10" }, "9"), false);
  assert.equal(passesTest({ op: "gt", value: "10" }, 100), true, "100 is more than 10, though it sorts first as words");
  assert.equal(passesTest({ op: "contains", value: "HUB" }, "Fan hub"), true);
  assert.equal(passesTest({ op: "is", value: "done" }, "Done"), true);
  assert.equal(passesTest({ op: "is", value: "1,200" }, 1200), true);
  assert.equal(passesTest({ op: "isNot", value: "done" }, "open"), true);
  assert.equal(passesTest({ op: "empty" }, ""), true);
  assert.equal(passesTest({ op: "filled" }, "x"), true);
  assert.equal(passesTest({ op: "ticked" }, "TRUE"), true);
  assert.equal(passesTest({ op: "unticked" }, ""), true);
  assert.equal(passesTest({ op: "lte", value: "b" }, "apple"), true);
});

test("a first row is a header when it is words, and not when it holds numbers", () => {
  assert.equal(looksLikeHeader(["Part", "Qty", ""]), true);
  assert.equal(looksLikeHeader(["324", "234"]), false);
  assert.equal(looksLikeHeader(["", ""]), false);
  assert.equal(looksLikeHeader(["Done", "TRUE"]), false);
});

test("a sort puts numbers in order, words after them, and empty cells last", () => {
  const xs = ["pear", "", "10", "apple", "9", "Banana"].sort(compareForSort);
  assert.deepEqual(xs, ["9", "10", "apple", "Banana", "pear", ""]);
});

test("sorting keeps a header in place, carries each row's cells, and moves formulas with their row", () => {
  const id = tableOf([
    ["Part", "Qty", "Twice"],
    ["Hinge", "10", "=B2*2"],
    ["Bracket", "4", "=B3*2"],
    ["Panel", "", "=B4*2"],
    ["Screw", "200", "=B5*2"],
  ]);
  assert.equal(hasHeaderRow(getState().tables[id]), true);
  sortTableRows(id, 1, "asc");
  assert.deepEqual(column(id, 0), ["Part", "Bracket", "Hinge", "Screw", "Panel"]);
  assert.deepEqual(column(id, 2), ["Twice", "=B2*2", "=B3*2", "=B4*2", "=B5*2"]);
  assert.deepEqual([1, 2, 3, 4].map((r) => shown(id, 2, r)), [8, 20, 400, 0]);
  sortTableRows(id, 1, "desc");
  assert.deepEqual(column(id, 0), ["Part", "Screw", "Hinge", "Bracket", "Panel"], "empty last either way");
});

test("a table of numbers sorts every row, unless a person says row 1 is the header", () => {
  const id = tableOf([["324", "234"], ["234", "234"], ["", ""], ["99", "234"]]);
  assert.equal(hasHeaderRow(getState().tables[id]), false);
  sortTableRows(id, 0, "asc");
  assert.deepEqual(column(id, 0), ["99", "234", "324", ""]);
  setTableHeaderRow(id, true);
  sortTableRows(id, 0, "desc");
  assert.deepEqual(column(id, 0), ["99", "324", "234", ""]);
});

test("rows and columns move with their cells; a column's type, filter and marks go with it", () => {
  const id = tableOf([
    ["A", "B", "C"],
    ["1", "2", "3"],
    ["4", "5", "6"],
  ]);
  moveTableRows(id, 2, 1, 1);
  assert.deepEqual(column(id, 0), ["A", "4", "1"]);
  setColumnType(id, 0, "number");
  setColumnFilter(id, 0, { op: "filled" });
  setColumnMarks(id, 0, [{ test: { op: "gt", value: "2" }, tone: "good" }]);
  moveTableCols(id, 0, 1, 2);
  assert.deepEqual(column(id, 2), ["A", "4", "1"]);
  const t = getState().tables[id];
  assert.deepEqual(t.colTypes, [null, null, "number"]);
  assert.deepEqual(t.filters, [null, null, { op: "filled" }]);
  assert.deepEqual(t.marks?.map((m) => m.col), [2]);
  insertTableCols(id, 0);
  assert.equal(getState().tables[id].marks?.[0].col, 3, "an inserted column pushes them along");
  deleteTableCols(id, 3);
  const after = getState().tables[id];
  assert.equal(after.colTypes, undefined);
  assert.equal(after.filters, undefined);
  assert.equal(after.marks, undefined, "a deleted column takes its type, filter and marks with it");
});

test("a filter hides the rows that fail it, never the header, and removes nothing", () => {
  const id = tableOf([
    ["Part", "Status"],
    ["Hinge", "open"],
    ["Bracket", "done"],
    ["Panel", "open"],
  ]);
  setColumnFilter(id, 1, { op: "is", value: "open" });
  assert.deepEqual(visibleRows(getState().tables[id]), [0, 1, 3]);
  assert.equal(getState().tables[id].rows, 4);
  assert.equal(workbook.getCell(id, 0, 2)?.raw, "Bracket");
  setColumnFilter(id, 1, null);
  assert.deepEqual(visibleRows(getState().tables[id]), [0, 1, 2, 3]);
  assert.equal(getState().tables[id].filters, undefined);
});

test("tiles go two to a line for the arrow keys", () => {
  const lines = menuLines([
    { heading: "Holds" },
    { tiles: "t", label: "1" },
    { tiles: "t", label: "2" },
    { tiles: "t", label: "3" },
    { label: "after" },
  ]).map((l) => l.map((i) => i.label));
  assert.deepEqual(lines, [["1", "2"], ["3"], ["after"]]);
});

test("the functions added after formula.js", () => {
  const wb = new Workbook();
  wb.addTable("p", "Parts", 3, 6);
  [
    ["Part", "Qty", "Status"],
    ["Hinge", "10", "open"],
    ["Bracket", "4", "done"],
    ["Panel", "2", "open"],
    ["Screw", "200", "done"],
  ].forEach((row, r) => row.forEach((raw, c) => wb.setCell("p", c, r, raw)));
  wb.addTable("s", "Sums", 1, 60);
  let at = 0;
  const calc = (f: string) => {
    const r = at++;
    wb.setCell("s", 0, r, f);
    const cell = wb.getCell("s", 0, r);
    return cell?.error ?? cell?.value;
  };
  assert.equal(calc('=SUMIFS(Parts!B2:B5, Parts!C2:C5, "open")'), 12);
  assert.equal(calc('=COUNTIFS(Parts!C2:C5, "done", Parts!B2:B5, ">5")'), 1);
  assert.equal(calc('=AVERAGEIFS(Parts!B2:B5, Parts!C2:C5, "done")'), 102);
  assert.equal(calc('=MAXIFS(Parts!B2:B5, Parts!C2:C5, "open")'), 10);
  assert.equal(calc("=LARGE(Parts!B2:B5, 2)"), 10);
  assert.equal(calc("=SMALL(Parts!B2:B5, 1)"), 2);
  assert.equal(calc("=RANK(10, Parts!B2:B5)"), 2);
  assert.equal(calc("=MEDIAN(1,2,3,4)"), 2.5);
  assert.equal(calc("=PERCENTILE(Parts!B2:B5, 0.5)"), 7);
  assert.equal(calc("=TRUNC(3.789, 1)"), 3.7);
  assert.equal(calc("=MROUND(17, 5)"), 15);
  assert.equal(calc("=QUOTIENT(17, 5)"), 3);
  assert.equal(calc("=GCD(12, 18)"), 6);
  assert.equal(calc("=LCM(4, 6)"), 12);
  assert.equal(calc("=FACT(5)"), 120);
  assert.equal(calc("=COMBIN(5, 2)"), 10);
  assert.equal(calc('=PROPER("fan HUB cover")'), "Fan Hub Cover");
  assert.equal(calc('=REPT("ab", 3)'), "ababab");
  assert.equal(calc('=SEARCH("h*e", "The Hinge")'), 2);
  assert.equal(calc('=REPLACE("Hinge", 1, 1, "Fr")'), "Fringe");
  assert.equal(calc('=SPLIT("a-b-c", "-", 2)'), "b");
  assert.equal(calc("=ISERROR(1/0)"), "TRUE", "a cell shows a truth as TRUE");
  assert.equal(calc('=SWITCH("b", "a", 1, "b", 2, 0)'), 2);
  assert.equal(calc('=CHOOSE(2, "x", "y", "z")'), "y");
  assert.equal(calc("=ROWS(Parts!A1:C5)"), 5);
  assert.equal(calc('=WEEKDAY("2026-12-09")'), 4, "a Wednesday");
  assert.equal(calc('=EOMONTH("2026-02-10", 0)'), "2026-02-28");
  assert.equal(calc('=WORKDAY("2026-12-11", 1)'), "2026-12-14", "Friday plus one working day is Monday");
  assert.equal(calc('=NETWORKDAYS("2026-12-07", "2026-12-13")'), 5);
  assert.equal(calc('=DATEDIF("2026-01-15", "2026-12-09", "M")'), 10);
  assert.equal(Math.round((calc("=PMT(0.05/12, 60, 10000)") as number) * 100) / 100, -188.71);
  assert.equal(Math.round(calc("=NPV(0.1, 100, 100)") as number), 174);
  assert.equal(calc("=STDEV.S(2, 4, 4, 4, 5, 5, 7, 9)") !== "#NAME", true);
});

test("arithmetic and comparisons over ranges go cell by cell inside a function", () => {
  const wb = new Workbook();
  wb.addTable("p", "Parts", 3, 5);
  [
    ["Status", "Qty", "Cost"],
    ["Open", "4", "10"],
    ["Done", "9", "2"],
    ["open", "6", "0.5"],
    ["", "", ""],
  ].forEach((row, r) => row.forEach((raw, c) => wb.setCell("p", c, r, raw)));
  wb.addTable("s", "Sums", 1, 60);
  let at = 0;
  const calc = (f: string) => {
    const r = at++;
    wb.setCell("s", 0, r, f);
    const cell = wb.getCell("s", 0, r);
    return cell?.error ?? cell?.value;
  };
  assert.equal(calc('=SUMPRODUCT((Parts!A2:A5="Open")*(Parts!B2:B5))'), 10);
  assert.equal(calc('=SUMPRODUCT((Parts!A2:A5="Open")*(Parts!B2:B5>5))'), 1, "two conditions");
  assert.equal(calc('=SUMPRODUCT(--(Parts!A2:A5="Open"), Parts!B2:B5, Parts!C2:C5)'), 43);
  assert.equal(calc('=SUMPRODUCT(Parts!A2:A5="Open")'), 0, "true and false alone are not numbers, as in Excel");
  assert.equal(calc("=SUM(Parts!B2:B4*Parts!C2:C4)"), 61);
  assert.equal(calc("=SUM(Parts!Qty*Parts!Cost)"), 61, "named columns");
  assert.equal(calc("=MAX(Parts!B2:B4*2)"), 18, "one value with every cell");
  assert.equal(calc("=SUM(Parts!B2:C4*Parts!B2:B4)"), 16 + 81 + 36 + 40 + 18 + 3, "one column across a block");
  assert.equal(calc("=SUM(Parts!B2:B4*Parts!C2:C3)"), "#VALUE", "different sizes");
  assert.equal(calc("=SUM(1/Parts!B2:B5)"), "#DIV/0", "a blank is zero");
  assert.equal(calc("=Parts!B2:B4*2"), "#VALUE", "a block has no single value in a cell");
  // a cell it reads changes: it follows
  wb.setCell("p", 0, 2, "Open");
  assert.equal(wb.getCell("s", 0, 0)?.value, 19);
});
