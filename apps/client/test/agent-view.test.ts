import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENT_VIEW_LIMIT } from "@foundation/protocol";
import { gridContext } from "../src/state/agentView";
import { camera } from "../src/state/camera";
import { applyRemote, pickSection, setActiveObject, setActiveSection, setFocusGrid } from "../src/state/store";

const floor = { top: 0, left: 0, bottom: 0, right: 0 };
const note = (id: string, sectionId: string, x = 0) => ({
  id, sectionId, name: "Private label", text: "Private words", x, y: 40, w: 300, h: 200, float: true, bornAt: 1,
});

function grid() {
  const sections = ["A", "B"].map((id, i) => ({ id, name: id, mode: "free" as const, c0: i, c1: i, r0: 0, r1: 0 }));
  applyRemote({
    grid: { cols: [1200, 1200], rows: [800] },
    sections: { A: sections[0], B: sections[1] },
    notes: { one: note("one", "A"), two: note("two", "B"), archived: note("archived", "old") },
    tables: {}, maps: {}, media: {}, panels: {}, links: {},
  });
  pickSection(null, "clear");
  setFocusGrid();
  Object.assign(camera, { x: 0, y: 0, width: 1200, height: 400, scale: .5 });
}

test("a queued ask keeps the camera, picks and section it had. Only ids and positions leave the grid", () => {
  grid();
  setActiveObject("one");
  const first = gridContext({ ...floor, right: 600 });
  assert.equal(first.section, "A");
  assert.equal(first.view?.zoom, 50);
  assert.deepEqual(first.view?.visible.map(item => item.id), ["A", "one"]);
  assert.deepEqual(first.view?.visible[0], { id: "A", x: 50, y: 50 });
  assert.doesNotMatch(JSON.stringify(first), /Private|archived/);
  setActiveObject("two");
  camera.x = -600;
  assert.equal(gridContext(floor).section, "B");
  assert.deepEqual(gridContext(floor).view?.visible.map(item => item.id), ["B", "two"]);
  assert.deepEqual(first.picked, ["one"]);
  setFocusGrid();
  assert.equal(gridContext(floor).section, undefined);
  assert.equal(gridContext(floor).picked, undefined);
  camera.x = -1800;
  assert.deepEqual(gridContext(floor).view?.visible, []);
  camera.width = 0;
  assert.equal(gridContext(floor).view, undefined);
});

test("a section council never inherits another section's selection. Grid councils keep a Shift selection", () => {
  grid();
  setActiveObject("one");
  const scoped = gridContext(floor, "B");
  assert.equal(scoped.section, "B");
  assert.equal(scoped.picked, undefined);
  assert.deepEqual(scoped.view?.visible.map(item => item.id), ["B", "two"]);
  assert.deepEqual(gridContext(floor, "A").picked, ["one"]);
  setActiveSection("A");
  pickSection("B");
  assert.equal(gridContext(floor).section, "B");
  assert.deepEqual(gridContext(floor).picked, ["A"]);
});

test("a crowded grid bounds the visible sample and keeps the selected card separately", () => {
  grid();
  const notes = Array.from({ length: AGENT_VIEW_LIMIT + 5 }, (_, i) => note("note" + i, "A", i * 8));
  applyRemote({ notes: Object.fromEntries(notes.map(n => [n.id, n])) });
  setActiveObject(notes.at(-1)!.id);
  const snapshot = gridContext(floor);
  assert.deepEqual(snapshot.picked, [notes.at(-1)!.id]);
  assert.equal(snapshot.view?.visible.length, AGENT_VIEW_LIMIT);
});
