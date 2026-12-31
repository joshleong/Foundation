/** A grid coming in (lib/arriving.ts): the nearest to the middle first, as many a frame as a frame has room for. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { nextIn, paceOf } from "../src/lib/arriving";

test("the cards nearest the middle of the view come first", () => {
  assert.deepEqual(nextIn([{ id: "far", far: 900 }, { id: "here", far: 10 }, { id: "near", far: 200 }], 2), ["here", "near"]);
  assert.deepEqual(nextIn([], 4), []);
});

test("a late frame halves how many come next, an easy one doubles it, and one always comes", () => {
  assert.equal(paceOf(8, 40), 4);
  assert.equal(paceOf(1, 400), 1);
  assert.equal(paceOf(4, 8), 8);
  assert.equal(paceOf(12, 8), 12);
  assert.equal(paceOf(5, 22), 5);
});
