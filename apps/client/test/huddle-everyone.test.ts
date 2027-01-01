/** Everyone who can be asked into a huddle, as one row that scrolls: only the part in the frame is drawn (src/panels/everyone.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { frameOf, SPARE } from "../src/panels/everyone";

test("only who is in the frame is drawn, with a few spare either side", () => {
  const pitch = 100, width = 500, count = 40;
  for (let at = 0; at <= count * pitch - width; at += 37) {
    const { from, to } = frameOf(at, width, pitch, count);
    assert.ok(from * pitch <= at && to * pitch >= Math.min(count * pitch, at + width), `the frame is full at ${at}`);
    assert.ok(to - from <= width / pitch + 2 * SPARE + 3, `${to - from} drawn at ${at}`);
    assert.equal(from % 2, 0);
  }
});

test("the ends, a short row, and a row that has not been measured", () => {
  assert.deepEqual(frameOf(0, 500, 100, 3), { from: 0, to: 3 });
  assert.equal(frameOf(3500, 500, 100, 40).to, 40);
  // the search left fewer than the scroll had gone past
  assert.deepEqual(frameOf(3500, 500, 100, 1), { from: 0, to: 1 });
  assert.deepEqual(frameOf(0, 0, 0, 40), { from: 0, to: 12 });
});
