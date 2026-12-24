/**
 * A section played back is drawn in its mode (SPEC §0.78; plan card replay-section-modes): the replay lays the saved
 * cards out with the live grid's own function (store.recordedSectionFlow), so a Grid section stands by its cells, a
 * Free one by each card's own place and a Flow one in its order, and none of it is read from the grid as it is now.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { applyRemote, getState, recordedSectionFlow, sectionBaseRect, sectionFlow, type AnyObject, type NoteMeta, type Section } from "../src/state/store";

const GRID = { cols: [1400, 1400, 1400], rows: [900] };
const section = (id: string, c: number, mode?: "flow" | "free"): Section =>
  ({ id, name: id, c0: c, r0: 0, c1: c, r1: 0, ...(mode ? { mode } : {}) }) as Section;
const note = (id: string, sectionId: string, more: Partial<NoteMeta>): NoteMeta =>
  ({ id, sectionId, name: id, x: 0, y: 0, float: false, bornAt: 1, w: 300, h: 200, text: "", ...more });

const SECTIONS = { G: section("G", 0), F: section("F", 1, "free"), W: section("W", 2, "flow") };
/** the cards as they are now: the replay must not read these */
const NOW = [
  note("g1", "G", { cell: { c: 0, r: 0 } }), note("g2", "G", { cell: { c: 3, r: 0 }, bornAt: 2 }),
  note("f1", "F", { x: 40, y: 30, float: true }), note("f2", "F", { x: 520, y: 260, float: true, bornAt: 2 }),
  note("w1", "W", {}), note("w2", "W", { bornAt: 2 }),
];
applyRemote({
  grid: GRID, sections: SECTIONS, notes: Object.fromEntries(NOW.map((n) => [n.id, n])),
  panels: {}, tables: {}, maps: {}, media: {}, links: {},
});

const past = (sec: Section, cards: NoteMeta[]) => recordedSectionFlow(sec, sectionBaseRect(GRID, sec), cards as AnyObject[]);
const here = (id: string) => NOW.filter((n) => n.sectionId === id);

for (const id of ["G", "F", "W"] as const) {
  test(`the saved cards of a ${SECTIONS[id].mode ?? "grid"} section stand where the live grid puts the same cards`, () => {
    const live = sectionFlow(id);
    const then = past(getState().sections[id], here(id));
    assert.deepEqual([...then.pos], [...live.pos]);
    assert.equal(then.fit, live.fit);
  });
}

test("a Grid section played back stands by the cells its cards had then, not the ones they have now", () => {
  const sec = getState().sections.G;
  const before = past(sec, [note("g1", "G", { cell: { c: 0, r: 0 } }), note("g2", "G", { cell: { c: 3, r: 0 }, bornAt: 2 })]);
  const after = past(sec, [note("g1", "G", { cell: { c: 6, r: 0 } }), note("g2", "G", { cell: { c: 3, r: 0 }, bornAt: 2 })]);
  assert.ok(after.pos.get("g1")!.x > before.pos.get("g1")!.x + 40, "the carried card is drawn further right after the move");
  assert.deepEqual(after.pos.get("g2"), before.pos.get("g2"), "the card that was not carried stays");
  assert.deepEqual(before.cells.get("g1") && { c: before.cells.get("g1")!.c, r: before.cells.get("g1")!.r }, { c: 0, r: 0 });
  assert.equal(after.cells.get("g1")!.c, 6);
});

test("a Free section played back stands by each card's own place then", () => {
  const sec = getState().sections.F;
  const before = past(sec, [note("f1", "F", { x: 40, y: 30, float: true })]);
  const after = past(sec, [note("f1", "F", { x: 200, y: 30, float: true })]);
  assert.equal(after.pos.get("f1")!.x - before.pos.get("f1")!.x, 160);
});

test("a Flow section played back stands in the order its cards had then", () => {
  const sec = getState().sections.W;
  const a = past(sec, [note("w1", "W", { bornAt: 1 }), note("w2", "W", { bornAt: 2 })]);
  const b = past(sec, [note("w1", "W", { bornAt: 3 }), note("w2", "W", { bornAt: 2 })]);
  assert.ok(a.pos.get("w1")!.x < a.pos.get("w2")!.x);
  assert.ok(b.pos.get("w2")!.x < b.pos.get("w1")!.x);
});
