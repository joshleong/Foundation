/**
 * The side menu's own order for grids (lib/gridOrderLogic.ts, 2026-12-15): kept ids first as kept, the rest by name;
 * a grid placed before or after another; and where a pointer over a row would drop what's held.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ordered, orderedIds, orderedPaths, placeBeside, placePath, sortedRows, zoneOf } from "../src/lib/gridOrderLogic";

const rows = [
  { id: "a", name: "Alpha" },
  { id: "b", name: "Bravo" },
  { id: "c", name: "Charlie" },
  { id: "d", name: "Delta" },
];

test("with no order kept, rows stand by name", () => {
  assert.deepEqual(ordered(rows, undefined).map((r) => r.id), ["a", "b", "c", "d"]);
});

test("kept rows stand as kept; ones the order doesn't name come after, by name", () => {
  assert.deepEqual(ordered(rows, ["c", "a", "gone"]).map((r) => r.id), ["c", "a", "b", "d"]);
});

test("a row placed before or after another moves there, once", () => {
  assert.deepEqual(placeBeside(["a", "b", "c", "d"], "d", "b", "before"), ["a", "d", "b", "c"]);
  assert.deepEqual(placeBeside(["a", "b", "c", "d"], "a", "c", "after"), ["b", "c", "a", "d"]);
  // from another parent: it joins this list
  assert.deepEqual(placeBeside(["a", "b"], "x", "a", "after"), ["a", "x", "b"]);
});

test("over a row: its top and bottom edges place beside it, its middle puts it inside", () => {
  assert.equal(zoneOf(102, 100, 30, true), "before");
  assert.equal(zoneOf(115, 100, 30, true), "inside");
  assert.equal(zoneOf(128, 100, 30, true), "after");
  // a row that can't hold it (a page, an app): only above or below
  assert.equal(zoneOf(112, 100, 30, false), "before");
  assert.equal(zoneOf(118, 100, 30, false), "after");
});

test("sorting by name or by last change never rewrites the order you dragged", () => {
  const dated = [
    { id: "a", name: "alpha 10", updated_at: 1 },
    { id: "b", name: "Alpha 9", updated_at: 3 },
    { id: "c", name: "beta", updated_at: 2 },
  ];
  const kept = ["c", "a", "b"];
  assert.deepEqual(sortedRows(dated, kept, "manual").map((r) => r.id), ["c", "a", "b"]);
  assert.deepEqual(sortedRows(dated, kept, "name").map((r) => r.id), ["b", "a", "c"]); // 9 before 10, case aside
  assert.deepEqual(sortedRows(dated, kept, "changed").map((r) => r.id), ["b", "c", "a"]);
  assert.deepEqual(kept, ["c", "a", "b"]);
});

test("kind groups stand as kept, the rest in their own order", () => {
  assert.deepEqual(orderedIds(["grid", "deck", "app", "page"], ["app", "grid"]), ["app", "grid", "deck", "page"]);
  assert.deepEqual(orderedIds(["grid", "deck"], undefined), ["grid", "deck"]);
});

test("a section moves among its siblings and takes what is inside it along", () => {
  const paths = ["", "Design", "Apps", "Apps › Ideas", "Daily digest"];
  assert.deepEqual(orderedPaths(paths, undefined), ["", "Apps", "Apps › Ideas", "Daily digest", "Design"]);
  const kept = placePath(paths, undefined, "Design", "Apps", "before");
  assert.deepEqual(orderedPaths(paths, kept), ["", "Design", "Apps", "Apps › Ideas", "Daily digest"]);
  // nested ones only among their own siblings
  const k2 = placePath([...paths, "Apps › Backlog"], kept, "Apps › Ideas", "Apps › Backlog", "after");
  assert.deepEqual(orderedPaths([...paths, "Apps › Backlog"], k2), ["", "Design", "Apps", "Apps › Backlog", "Apps › Ideas", "Daily digest"]);
});
