// The side menu's marks, pins and arrow keys (2026-12-24): lib/gridMarksLogic.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findIcons, flipPin, iconForName, keepMarks, MAX_PINS, readMarks, treeKey } from "../src/lib/gridMarksLogic.ts";
import { ICON_GROUPS, ICON_PATHS } from "../src/lib/gridIconPaths.ts";

test("every icon offered is drawn, and offered once", () => {
  const offered = ICON_GROUPS.flatMap((g) => g.icons);
  assert.equal(new Set(offered).size, offered.length);
  for (const i of offered) assert.match(ICON_PATHS[i], /^[mM]/, i);
});

test("a mark is kept as words and read back; what isn't known any more is left out", () => {
  const marks = { roof: { icon: "sun", tint: "amber" }, plan: { tint: "teal" }, lab: { icon: "flask-conical" } } as const;
  assert.deepEqual(readMarks(keepMarks(marks)), marks);
  assert.deepEqual(readMarks({ a: ["no-such-icon", "mauve"], b: ["constructor"], c: ["sun", "mauve"] }), { c: { icon: "sun" } });
});

test("a grid's name suggests its icon by whole words only", () => {
  assert.equal(iconForName("Solar roof"), "sun");
  assert.equal(iconForName("PCB_review"), "circuit-board");
  assert.equal(iconForName("Fantasy league"), null);
  assert.equal(iconForName("Untitled"), null);
  assert.equal(iconForName(undefined), null);
});

test("icons are found by name, group or meaning", () => {
  const found = (q: string) => findIcons(ICON_GROUPS, q).flatMap((g) => g.icons);
  assert.ok(found("money").includes("wallet"));
  assert.ok(found("  ROBOT ").includes("bot"));
  assert.deepEqual(found("zzzz"), []);
  assert.equal(findIcons(ICON_GROUPS, ""), ICON_GROUPS);
});

test("pins go on at the foot, come off, and stop at the most the server keeps", () => {
  assert.deepEqual(flipPin(["a"], "b"), ["a", "b"]);
  assert.deepEqual(flipPin(["a", "b"], "a"), ["b"]);
  const full = Array.from({ length: MAX_PINS }, (_, i) => `g${i}`);
  assert.equal(flipPin(full, "new").length, MAX_PINS);
  assert.ok(flipPin(full, "new").includes("new"));
});

test("the arrow keys walk, open, step in, fold and step out", () => {
  const rows = [{ depth: 0, open: true }, { depth: 1 }, { depth: 1, open: false }, { depth: 0 }];
  assert.deepEqual(treeKey(rows, 0, "ArrowDown"), { to: 1 });
  assert.equal(treeKey(rows, 0, "ArrowUp"), null);
  assert.deepEqual(treeKey(rows, 0, "End"), { to: 3 });
  assert.deepEqual(treeKey(rows, 0, "ArrowRight"), { to: 1 });
  assert.deepEqual(treeKey(rows, 2, "ArrowRight"), { fold: true });
  assert.deepEqual(treeKey(rows, 0, "ArrowLeft"), { fold: true });
  assert.deepEqual(treeKey(rows, 2, "ArrowLeft"), { to: 0 });
  assert.equal(treeKey(rows, 3, "ArrowRight"), null);
  assert.equal(treeKey(rows, 1, "a"), null);
});
