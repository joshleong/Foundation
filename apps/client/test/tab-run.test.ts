/** Typing a table row by row: Tab along, Enter back under where the row began. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { enterCol, tabbed } from "../src/lib/tabRun";

test("Enter after a run of Tabs goes back under the column it began in", () => {
  let run = tabbed(null, 1, 4, 2);
  run = tabbed(run, 2, 4, 3);
  assert.equal(enterCol(run, 3, 4), 1);
});

test("Enter with no run, or after another cell was picked, stays in its column", () => {
  assert.equal(enterCol(null, 3, 4), 3);
  const run = tabbed(null, 1, 4, 2);
  assert.equal(enterCol(run, 5, 4), 5, "another column");
  assert.equal(enterCol(run, 2, 6), 2, "another row");
});

test("a Tab from a cell picked elsewhere begins a new run", () => {
  const run = tabbed(tabbed(null, 0, 0, 1), 4, 2, 5);
  assert.equal(enterCol(run, 5, 2), 4);
});

test("Shift+Tab keeps the run, and going back past its start moves the start", () => {
  const run = tabbed(tabbed(null, 1, 0, 2), 2, 0, 1);
  assert.equal(enterCol(run, 1, 0), 1);
  assert.equal(enterCol(tabbed(run, 1, 0, 0), 0, 0), 0);
});
