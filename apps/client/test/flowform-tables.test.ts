/**
 * The Beta line's tables are as they were (2026-12-26): their formulas read money as text, and a table covers its size
 * rounded to cells. Foundation's own are in formula.test.ts and section-modes.test.ts.
 */
import "./flowform-line.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { workbook } from "../src/engine/workbook.ts";
import { applyRemote, sectionFlow } from "../src/state/store";

test("on the Beta line money in a cell is text to a formula, and a table's span is rounded", () => {
  workbook.addTable("t1", "Costs", 2, 3);
  workbook.setCell("t1", 0, 0, "$4,200");
  workbook.setCell("t1", 1, 0, "=SUM(A1:A1)");
  workbook.setCell("t1", 1, 1, "=A1*2");
  assert.equal(workbook.getCell("t1", 1, 0)?.value, 0);
  assert.equal(workbook.getCell("t1", 1, 1)?.error, "#VALUE");
  applyRemote({ grid: { cols: [1200], rows: [800] }, sections: { A: { id: "A", name: "A", c0: 0, r0: 0, c1: 0, r1: 0 } }, notes: {}, maps: {}, media: {}, panels: {}, links: {}, flowCarry: null, tables: { t1: { id: "t1", sectionId: "A", name: "Costs", x: 0, y: 0, float: false, bornAt: 1, cols: 3, rows: 3 } } } as never);
  assert.equal(sectionFlow("A").cells.get("t1")!.w, 5);
});
