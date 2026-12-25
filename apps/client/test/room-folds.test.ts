/**
 * A section put on a line, tables folded, and the room between sections, in the client's store (2026-12-23).
 * - The press on a line and the + on a section's edge open the same track; `across` is a low band.
 * - A folded table takes its bar's room, no more, in every layout; a peek is this window's own and changes no table.
 * - More room moves sections apart and leaves each its size; the camera's rects and the replay's follow the tracks.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { BAND_PX } from "@foundation/protocol";
import {
  addSectionAdjacent, addSectionOnLine, applyRemote, createTable, FOLDED_TABLE_W, getState, gridSize, HEADER_H, objectPixelSize, objectsInSection, objectWorldRect, peekTable,
  sectionBaseRect, sectionFlow, setGridRoom, setObjectFolded, setSectionMode, setTablesFolded, trackBounds, type Section,
} from "../src/state/store";
import { tableSizeWords } from "../src/components/TableFold";

const sec = (id: string, c0: number, r0: number, c1 = c0, r1 = r0): Section => ({ id, name: id, c0, r0, c1, r1 });
/** A over B on the left, C beside them both */
const lay = () =>
  applyRemote({ grid: { cols: [1000, 800], rows: [700, 600] }, sections: { A: sec("A", 0, 0), B: sec("B", 0, 1), C: sec("C", 1, 0, 1, 1) }, tables: {}, notes: {}, panels: {}, maps: {}, media: {}, links: {} });
const spot = (id: string) => {
  const s = getState().sections[id];
  return [s.c0, s.c1, s.r0, s.r1];
};

test("a press on the line puts a section between the two, and what crosses it grows", () => {
  lay();
  const id = addSectionOnLine({ axis: "row", line: 0, from: 0, to: 0 });
  assert.deepEqual([spot(id), spot("A"), spot("B"), spot("C")], [[0, 0, 1, 1], [0, 0, 0, 0], [0, 0, 2, 2], [1, 1, 0, 2]]);
  assert.deepEqual(getState().grid.rows, [700, 700, 600]);
  assert.equal(getState().activeSectionId, id);
  // the + on A's edge does the same
  lay();
  const by = addSectionAdjacent("A", "below")!;
  assert.deepEqual([spot(by), getState().grid.rows], [[0, 0, 1, 1], [700, 700, 600]]);
});

test("across the line: a low band as far as no section lies over it", () => {
  lay();
  const id = addSectionOnLine({ axis: "row", line: 1, from: 0, to: 0 }, { across: true });
  assert.deepEqual([spot(id), getState().grid.rows], [[0, 1, 2, 2], [700, 600, BAND_PX.row]]);
  lay();
  setGridRoom("open");
  const over = addSectionOnLine({ axis: "row", line: 0, from: 0, to: 0 }, { across: true });
  assert.deepEqual(spot(over), [0, 0, 1, 1], "C lies over the rest of the line");
  assert.equal(sectionBaseRect(getState().grid, getState().sections[over]).h, BAND_PX.row - 40, "as low as in a close grid");
});

test("a folded table takes its bar's room, in Grid, Flow and Free", () => {
  lay();
  const id = createTable("A").id;
  const open = objectPixelSize(getState().tables[id]);
  setTablesFolded("A", true);
  const bar = { w: Math.min(FOLDED_TABLE_W, open.w), h: HEADER_H };
  assert.deepEqual(objectPixelSize(getState().tables[id]), bar);
  for (const mode of ["grid", "flow", "free"] as const) {
    setSectionMode("A", mode);
    const f = sectionFlow("A");
    assert.deepEqual(f.size.get(id) ?? bar, bar, `${mode}: no larger than its bar where the layout sizes it`);
    assert.equal(objectWorldRect(getState().tables[id])!.h, HEADER_H * f.fit * (f.scale.get(id) ?? 1), mode);
  }
  setTablesFolded("A", false);
  assert.equal(getState().tables[id].folded, false);
  assert.match(tableSizeWords({ id: "none", cols: 1, rows: 1 }), /^1 row, 1 column$/);
});

test("a peek opens a folded table in this window and writes nothing", () => {
  lay();
  const id = createTable("A").id;
  setObjectFolded(id, true);
  const kept = getState().tables[id];
  peekTable(id, true);
  assert.equal(getState().tables[id], kept, "the table itself is untouched");
  const seen = objectsInSection("A").find((o) => o.id === id)!;
  assert.equal(seen.folded, false);
  assert.equal(objectsInSection("A").find((o) => o.id === id), seen, "the same object each time, so nothing redraws for it");
  assert.ok(objectWorldRect(kept)!.h > HEADER_H);
  peekTable(id, false);
  assert.equal(objectsInSection("A").find((o) => o.id === id), kept);
});

test("more room moves sections apart and leaves each its size", () => {
  lay();
  const size = (id: string) => {
    const r = sectionBaseRect(getState().grid, getState().sections[id]);
    return [r.w, r.h];
  };
  const was = getState().grid;
  const [a, b] = [size("A"), size("B")];
  setGridRoom("wide");
  assert.deepEqual([size("A"), size("B")], [a, b]);
  const gap = (g = getState()) => sectionBaseRect(g.grid, g.sections.B).y - (sectionBaseRect(g.grid, g.sections.A).y + sectionBaseRect(g.grid, g.sections.A).h);
  assert.equal(gap(), 192);
  assert.equal(gridSize(getState().grid).w, 1800 + 2 * 152);
  assert.deepEqual(trackBounds("col"), [420 + 152, 2600 + 152]);
  setGridRoom("close");
  assert.deepEqual(getState().grid, was);
  assert.equal(gap(), 40);
});
