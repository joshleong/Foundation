import { test } from "node:test";
import assert from "node:assert/strict";
import { foldTools, foldedWidth, groupWidth, RIBBON, RIBBON_WORDS, SHAPE_WORD_W, ribbonRooms, showsNames } from "../src/lib/toolFold";

const tools = [
  { id: "app", group: "add", keep: 9 },
  { id: "table", group: "add", keep: 7 },
  { id: "map", group: "add", keep: 4 },
  { id: "note", group: "add", keep: 8 },
  { id: "machine", group: "machines", keep: 2 },
  { id: "os", group: "machines", keep: 1 },
];
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

test("everything stays when it fits", () => {
  const { shown, folded } = foldTools(tools, 1000);
  assert.deepEqual(ids(shown), ids(tools));
  assert.deepEqual(folded, []);
});

test("the lowest keep folds first, and the bar keeps its order", () => {
  const all = foldedWidth(tools, 0);
  const { shown, folded } = foldTools(tools, all - 1);
  // dropping one tool adds the More button, so the whole machines group goes
  assert.deepEqual(ids(folded), ["machine", "os"]);
  assert.deepEqual(ids(shown), ["app", "table", "map", "note"]);
});

test("the result always fits the room it was given, More included", () => {
  for (let room = 0; room < 260; room += 7) {
    const { shown, folded } = foldTools(tools, room);
    assert.equal(shown.length + folded.length, tools.length);
    if (shown.length) assert.ok(foldedWidth(shown, folded.length) <= room, `room ${room}`);
  }
});

test("no room folds everything into More", () => {
  const { shown, folded } = foldTools(tools, 0);
  assert.deepEqual(shown, []);
  assert.deepEqual(ids(folded), ids(tools));
});

test("a group is its buttons, their gaps and its padding", () => {
  assert.equal(groupWidth(0), 0);
  assert.equal(groupWidth(1), 30);
  assert.equal(groupWidth(3), 4 + 78 + 2);
});

test("in two rows a group is half as long, so the ribbon folds later, and never past its room", () => {
  assert.equal(groupWidth(6, RIBBON), 3 * RIBBON.tool + 2 * RIBBON.gap);
  assert.equal(groupWidth(5, RIBBON), groupWidth(6, RIBBON), "an odd one takes a column");
  assert.ok(foldedWidth(tools, 0, RIBBON_WORDS) > foldedWidth(tools, 0, RIBBON));
  for (let room = 0; room < 400; room += 7)
    for (const bar of [RIBBON, RIBBON_WORDS]) {
      const { shown, folded } = foldTools(tools, room, bar);
      if (shown.length) assert.ok(foldedWidth(shown, folded.length, bar) <= room, `room ${room}`);
    }
});

test("a ribbon's names come out only when every tool fits with its own, and asking again with them out says the same", () => {
  const shape = 3;
  const names = shape * (SHAPE_WORD_W - RIBBON.tool);
  for (let width = 400; width < 1600; width += 13) {
    const bare = ribbonRooms({ width, fixed: 520, groups: 3, shape, named: false });
    assert.deepEqual(ribbonRooms({ width, fixed: 520 + names, groups: 3, shape, named: true }), bare, `width ${width}`);
    if (showsNames(tools, bare.words)) assert.equal(foldTools(tools, bare.words, RIBBON_WORDS).folded.length, 0);
  }
  assert.equal(showsNames(tools, ribbonRooms({ width: 1500, fixed: 520, groups: 3, shape: 0, named: false }).words), false, "its shape folded away: no names");
  assert.equal(showsNames(tools, ribbonRooms({ width: 700, fixed: 520, groups: 3, shape, named: false }).words), false);
  assert.equal(showsNames(tools, ribbonRooms({ width: 1500, fixed: 520, groups: 3, shape, named: false }).words), true);
});
