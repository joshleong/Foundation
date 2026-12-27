/**
 * A section's three modes (2026-12-14, Josh: "three modes … grid mode which is implemented now … flow mode that like
 * a website continues to wrap things in the section … this mode has the pin to right side or left side function,
 * remove that from grid mode and free mode, and then finally free mode which is truly where you can place things
 * anywhere"; "Always visualize what is about to happen").
 *
 * The mode is one field on the section, read from what older builds wrote; the switch keeps what it can of where each
 * card is; a card is pinned to a side only in Flow; Flow wraps and runs past the body instead of shrinking; Free draws
 * every card inside the section; and a carried card lands where its landing was drawn, in every mode.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { modePlacesFrom, modeSwitch, SECTION_MODES, sectionModeFields, sectionModeFrom } from "@foundation/protocol";
import { applyRemote, objectPixelSize, dockPreview, dropCarried, effectivePos, getState, inFlow, inGrid, landingAt, modeOf, moveObjectToSection, scrollFlow, sectionFlow, setFlowCarry, setObjectSide, setSectionMode, sideOf, tidySection } from "../src/state/store";
import { flowScrollOf, readFlowWheels, setFlowScroll } from "../src/lib/flowScroll";
import { moved, orderBetween, slotAt, wrap } from "../src/lib/flowWrap";
import { toSectionDoc } from "../src/sync/records";
import { SECTION_MODE_INFO } from "../src/lib/sectionModes";

const note = (id: string, sectionId: string, more: Record<string, unknown> = {}) => ({ id, sectionId, name: id, x: 0, y: 0, float: false, bornAt: Number(id.replace(/\D/g, "")) || 1, text: "", w: 300, h: 200, ...more });

function board(notes: Record<string, ReturnType<typeof note>>, modes: Record<string, "flow" | "free" | undefined> = {}) {
  applyRemote({
    grid: { cols: [1200, 1200], rows: [800] },
    sections: Object.fromEntries(["A", "B"].map((id, i) => [id, { id, name: id, c0: i, r0: 0, c1: i, r1: 0, ...(modes[id] ? { mode: modes[id] } : {}) }])),
    notes,
    tables: {},
    maps: {},
    media: {},
    panels: {},
    links: {},
    flowCarry: null,
  } as never);
  setFlowScroll("A", 0);
  setFlowScroll("B", 0);
}
const many = (n: number, sectionId = "A") => Object.fromEntries(Array.from({ length: n }, (_, i) => [`n${i + 1}`, note(`n${i + 1}`, sectionId)]));

// ---------- the field ----------

test("the mode is one field, and a section an older build wrote still opens as it was", () => {
  assert.deepEqual([...SECTION_MODES], ["grid", "flow", "free"]);
  assert.equal(sectionModeFrom({}), "grid");
  assert.equal(sectionModeFrom({ free: true }), "free", "a Free section from before the field");
  assert.equal(sectionModeFrom({ mode: "flow" }), "flow");
  assert.equal(sectionModeFrom({ mode: "flow", free: true }), "flow", "the field wins over its older copy");
  assert.equal(sectionModeFrom({ mode: "sideways" }), "grid", "anything else is grid");
  assert.equal(sectionModeFrom({ mode: 3, free: "yes" }), "grid");
  assert.equal(sectionModeFrom(null), "grid");
  assert.deepEqual(sectionModeFields("grid"), {});
  assert.deepEqual(sectionModeFields("flow"), { mode: "flow" });
  assert.deepEqual(sectionModeFields("free"), { mode: "free", free: true }, "an older build still reads a Free section as free");
});

test("a section is written with its mode, and going back to Grid takes both fields off", () => {
  board(many(2));
  setSectionMode("A", "flow");
  assert.deepEqual({ mode: toSectionDoc(getState().sections.A).mode, free: toSectionDoc(getState().sections.A).free }, { mode: "flow", free: undefined });
  setSectionMode("A", "free");
  assert.deepEqual({ mode: toSectionDoc(getState().sections.A).mode, free: toSectionDoc(getState().sections.A).free }, { mode: "free", free: true });
  setSectionMode("A", "grid");
  const doc = toSectionDoc(getState().sections.A);
  assert.equal("mode" in doc || "free" in doc, false);
});

test("the switch offers the three, in order", () => {
  assert.deepEqual(SECTION_MODE_INFO.map((m) => m.mode), ["grid", "flow", "free"]);
});

// ---------- the switch ----------

test("switching keeps what it can: Grid to Flow wraps in reading order, Flow to Free stands each where it was, Free to Grid takes the cells under them", () => {
  board(many(4));
  const inCells = ["n1", "n2", "n3", "n4"].map((id) => effectivePos(getState().notes[id]));
  setSectionMode("A", "flow");
  let st = getState();
  assert.equal(modeOf(st.sections.A), "flow");
  const wrapped = ["n1", "n2", "n3", "n4"].map((id) => effectivePos(st.notes[id]));
  // the same reading order as the cells had: each is after the one before, on its row or the next
  for (let i = 1; i < 4; i++) assert.ok(wrapped[i].y > wrapped[i - 1].y || wrapped[i].x > wrapped[i - 1].x, `n${i + 1} follows n${i}`);
  assert.ok(["n1", "n2", "n3", "n4"].every((id) => inFlow(st.notes[id]) && !inGrid(st.notes[id])));
  setSectionMode("A", "free");
  st = getState();
  assert.deepEqual(["n1", "n2", "n3", "n4"].map((id) => effectivePos(st.notes[id])), wrapped, "nothing moves going Free");
  assert.ok(st.notes.n1.float);
  setSectionMode("A", "grid");
  st = getState();
  assert.ok(["n1", "n2", "n3", "n4"].every((id) => inGrid(st.notes[id]) && st.notes[id].cell));
  assert.equal(inCells.length, 4);
});

// ---------- each mode keeps its own places ----------

const ids4 = ["n1", "n2", "n3", "n4"];
const stand = (ids = ids4) => Object.fromEntries(ids.map((id) => [id, effectivePos(getState().notes[id])]));
const carryTo = (id: string, to: { kind: "cell"; c: number; r: number } | { kind: "slot"; slot: number } | { kind: "spot"; x: number; y: number }) => {
  setFlowCarry(id, { sectionId: "A", ...to } as never);
  dropCarried(id);
};

test("each mode remembers its own places: back in Grid, Flow or Free, every card is where it was in it", () => {
  board(many(4));
  carryTo("n1", { kind: "cell", c: 2, r: 3 });
  const grid = stand();
  setSectionMode("A", "flow");
  carryTo("n4", { kind: "slot", slot: 0 });
  setObjectSide("n3", "right");
  const flow = stand();
  assert.equal(sideOf(getState().notes.n3), "right");
  setSectionMode("A", "free");
  carryTo("n2", { kind: "spot", x: 520, y: 310 });
  const free = stand();
  assert.deepEqual(free.n2, { x: 520, y: 310 });

  setSectionMode("A", "grid");
  assert.deepEqual(stand(), grid, "Grid as it was left, whatever was done in Flow and Free");
  assert.deepEqual(getState().notes.n1.cell, { c: 2, r: 3 });
  setSectionMode("A", "free");
  assert.deepEqual(stand(), free, "Free as it was left");
  setSectionMode("A", "flow");
  assert.deepEqual(stand(), flow, "Flow as it was left");
  assert.equal(sideOf(getState().notes.n3), "right", "its pin with it");
  setSectionMode("A", "grid");
  assert.deepEqual(stand(), grid, "and round again");
  assert.equal(getState().notes.n3.side, undefined, "no pin outside Flow");
});

test("a card that is new since the section was last in a mode takes a place of its own there, and moves no one", () => {
  board(many(3));
  setSectionMode("A", "free");
  carryTo("n1", { kind: "spot", x: 40, y: 400 });
  carryTo("n2", { kind: "spot", x: 700, y: 60 });
  const free = stand(["n1", "n2", "n3"]);
  setSectionMode("A", "grid");
  // a note made while in Grid
  const st = getState();
  applyRemote({ notes: { ...st.notes, n9: note("n9", "A") } } as never);
  const grid = stand(["n1", "n2", "n3", "n9"]);
  setSectionMode("A", "free");
  assert.deepEqual(stand(["n1", "n2", "n3"]), free, "the others are where they were in Free");
  const f = sectionFlow("A");
  const at = f.pos.get("n9")!;
  for (const id of ["n1", "n2", "n3"]) {
    const p = f.pos.get(id)!;
    assert.ok(at.x + 300 <= p.x || p.x + 300 <= at.x || at.y + 200 <= p.y || p.y + 200 <= at.y, `the new note is not laid on ${id}`);
  }
  setSectionMode("A", "grid");
  assert.deepEqual(stand(["n1", "n2", "n3", "n9"]), grid);
});

test("re-organizing is a press: Tidy in Free stands the cards clear of each other, and switching never does", () => {
  board(many(3), { A: "free" });
  for (const id of ["n1", "n2", "n3"]) carryTo(id, { kind: "spot", x: 100, y: 100 });
  setSectionMode("A", "grid");
  setSectionMode("A", "free");
  assert.ok(["n1", "n2", "n3"].every((id) => effectivePos(getState().notes[id]).x === 100), "still piled where they were put");
  tidySection("A");
  const p = ["n1", "n2", "n3"].map((id) => effectivePos(getState().notes[id]));
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) assert.ok(p[i].x + 300 <= p[j].x || p[j].x + 300 <= p[i].x || p[i].y + 200 <= p[j].y || p[j].y + 200 <= p[i].y, `n${i + 1} and n${j + 1} stand clear`);
});

test("kept places are read as untrusted, and only in the section they were kept in", () => {
  assert.equal(modePlacesFrom(null), undefined);
  assert.equal(modePlacesFrom({ sec: 4, free: { x: 1, y: 2 } }), undefined);
  assert.equal(modePlacesFrom({ sec: "A" }), undefined, "nothing kept");
  assert.deepEqual(modePlacesFrom({ sec: "A", free: { x: 1, y: "2" }, grid: { cell: { c: -1, r: 0 }, at: { x: 3, y: 4 }, free: true }, flow: { flowAt: "x", side: "up" }, extra: 1 }), { sec: "A", grid: { at: { x: 3, y: 4 }, free: true }, flow: {} });
  const card = { x: 10, y: 20, float: true, modePlace: { sec: "B", grid: { cell: { c: 5, r: 5 } } } };
  const out = modeSwitch(card, "A", "free", "grid");
  assert.equal(out.had, false, "a place kept in another section is not this one's");
  assert.deepEqual(out.card.modePlace, { sec: "A", free: { x: 10, y: 20 } });
  const back = modeSwitch({ ...out.card, float: false, cell: { c: 1, r: 1 } }, "A", "grid", "free");
  assert.equal(back.had, true);
  assert.deepEqual({ x: back.card.x, y: back.card.y, float: back.card.float }, { x: 10, y: 20, float: true });
  assert.deepEqual(back.card.modePlace, { sec: "A", grid: { cell: { c: 1, r: 1 } } });
});

// ---------- pinning is Flow's ----------

test("a card is pinned to a side only in a Flow section", () => {
  board(many(3));
  setObjectSide("n1", "right");
  assert.equal(getState().notes.n1.side, undefined, "Grid has no pin");
  assert.equal(dockPreview("n1"), null, "and shows no place to pin to");
  setSectionMode("A", "free");
  setObjectSide("n1", "left");
  assert.equal(getState().notes.n1.side, undefined, "Free has no pin");
  assert.equal(dockPreview("n1"), null);
  setSectionMode("A", "flow");
  setObjectSide("n1", "right");
  const st = getState();
  assert.equal(st.notes.n1.side, "right");
  assert.equal(sideOf(st.notes.n1), "right");
  assert.ok(dockPreview("n2"), "Flow shows both sides to a carried card");
  // it stands at the right edge, the section's height, and the others wrap in the room left of it
  const f = sectionFlow("A");
  const at = f.pos.get("n1")!;
  assert.ok(at.x > f.room.x0 + f.room.w, "past the room the others wrap in");
  assert.ok(f.tall.get("n1")! > 400, "as tall as the section's body");
  assert.ok(effectivePos(st.notes.n2).x + 300 <= f.room.x0 + f.room.w + 1);
});

test("a side left on a card by an older build is not read outside Flow, and leaving Flow takes the pin off", () => {
  board({ n1: note("n1", "A", { side: "right" }), n2: note("n2", "A") });
  let st = getState();
  assert.equal(sideOf(st.notes.n1), undefined);
  assert.ok(inGrid(st.notes.n1), "in a Grid section it stands in the cells with the others");
  assert.equal(sectionFlow("A").scale.size, 0);
  board({ n1: note("n1", "A", { side: "right" }), n2: note("n2", "A") }, { A: "flow" });
  assert.equal(sideOf(getState().notes.n1), "right");
  setSectionMode("A", "grid");
  st = getState();
  assert.equal(st.notes.n1.side, undefined);
  assert.ok(inGrid(st.notes.n1));
});

// ---------- Flow ----------

test("wrap: cards keep their size, run left to right and start a new row at the room's edge; a row is as tall as its tallest", () => {
  const items = [
    { id: "a", w: 300, h: 200 },
    { id: "b", w: 300, h: 320 },
    { id: "c", w: 300, h: 100 },
    { id: "d", w: 900, h: 50 },
  ];
  const laid = wrap(items, 10, 700, 16);
  assert.deepEqual(laid.pos.get("a"), { x: 10, y: 0 });
  assert.deepEqual(laid.pos.get("b"), { x: 326, y: 0 });
  assert.deepEqual(laid.pos.get("c"), { x: 10, y: 336 }, "the second row starts under the tallest of the first");
  assert.deepEqual(laid.pos.get("d"), { x: 10, y: 452 }, "one wider than the room stands alone");
  assert.equal(laid.rows.length, 3);
  assert.equal(laid.h, 502);
  assert.equal(laid.w, 900);
  assert.deepEqual(wrap([], 0, 700, 16), { pos: new Map(), rows: [], w: 0, h: 0 });
});

test("slotAt: the slot is the card whose middle the pointer is before, on the row it is in", () => {
  const items = [
    { id: "a", w: 300, h: 200 },
    { id: "b", w: 300, h: 200 },
    { id: "c", w: 300, h: 200 },
  ];
  const laid = wrap(items, 0, 700, 16);
  assert.equal(slotAt(items, laid, 16, 10, 10), 0);
  assert.equal(slotAt(items, laid, 16, 200, 10), 1, "past a's middle");
  assert.equal(slotAt(items, laid, 16, 680, 10), 2, "past the first row's last card: the end of that row");
  assert.equal(slotAt(items, laid, 16, 10, 300), 2, "the second row's first");
  assert.equal(slotAt(items, laid, 16, 400, 300), 3, "after the last");
  assert.equal(slotAt(items, laid, 16, 400, 5000), 3, "below everything is the end");
  assert.equal(slotAt([], wrap([], 0, 700, 16), 16, 5, 5), 0);
  assert.deepEqual(moved(items, "c", 0).map((i) => i.id), ["c", "a", "b"]);
  assert.deepEqual(moved(items, "x", 1, { id: "x", w: 1, h: 1 }).map((i) => i.id), ["a", "x", "b", "c"], "one carried in from another section");
  assert.equal(orderBetween(1, 2), 1.5);
  assert.equal(orderBetween(undefined, 5), 4);
  assert.equal(orderBetween(5, undefined), 6);
});

test("a Flow section runs past its body instead of shrinking, and scrolls no further than its end", () => {
  board(many(12), { A: "flow" });
  const f = sectionFlow("A");
  assert.equal(f.mode, "flow");
  assert.equal(f.fit, 1, "twelve notes don't make it smaller");
  assert.equal(f.clipped, false);
  assert.ok(f.overflow > 0, "they run past the foot");
  assert.equal(f.overflow, Math.ceil(f.flowH + 56 - f.viewH));
  assert.equal(scrollFlow("A", 100), true);
  assert.equal(flowScrollOf("A"), 100);
  scrollFlow("A", 1e6);
  assert.equal(flowScrollOf("A"), f.overflow, "held at the end");
  assert.equal(scrollFlow("A", 50), false, "nothing moves there");
  scrollFlow("A", -1e6);
  assert.equal(flowScrollOf("A"), 0);
  // the same twelve in a Grid section are fitted instead
  setSectionMode("A", "grid");
  assert.equal(sectionFlow("A").overflow, 0);
  assert.ok(sectionFlow("A").fit < 1);
});

test("a card pinned to the right stays while the flow scrolls", () => {
  board(many(12), { A: "flow" });
  setObjectSide("n12", "right");
  const before = { ...effectivePos(getState().notes.n12) };
  scrollFlow("A", 200);
  assert.deepEqual(effectivePos(getState().notes.n12), before);
  assert.equal(inFlow(getState().notes.n12), false);
});

test("carried in Flow, a card lands at the slot under the pointer: the others are already where they will be, and letting go keeps that order", () => {
  board(many(4), { A: "flow" });
  const first = effectivePos(getState().notes.n1);
  // n4 carried to the very start
  const to = landingAt("n4", "A", 0, 0, { x: first.x + 10, y: first.y + 10 });
  assert.deepEqual(to, { kind: "slot", slot: 0 });
  setFlowCarry("n4", { ...to!, sectionId: "A" });
  const shown = new Map(sectionFlow("A").pos);
  assert.deepEqual(shown.get("n4"), first, "its landing is the first place");
  assert.deepEqual(sectionFlow("A").lattice.carry, { ...first, w: 300, h: 200 });
  assert.ok(shown.get("n1")!.x > first.x, "and the first card has moved along");
  dropCarried("n4");
  const st = getState();
  assert.equal(st.flowCarry, null);
  for (const id of ["n1", "n2", "n3", "n4"]) assert.deepEqual(effectivePos(st.notes[id]), shown.get(id), `${id} rests where it was drawn`);
});

test("cards that share a number in the order still land where shown (the flow is numbered again)", () => {
  board({ n1: note("n1", "A", { bornAt: 5 }), n2: note("n2", "A", { bornAt: 5 }), n3: note("n3", "A", { bornAt: 5 }) }, { A: "flow" });
  const order = () => ["n1", "n2", "n3"].sort((a, b) => effectivePos(getState().notes[a]).x - effectivePos(getState().notes[b]).x);
  const was = order();
  const last = was[2];
  setFlowCarry(last, { kind: "slot", slot: 1, sectionId: "A" });
  const shown = new Map(sectionFlow("A").pos);
  dropCarried(last);
  for (const id of was) assert.deepEqual(effectivePos(getState().notes[id]), shown.get(id));
  assert.deepEqual(order(), [was[0], last, was[1]]);
});

// ---------- Free ----------

test("a Free section draws every card inside it: one put past the edge makes it draw smaller, not cut", () => {
  board({ n1: note("n1", "A", { float: true, x: 0, y: 0 }), n2: note("n2", "A", { float: true, x: 1500, y: 900 }) }, { A: "free" });
  const f = sectionFlow("A");
  assert.equal(f.mode, "free");
  assert.ok(f.extent.w >= 1800 && f.extent.h >= 1100, "its extent is its cards'");
  assert.ok(f.fit < 1 && f.fit >= 0.4);
  const body = { w: 1200 - 40 - 2, h: 800 - 40 - 2 - 42 };
  assert.ok((28 + 1500 + 300) * f.fit <= body.w + 1 && (28 + 900 + 200) * f.fit <= body.h + 1, "the far card is inside the body");
});

test("a new card in a Free section takes an open place, never on top of another", () => {
  board({ n1: note("n1", "A", { float: true, x: 0, y: 0 }), n2: note("n2", "A"), n3: note("n3", "A") }, { A: "free" });
  const at = ["n1", "n2", "n3"].map((id) => ({ ...effectivePos(getState().notes[id]), w: 300, h: 200 }));
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(at[i].x + at[i].w <= at[j].x || at[j].x + at[j].w <= at[i].x || at[i].y + at[i].h <= at[j].y || at[j].y + at[j].h <= at[i].y, `n${i + 1} and n${j + 1} don't overlap`);
});

// ---------- between sections, in different modes ----------

test("carried into another section a card lands where its landing was drawn there: a Grid's cell, a Flow's slot, a Free section's spot", () => {
  // Free (A) into Grid (B)
  board({ n1: note("n1", "A", { float: true, x: 40, y: 40 }), n2: note("n2", "B"), n3: note("n3", "B") }, { A: "free" });
  let to = landingAt("n1", "B", 400, 300);
  assert.equal(to?.kind, "cell");
  setFlowCarry("n1", { ...to!, sectionId: "B" });
  let shown = sectionFlow("B").lattice.carry!;
  dropCarried("n1");
  let st = getState();
  assert.equal(st.notes.n1.sectionId, "B");
  assert.ok(inGrid(st.notes.n1));
  assert.deepEqual(effectivePos(st.notes.n1), { x: shown.x, y: shown.y });

  // Grid (A) into Flow (B), between its two cards
  board({ n1: note("n1", "A"), n2: note("n2", "B"), n3: note("n3", "B") }, { B: "flow" });
  const second = effectivePos(getState().notes.n3);
  to = landingAt("n1", "B", 0, 0, { x: second.x + 10, y: second.y + 10 });
  assert.deepEqual(to, { kind: "slot", slot: 1 });
  setFlowCarry("n1", { ...to!, sectionId: "B" });
  shown = sectionFlow("B").lattice.carry!;
  assert.deepEqual({ x: shown.x, y: shown.y }, second, "drawn where the second card stood, which has moved along");
  dropCarried("n1");
  st = getState();
  assert.equal(st.notes.n1.sectionId, "B");
  assert.equal(st.notes.n1.cell, undefined);
  assert.deepEqual(effectivePos(st.notes.n1), second);

  // Flow (A) into Free (B): a spot, at the size it has there, in front
  board({ n1: note("n1", "A", { side: "right" }), n2: note("n2", "B", { float: true, x: 0, y: 0, z: 3 }) }, { A: "flow", B: "free" });
  to = landingAt("n1", "B", 222.4, 111.6);
  assert.deepEqual(to, { kind: "spot", x: 222, y: 112 });
  setFlowCarry("n1", { ...to!, sectionId: "B" });
  assert.deepEqual(sectionFlow("B").lattice.carry, { x: 222, y: 112, w: 300, h: 200 });
  dropCarried("n1");
  st = getState();
  assert.deepEqual({ s: st.notes.n1.sectionId, x: st.notes.n1.x, y: st.notes.n1.y, float: st.notes.n1.float, side: st.notes.n1.side, z: st.notes.n1.z }, { s: "B", x: 222, y: 112, float: true, side: undefined, z: 4 });
  assert.equal(landingAt("n1", "B", 10, 10), null, "inside its own Free section it follows the hand: nothing to draw");
});

test("moved into a section with no place given, a card joins the others: the end of a Flow, never pinned", () => {
  board({ n1: note("n1", "A", { bornAt: 1 }), n2: note("n2", "B", { bornAt: 50 }), n3: note("n3", "B", { bornAt: 60 }) }, { A: "flow", B: "flow" });
  setObjectSide("n1", "left");
  moveObjectToSection("n1", "B");
  const st = getState();
  assert.equal(st.notes.n1.side, undefined);
  const xs = ["n2", "n3", "n1"].map((id) => effectivePos(st.notes[id]).x);
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2], "after the cards already there");
});

// ---------- the hint ----------

test("the flow hint's memory reads only a count", () => {
  assert.equal(readFlowWheels(null), 0);
  assert.equal(readFlowWheels("2"), 2);
  assert.equal(readFlowWheels("-4"), 0);
  assert.equal(readFlowWheels("{}"), 0);
});

// ---------- tables (2026-12-26: a table lay up to 30 px under the card beside it) ----------

const table = (id: string, cols: number, rows: number, more: Record<string, unknown> = {}) => ({ id, sectionId: "A", name: id, x: 0, y: 0, float: false, bornAt: Number(id.replace(/\D/g, "")) || 1, cols, rows, ...more });
const boxOf = (id: string) => {
  const o = getState().tables[id] ?? getState().notes[id];
  const p = effectivePos(o);
  return { ...p, ...("cols" in o ? objectPixelSize(o) : sectionFlow("A").size.get(id)!) };
};

test("a table never lies over the card beside it or under it, whatever its size and wherever the cards were put", () => {
  for (const cols of [1, 2, 3, 4, 5]) for (const rows of [1, 2, 3, 4, 5, 6, 7]) for (const put of [false, true]) {
    board({ n2: note("n2", "A"), n3: note("n3", "A") });
    applyRemote({ tables: { t1: table("t1", cols, rows, put ? { cell: { c: 0, r: 0 } } : {}) } } as never);
    if (put) {
      // hard against the table, a cell short of what it reaches, as grids laid out before the fix have them
      const t = sectionFlow("A").cells.get("t1")!;
      const near = (id: string, cell: { c: number; r: number }) => ({ ...getState().notes[id], cell });
      applyRemote({ notes: { n2: near("n2", { c: Math.max(0, t.w - 1), r: 0 }), n3: near("n3", { c: 0, r: Math.max(0, t.h - 1) }) } } as never);
    }
    const t = boxOf("t1");
    for (const n of ["n2", "n3"]) {
      const b = boxOf(n);
      const over = Math.min(t.x + t.w, b.x + b.w) - Math.max(t.x, b.x) > 0 && Math.min(t.y + t.h, b.y + b.h) - Math.max(t.y, b.y) > 0;
      assert.ok(!over, `${cols} by ${rows}, ${put ? "put" : "not put"}: ${n} ${JSON.stringify({ t, b })}`);
    }
  }
});

test("a table put at the room's right edge stays there when only its last few px pass it", () => {
  board({});
  applyRemote({ tables: { t1: table("t1", 3, 3) } } as never); // 490 px: 5 cells are 464, so it reaches a sixth
  const { grid, cells } = sectionFlow("A");
  assert.equal(cells.get("t1")!.w, 6);
  applyRemote({ tables: { t1: table("t1", 3, 3, { cell: { c: grid.cols - 5, r: 1 } }) } } as never);
  const c = sectionFlow("A").cells.get("t1")!;
  assert.deepEqual({ c: c.c, r: c.r }, { c: grid.cols - 5, r: 1 });
});

test("the empty part of a table's last cells is not content: the section isn't drawn smaller for it", () => {
  board({});
  applyRemote({ tables: { t1: table("t1", 3, 14) } } as never); // 646 px of rows: six cells are 560, so it reaches a seventh (656)
  const f = sectionFlow("A");
  assert.equal(f.cells.get("t1")!.h, 7);
  assert.equal(f.extent.h, objectPixelSize(getState().tables.t1).h + 56, "its own height and the room's padding");
});
