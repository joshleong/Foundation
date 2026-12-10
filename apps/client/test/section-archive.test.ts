/**
 * A section archived, not deleted (2026-12-09, Josh: "archive … instead of delete"): it leaves the grid as a removed
 * one does, keeps every card, and comes back at the grid's edge with all of them. And the head's one-at-a-time menu.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { applyRemote, archivePlan, archiveSection, archivedCardCount, getState, pickSection, restoreSection, setSectionChrome, DEFAULT_COL_W } from "../src/state/store";
import { toSectionDoc } from "../src/sync/records";

const note = (id: string, sectionId: string) => ({ id, sectionId, name: id, x: 0, y: 0, float: false, bornAt: Number(id.replace(/\D/g, "")) || 1, text: "", w: 300, h: 200 });

function board(sections: Record<string, { c0: number; r0: number; c1: number; r1: number; parent?: string }>, notes: Record<string, ReturnType<typeof note>> = {}, cols = [1200, 1200], rows = [800, 800]) {
  applyRemote({
    grid: { cols, rows },
    sections: Object.fromEntries(Object.entries(sections).map(([id, s]) => [id, { id, name: id, ...s }])),
    archivedSections: {},
    notes,
    tables: {},
    maps: {},
    media: {},
    panels: {},
    links: {},
  } as never);
  pickSection(null, "clear");
  setSectionChrome(null);
}
const four = { A: { c0: 0, r0: 0, c1: 0, r1: 0 }, B: { c0: 1, r0: 0, c1: 1, r1: 0 }, C: { c0: 0, r0: 1, c1: 0, r1: 1 }, D: { c0: 1, r0: 1, c1: 1, r1: 1 } };

/** every cell of the grid covered once, by a section inside it */
function tracksSane() {
  const st = getState();
  const { cols, rows } = st.grid;
  const seen = new Map<string, string>();
  for (const s of Object.values(st.sections)) {
    assert.ok(s.c0 >= 0 && s.r0 >= 0 && s.c1 < cols.length && s.r1 < rows.length, `${s.id} sits inside the grid`);
    for (let c = s.c0; c <= s.c1; c++)
      for (let r = s.r0; r <= s.r1; r++) {
        assert.ok(!seen.has(`${c},${r}`), `cell ${c},${r} held once (${seen.get(`${c},${r}`)} and ${s.id})`);
        seen.set(`${c},${r}`, s.id);
      }
  }
  assert.equal(seen.size, cols.length * rows.length, "no cell left empty");
}

test("archiving takes a section off the grid as remove does, and keeps every card in it", () => {
  board(four, { n1: note("n1", "B"), n2: note("n2", "B"), n3: note("n3", "A") });
  assert.equal(archiveSection("B"), true);
  const st = getState();
  assert.equal(st.sections.B, undefined);
  assert.equal(st.allSections.B, undefined, "off every grid: nothing draws, flows or wires it");
  assert.equal(st.archivedSections.B.archived, true);
  assert.ok(typeof st.archivedSections.B.archivedAt === "number");
  // every card kept, still its own
  assert.deepEqual(Object.keys(st.notes).sort(), ["n1", "n2", "n3"]);
  assert.equal(st.notes.n1.sectionId, "B");
  assert.equal(archivedCardCount("B"), 2);
  // the neighbour below grows into the room (B's column is shared with D, so nothing is pruned)
  assert.deepEqual([st.sections.D.r0, st.sections.D.r1], [0, 1]);
  tracksSane();
  // the document says it is archived, and keeps it
  const doc = toSectionDoc(st.archivedSections.B);
  assert.equal(doc.archived, true);
  assert.equal(typeof doc.archivedAt, "number");
});

test("a section in its own band takes the band out with it; restored, it comes back at the right edge with its cards", () => {
  board({ A: { c0: 0, r0: 0, c1: 0, r1: 1 }, B: { c0: 1, r0: 0, c1: 1, r1: 1 } }, { n1: note("n1", "B") });
  archiveSection("B");
  let st = getState();
  assert.deepEqual(st.grid.cols, [1200], "its column came out");
  tracksSane();
  assert.equal(restoreSection("B"), "B");
  st = getState();
  assert.equal(st.archivedSections.B, undefined);
  const b = st.sections.B;
  assert.ok(b, "back on the grid");
  assert.deepEqual([b.c0, b.c1, b.r0, b.r1], [1, 1, 0, 1], "a new column at the right edge, across every row");
  assert.equal(st.grid.cols[1], DEFAULT_COL_W);
  assert.equal(b.archived, undefined);
  assert.equal(b.archivedAt, undefined);
  assert.equal("archived" in toSectionDoc(b), false, "restored, the document forgets it was archived");
  assert.equal(st.notes.n1.sectionId, "B");
  assert.equal(st.activeSectionId, "B");
  tracksSane();
});

test("a second archive, then restores in any order: each comes back as its own new column, cards and all", () => {
  board(four, { n1: note("n1", "A"), n2: note("n2", "D") });
  archiveSection("A");
  archiveSection("D");
  let st = getState();
  assert.deepEqual(Object.keys(st.archivedSections).sort(), ["A", "D"]);
  assert.deepEqual(Object.keys(st.sections).sort(), ["B", "C"]);
  tracksSane();
  restoreSection("D");
  restoreSection("A");
  st = getState();
  assert.deepEqual(Object.keys(st.archivedSections), []);
  assert.deepEqual(Object.keys(st.sections).sort(), ["A", "B", "C", "D"]);
  assert.ok(st.sections.A.c0 > st.sections.D.c0, "the later restore is further right");
  assert.equal(st.notes.n1.sectionId, "A");
  assert.equal(st.notes.n2.sectionId, "D");
  tracksSane();
  // a section can't be restored twice, or one that was never archived
  assert.equal(restoreSection("A"), null);
  assert.equal(restoreSection("nope"), null);
});

test("the last section, an opened one and a grid of sections are not archived, and say why", () => {
  board({ A: { c0: 0, r0: 0, c1: 0, r1: 0 } });
  assert.match((archivePlan("A") as { why: string }).why, /at least one/);
  assert.equal(archiveSection("A"), false);
  assert.ok(getState().sections.A);
  board({ A: { c0: 0, r0: 0, c1: 0, r1: 0 }, B: { c0: 1, r0: 0, c1: 1, r1: 0 } });
  applyRemote({ allSections: { ...getState().allSections, K: { id: "K", name: "K", c0: 0, r0: 0, c1: 0, r1: 0, parent: "A" } } });
  assert.match((archivePlan("A") as { why: string }).why, /grid of its own/);
  assert.deepEqual(archivePlan("B"), { ok: true });
});

test("archiving lets the section go from the pick, the remove ask and the open menu", () => {
  board(four);
  pickSection("A");
  pickSection("B");
  setSectionChrome("B");
  archiveSection("B");
  const st = getState();
  assert.deepEqual(st.pickedSections, ["A"]);
  assert.equal(st.chromeSection, null);
});

test("one section's head is out at a time, in this window: another's menu puts the first back", () => {
  board(four);
  setSectionChrome("A");
  assert.equal(getState().chromeSection, "A");
  setSectionChrome("C");
  assert.equal(getState().chromeSection, "C");
  setSectionChrome(null);
  assert.equal(getState().chromeSection, null);
});
