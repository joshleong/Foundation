/** The full-size sheet's own rules: where its cells stand, what the fill handle writes, what a formula names, marks and amounts. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { borderCellFormats, cellFormatAt, compileMarks, edgesOf, formatCellNumber, passesTest, percentLook, readFreeze, readMarks, remapMarks, type CellMark } from "@foundation/protocol";
import { Workbook } from "../src/engine/workbook.ts";
import { boxOf, cardRowH, dataEdge, regionAt, sheetRowH, stepFrom, trackAt, tracksOf } from "../src/sheets/sheetLayout.ts";
import { fillOut, seriesAt } from "../src/sheets/sheetFill.ts";
import { cycleRef, readPlace, refsIn } from "../src/sheets/sheetRefs.ts";

test("the sheet's tracks: the card's widths, its heights less the card's air, hidden rows of no height", () => {
  const k = tracksOf({ colWidths: [null, 200], rowHeights: [60] }, 3, 4, (r) => r === 2);
  assert.deepEqual(k.x, [0, 148, 348, 496]);
  assert.deepEqual(k.y, [0, 48, 76, 76, 104]);
  assert.equal(trackAt(k.y, 76), 3, "a point is never in a hidden row");
  assert.equal(trackAt(k.x, 347), 1);
  assert.deepEqual(boxOf(k, { c0: 1, r0: 0, c1: 2, r1: 1 }), { left: 148, top: 0, width: 348, height: 76 });
  assert.equal(cardRowH(sheetRowH(75)), 75, "a height set here reads back the same on the card");
});

test("the keyboard: over hidden rows and out of merges, Ctrl+arrow to the data's edge, the block round a cell", () => {
  const hid = (r: number) => r === 2;
  assert.deepEqual(stepFrom({ c: 0, r: 1 }, 0, 1, { cols: 3, rows: 5 }, undefined, hid), { c: 0, r: 3 });
  assert.deepEqual(stepFrom({ c: 0, r: 0 }, 1, 0, { cols: 5, rows: 5 }, { c0: 0, c1: 2, r0: 0, r1: 0 }, hid), { c: 3, r: 0 });
  const rows = ["xx..x", "xx..x", ".....", "x...."];
  const f = (c: number, r: number) => rows[r]?.[c] === "x";
  const t = { cols: 5, rows: 4 };
  assert.deepEqual(dataEdge({ c: 0, r: 0 }, 1, 0, t, f), { c: 1, r: 0 });
  assert.deepEqual(dataEdge({ c: 1, r: 0 }, 1, 0, t, f), { c: 4, r: 0 });
  assert.deepEqual(dataEdge({ c: 0, r: 1 }, 0, 1, t, f), { c: 0, r: 3 });
  assert.deepEqual(dataEdge({ c: 1, r: 1 }, 0, 1, t, f), { c: 1, r: 3 }, "nothing further: the table's edge");
  assert.deepEqual(dataEdge({ c: 9, r: 1 }, -1, 0, t, f), { c: 4, r: 1 }, "from past the table, back to what is in it");
  assert.deepEqual(regionAt({ c: 0, r: 0 }, t, f), { c0: 0, r0: 0, c1: 1, r1: 1 });
});

test("the fill handle carries a pattern on", () => {
  assert.equal(seriesAt(["1", "2"], 2), "3");
  assert.equal(seriesAt(["0.1", "0.2"], 2), "0.3");
  assert.equal(seriesAt(["10", "8"], -1), "12");
  assert.equal(seriesAt(["7"], 1), null, "one number repeats");
  assert.equal(seriesAt(["2026-12-30"], 2), "2027-01-01");
  assert.equal(seriesAt(["2026-01-31", "2026-02-28"], 2), "2026-03-31");
  assert.equal(seriesAt(["Mon"], 7), "Mon");
  assert.equal(seriesAt(["november"], 2), "january");
  assert.equal(seriesAt(["Q3"], 2), "Q1");
  assert.equal(seriesAt(["Item 09"], 1), "Item 10");
  assert.equal(seriesAt(["a", "b"], 2), null);
  const raw: Record<string, string> = { "0,0": "1", "0,1": "2", "1,0": "=A1*2", "1,1": "=A2*2" };
  const at = (c: number, r: number) => raw[`${c},${r}`] ?? "";
  const got = fillOut({ c0: 0, r0: 0, c1: 1, r1: 1 }, { c0: 0, r0: 0, c1: 1, r1: 3 }, at);
  assert.deepEqual(got.map((x) => x.raw), ["3", "4", "=A3*2", "=A4*2"]);
  assert.deepEqual(got[0].like, { c: 0, r: 0 });
  assert.deepEqual(fillOut({ c0: 0, r0: 0, c1: 0, r1: 1 }, { c0: 0, r0: 0, c1: 2, r1: 1 }, at).map((x) => x.raw), ["1", "1", "2", "2"]);
});

test("the cells a formula names, and F4", () => {
  const got = refsIn(`=SUM(A1:B2, Parts!$C$3)+A1:B2&"D4"+LOG10(E5)+Parts![Unit 2]`);
  assert.deepEqual(got.map((x) => [x.text, x.table, x.tint]), [["A1:B2", null, 0], ["Parts!$C$3", "Parts", 1], ["A1:B2", null, 0], ["E5", null, 2]]);
  assert.deepEqual(got[0].range, { c0: 0, r0: 0, c1: 1, r1: 1 });
  assert.deepEqual(refsIn("A1"), []);
  let s = { text: "=A1+B2", caret: 3 };
  for (const want of ["=$A$1+B2", "=A$1+B2", "=$A1+B2", "=A1+B2"]) assert.equal((s = cycleRef(s.text, s.caret)!).text, want);
  assert.equal(cycleRef("=1+2", 2), null);
  assert.deepEqual(readPlace("b2:d9", { cols: 9, rows: 20 }), { c0: 1, r0: 1, c1: 3, r1: 8 });
  assert.deepEqual(readPlace("C", { cols: 9, rows: 20 }), { c0: 2, r0: 0, c1: 2, r1: 19 });
  assert.equal(readPlace("Total sales", { cols: 9, rows: 20 }), null);
});

test("conditional formatting: a rule over its cells, bars, scales, and the first tone wins", () => {
  const col = ["Head", 1, 5, 5, 9, null];
  const at = (c: number, r: number) => (c === 0 ? col[r] : null);
  const t = { cols: 2, rows: 6, header: true };
  const on = (test: CellMark["test"]) => {
    const f = compileMarks([{ col: 0, test, tone: "good" }], t, at);
    return col.flatMap((_, r) => (f(0, r)?.tone ? [r] : []));
  };
  assert.deepEqual(on({ op: "top", value: "1" }), [4]);
  assert.deepEqual(on({ op: "bottom", value: "2" }), [1, 2, 3], "a tie counts");
  assert.deepEqual(on({ op: "above" }), [4]);
  assert.deepEqual(on({ op: "duplicate" }), [2, 3]);
  assert.deepEqual(on({ op: "unique" }), [1, 4]);
  assert.deepEqual(on({ op: "between", value: "6", upto: "2" }), [2, 3]);
  const f = compileMarks([{ col: 0, test: { op: "gt", value: "4" }, tone: "bad" }, { col: 0, test: { op: "gt", value: "1" }, tone: "good" }, { col: 0, test: { op: "scale" }, tone: "info" }, { col: 0, test: { op: "bar" }, tone: "teal" }], t, at);
  assert.deepEqual(f(0, 2), { tone: "bad", scale: { tone: "info", at: 0.5 }, bar: { tone: "teal", at: 5 / 9 } });
  assert.equal(f(1, 2), null);
  assert.ok(passesTest({ op: "oneOf", values: ["Done", ""] }, "done"));
  assert.ok(passesTest({ op: "oneOf", values: [""] }, null));
  assert.ok(!passesTest({ op: "without", value: "one" }, "Done"));
});

test("marks are read safely and go with their columns and rows", () => {
  assert.deepEqual(readMarks([{ col: 1, to: 3, r0: 2, r1: 4, test: { op: "bar" }, tone: "teal" }, { col: 1, test: { op: "nonsense" }, tone: "good" }, { col: 2, to: 1, r0: 5, r1: 2, test: { op: "filled" }, tone: "good" }]), [
    { col: 1, to: 3, r0: 2, r1: 4, test: { op: "bar" }, tone: "teal" },
    { col: 2, test: { op: "filled" }, tone: "good" },
  ]);
  const m: CellMark[] = [{ col: 1, to: 3, test: { op: "filled" }, tone: "good" }];
  const span = (x: CellMark[]) => x.map((y) => [y.col, y.to ?? y.col]);
  assert.deepEqual(span(remapMarks(m, "col", 6, 5, (c) => (c < 2 ? c : c + 1))), [[1, 4]], "a column put in among them is covered");
  assert.deepEqual(span(remapMarks(m, "col", 4, 5, (c) => (c < 2 ? c : c === 2 ? null : c - 1))), [[1, 2]]);
  assert.deepEqual(span(remapMarks(m, "col", 5, 5, (c) => [0, 1, 4, 2, 3][c])), [[1, 2], [4, 4]], "one moved out leaves it in two");
  assert.deepEqual(remapMarks([{ col: 0, r0: 2, r1: 3, test: { op: "filled" }, tone: "bad" }], "row", 3, 5, (r) => (r < 2 ? r : r < 4 ? null : r - 2)), []);
});

test("percentages and money as typed, and how a number shows", () => {
  assert.deepEqual(percentLook("12.5%"), { num: "percent", dp: 1 });
  assert.deepEqual(percentLook("-40%"), { num: "percent" });
  for (const s of ["12", "5% off", "%"]) assert.equal(percentLook(s), null, s);
  // money is kept as written; a rule and a filter read its number
  const money = ["$1,200", "€45.50", "$7", 2000];
  const f = compileMarks([{ col: 0, test: { op: "top", value: "1" }, tone: "good" }, { col: 0, test: { op: "gt", value: "1000" }, tone: "bad" }], { cols: 1, rows: 4, header: false }, (_, r) => money[r]);
  assert.deepEqual(money.map((_, r) => f(0, r)?.tone), ["bad", undefined, undefined, "good"]);
  assert.equal(formatCellNumber(1234.5, "currency", "en-US", { dp: 0, cur: "EUR" }), "€1,235");
  assert.equal(formatCellNumber(1234.567, undefined, "en-US", { dp: 1 }), "1234.6");
  assert.equal(formatCellNumber(1234567, "compact", "en-US"), "1.2M");
});

test("borders add to what a cell has, and come off", () => {
  const g = { c0: 0, r0: 0, c1: 1, r1: 1 };
  let f = borderCellFormats(undefined, g, "outline");
  const at = (c: number, r: number) => edgesOf(cellFormatAt(f, c, r));
  assert.deepEqual([at(0, 0), at(1, 0), at(0, 1), at(1, 1)], ["tl", "tr", "lb", "br"]);
  f = borderCellFormats(f, { c0: 0, r0: 0, c1: 0, r1: 0 }, "all");
  assert.equal(cellFormatAt(f, 0, 0).border, true);
  assert.equal(borderCellFormats(f, g, "none"), null);
});

test("many cells at once are worked out once and told once; freezing is read safely", () => {
  const wb = new Workbook();
  wb.addTable("t", "T", 3, 2000);
  wb.setCell("t", 2, 0, "=SUM(A1:A2000)");
  let told = 0;
  wb.subscribe("t", () => told++);
  wb.setCells("t", Array.from({ length: 2000 }, (_, r) => ({ c: 0, r, raw: "1" })));
  assert.equal(wb.getCell("t", 2, 0)?.value, 2000);
  assert.equal(told, 1);
  wb.setCells("t", [{ c: 0, r: 0, raw: "=B1" }, { c: 1, r: 0, raw: "=A1" }]);
  assert.equal(wb.getCell("t", 0, 0)?.error, "#CYCLE");
  assert.deepEqual(readFreeze({ rows: 1, cols: 0 }), { rows: 1, cols: 0 });
  assert.equal(readFreeze({ rows: -1, cols: 0 }), null);
});
