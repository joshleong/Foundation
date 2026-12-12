/**
 * Sections picked together, merged and split; a free-floating section; an unlocked card (2026-12-09, Josh: "shift
 * select multiple sections whether they are blank or filled … merge or split them"; "an option for an organized
 * grid and free floating grid"; "unlock an object to be free floating so that it can overlap other objects and not
 * push them out").
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { applyRemote, effectivePos, getState, mergePlan, mergeSections, pickSection, setActiveSection, setObjectFree, setSectionFree, splitSections } from "../src/state/store";
import { toSectionDoc } from "../src/sync/records";
import { edgeBand, zoneAt } from "../src/lib/dockGuide";
import { layoutMenu, menuPages, PAGE_COLS, PAGE_ROWS, type MenuItem } from "../src/components/menuLayout";

const note = (id: string, sectionId: string, more: Record<string, unknown> = {}) => ({ id, sectionId, name: id, x: 0, y: 0, float: false, bornAt: Number(id.replace(/\D/g, "")) || 1, text: "", w: 300, h: 200, ...more });

function board(sections: Record<string, { c0: number; r0: number; c1: number; r1: number; host?: string; parent?: string }>, notes: Record<string, ReturnType<typeof note>> = {}, cols = [1200, 1200], rows = [800, 800]) {
  applyRemote({
    grid: { cols, rows },
    sections: Object.fromEntries(Object.entries(sections).map(([id, s]) => [id, { id, name: id, ...s }])),
    notes,
    tables: {},
    maps: {},
    media: {},
    panels: {},
    links: {},
  } as never);
  pickSection(null, "clear");
}
const four = { A: { c0: 0, r0: 0, c1: 0, r1: 0 }, B: { c0: 1, r0: 0, c1: 1, r1: 0 }, C: { c0: 0, r0: 1, c1: 0, r1: 1 }, D: { c0: 1, r0: 1, c1: 1, r1: 1 } };

test("Shift picks a second section together with the one in use, drops one picked again, and clear lets them go", () => {
  board(four);
  setActiveSection("A");
  pickSection("B");
  assert.deepEqual(getState().pickedSections, ["A", "B"]);
  pickSection("D");
  assert.deepEqual(getState().pickedSections, ["A", "B", "D"]);
  pickSection("B");
  assert.deepEqual(getState().pickedSections, ["A", "D"]);
  pickSection(null, "clear");
  assert.deepEqual(getState().pickedSections, []);
});

test("sections merge only when they make a rectangle between them; why not is said", () => {
  board(four);
  assert.deepEqual(mergePlan(["A", "B"]), { keep: "A", box: { c0: 0, r0: 0, c1: 1, r1: 0 } });
  assert.deepEqual(mergePlan(["D", "B"]), { keep: "B", box: { c0: 1, r0: 0, c1: 1, r1: 1 } });
  assert.deepEqual(mergePlan(["A", "B", "C", "D"]), { keep: "A", box: { c0: 0, r0: 0, c1: 1, r1: 1 } });
  assert.match((mergePlan(["A", "D"]) as { why: string }).why, /rectangle/);
  assert.match((mergePlan(["A", "B", "C"]) as { why: string }).why, /rectangle/);
  assert.match((mergePlan(["A"]) as { why: string }).why, /two or more/);
  assert.match((mergePlan(["A", "B"], getState().sections, (id) => id === "B") as { why: string }).why, /grid of its own/);
});

test("merging keeps every card: the top-left section grows over the rectangle and takes the others' cards into its flow", () => {
  board(four, { n1: note("n1", "A"), n2: note("n2", "B", { float: true, x: 40, y: 60 }), n3: note("n3", "D") });
  setActiveSection("A");
  pickSection("A");
  pickSection("B");
  assert.equal(mergeSections(getState().pickedSections), "A");
  const st = getState();
  assert.deepEqual(Object.keys(st.sections).sort(), ["A", "C", "D"]);
  assert.deepEqual([st.sections.A.c0, st.sections.A.r0, st.sections.A.c1, st.sections.A.r1], [0, 0, 1, 0]);
  assert.equal(st.notes.n1.sectionId, "A");
  assert.equal(st.notes.n2.sectionId, "A");
  assert.equal(st.notes.n2.float, false);
  assert.equal(st.notes.n3.sectionId, "D");
  assert.deepEqual(st.pickedSections, []);
  // not a rectangle: nothing changes
  board(four, { n1: note("n1", "A") });
  assert.equal(mergeSections(["A", "D"]), null);
  assert.equal(Object.keys(getState().sections).length, 4);
});

test("splitting several splits each", () => {
  board(four);
  splitSections(["A", "D"], "h");
  assert.equal(Object.keys(getState().sections).length, 6);
  assert.deepEqual(getState().pickedSections, []);
});

test("a free-floating section: every card keeps the place it has and none makes room for another; organized puts them back in the flow", () => {
  board({ A: { c0: 0, r0: 0, c1: 1, r1: 1 } }, { n1: note("n1", "A"), n2: note("n2", "A") });
  const was = effectivePos(getState().notes.n2);
  assert.ok(was.x > 0, "the second card stands beside the first in the flow");
  setSectionFree("A", true);
  let st = getState();
  assert.equal(st.sections.A.free, true);
  assert.equal(st.notes.n2.float, true);
  assert.deepEqual(effectivePos(st.notes.n2), was);
  assert.equal(toSectionDoc(st.sections.A).free, true);
  setSectionFree("A", false);
  st = getState();
  assert.equal(st.sections.A.free, undefined);
  assert.equal("free" in toSectionDoc(st.sections.A), false);
  assert.equal(st.notes.n1.float, false);
  assert.deepEqual(effectivePos(st.notes.n2), was);
});

test("an unlocked card lies over the flow: the others don't make room for it; locked, they do", () => {
  board({ A: { c0: 0, r0: 0, c1: 1, r1: 1 } }, { n1: note("n1", "A"), n2: note("n2", "A") });
  const beside = effectivePos(getState().notes.n2);
  setObjectFree("n1", true);
  let st = getState();
  assert.equal(st.notes.n1.float, true);
  assert.equal(st.notes.n1.free, true);
  // the flow closes under it: the second card takes the first place
  assert.deepEqual(effectivePos(st.notes.n2), { x: 0, y: 0 });
  setObjectFree("n1", false);
  st = getState();
  assert.equal(st.notes.n1.free, undefined);
  assert.equal(st.notes.n1.float, true);
  assert.deepEqual(effectivePos(st.notes.n2), beside);
});

test("docking is at the section's edges only: a thin band on screen, and nowhere in between", () => {
  const g = { left: { x: 0, y: 0, w: 300, h: 600 }, right: { x: 1700, y: 0, w: 300, h: 600 } };
  assert.equal(edgeBand(2000, 1), 36);
  assert.equal(edgeBand(2000, 0.5), 72);
  assert.equal(edgeBand(200, 1), 25);
  assert.equal(zoneAt(g, 20), "left");
  assert.equal(zoneAt(g, 1990), "right");
  assert.equal(zoneAt(g, 140), null, "what used to light the left side (a sixth of the section) no longer does");
  assert.equal(zoneAt(g, 1000), null);
});

test("a grouped menu is pages of four rows in two columns (a table menu's size): a long panel runs over as many as it needs", () => {
  const items: MenuItem[] = [
    { label: "Council" },
    ...Array.from({ length: 6 }, (_, i) => ({ label: `add ${i}`, group: "add" as const })),
    ...Array.from({ length: 30 }, (_, i) => ({ label: `live ${i}`, group: "live" as const })),
    ...Array.from({ length: 3 }, (_, i) => ({ label: `logic ${i}`, group: "logic" as const })),
  ];
  const pages = menuPages(layoutMenu(items));
  assert.deepEqual(pages.map((p) => [p.col, p.items.length, p.part, p.parts]), [["add", 6, 1, 1], ["live", 8, 1, 4], ["live", 8, 2, 4], ["live", 8, 3, 4], ["live", 6, 4, 4], ["logic", 3, 1, 1]]);
  assert.ok(pages.every((p) => p.items.length <= PAGE_ROWS * PAGE_COLS));
  assert.deepEqual(menuPages(layoutMenu([{ label: "plain" }])), []);
});
