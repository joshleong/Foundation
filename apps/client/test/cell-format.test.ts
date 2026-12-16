/**
 * A table cell's look (protocol cellformat.ts; 2026-12-15, Josh: "top level formatting options … as well as the
 * tables"). Read safely from what a peer, an older build or Flowform's migration wrote; a write keeps the keys it
 * doesn't know; a block is patched cell by cell; a look goes where its words go when rows or columns move; numbers
 * show as their format says.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { blockHas, cellFormatAt, formatCellNumber, patchCellFormats, readCellFormat, remapCellFormats } from "@foundation/protocol";

test("a cell's look is read key by key; what isn't a value it knows is not there", () => {
  assert.deepEqual(readCellFormat({ bold: true, italic: "yes", align: "center", ink: "bad", fill: "#ff0000", num: "percent", wrap: true, border: 1 }), {
    bold: true,
    align: "center",
    ink: "bad",
    num: "percent",
    wrap: true,
  });
  assert.deepEqual(readCellFormat(null), {});
  assert.deepEqual(readCellFormat(["bold"]), {});
  assert.deepEqual(cellFormatAt(undefined, 0, 0), {});
});

test("a patch goes on every cell of the block, keeps what an older tool wrote there, and takes a look off with null", () => {
  const was = { "0,0": { bold: true, fontFamily: "Inter" } };
  const next = patchCellFormats(was, { c0: 0, c1: 1, r0: 0, r1: 1 }, { italic: true, fill: "info" })!;
  assert.deepEqual(Object.keys(next).sort(), ["0,0", "0,1", "1,0", "1,1"]);
  assert.deepEqual(next["0,0"], { bold: true, fontFamily: "Inter", italic: true, fill: "info" });
  assert.deepEqual(next["1,1"], { italic: true, fill: "info" });
  assert.equal(blockHas(next, { c0: 0, c1: 1, r0: 0, r1: 1 }, "italic"), true);
  assert.equal(blockHas(next, { c0: 0, c1: 1, r0: 0, r1: 1 }, "bold"), false);
  const off = patchCellFormats(next, { c0: 0, c1: 1, r0: 0, r1: 1 }, { italic: null, fill: null })!;
  // a cell left with nothing goes; the other keeps its own keys
  assert.deepEqual(off, { "0,0": { bold: true, fontFamily: "Inter" } });
  assert.equal(patchCellFormats(off, { c0: 0, c1: 0, r0: 0, r1: 0 }, { bold: null, fontFamily: null } as never), null);
  // never the object's prototype
  assert.equal(Object.prototype.hasOwnProperty.call(patchCellFormats({ __proto__: { bold: true } } as never, { c0: 0, c1: 0, r0: 0, r1: 0 }, {}) ?? {}, "__proto__"), false);
});

test("a look goes where its words go: rows sorted, a column taken out", () => {
  const f = { "0,1": { bold: true }, "2,3": { ink: "good" } };
  // rows 1 and 3 swap
  assert.deepEqual(remapCellFormats(f, "row", (r) => (r === 1 ? 3 : r === 3 ? 1 : r)), { "0,3": { bold: true }, "2,1": { ink: "good" } });
  // column 2 is taken out: its looks go with it
  assert.deepEqual(remapCellFormats(f, "col", (c) => (c === 2 ? null : c)), { "0,1": { bold: true } });
  assert.equal(remapCellFormats(undefined, "col", (c) => c), null);
});

test("numbers show as their format says; plain, and what isn't a number, show as before", () => {
  assert.equal(formatCellNumber(1234.5, "number", "en-US"), "1,234.50");
  assert.equal(formatCellNumber(12, "number", "en-US"), "12");
  assert.equal(formatCellNumber(1234.5, "currency", "en-US"), "$1,234.50");
  assert.equal(formatCellNumber(0.125, "percent", "en-US"), "12.5%");
  assert.equal(formatCellNumber("1,200", "number", "en-US"), "1,200");
  assert.equal(formatCellNumber(46371, "date", "en-GB"), "15 Dec 2026");
  assert.equal(formatCellNumber("2026-12-15", "date", "en-GB"), "15 Dec 2026");
  assert.equal(formatCellNumber(1234.5, "plain"), null);
  assert.equal(formatCellNumber("Ada", "currency"), null);
  assert.equal(formatCellNumber(5, undefined), null);
});
