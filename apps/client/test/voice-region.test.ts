import { test } from "node:test";
import assert from "node:assert/strict";
import { adjust, rectangle } from "../src/shell/VoiceRegion";

const frame = { width: 440, height: 156 };

test("resizing a click at the bottom right keeps the minimum crop inside the picture", () => {
  const point = { x: 439, y: 155 };
  const click = rectangle(point, point);
  assert.deepEqual(adjust(click, frame, 8, 0, true), { x: 432, y: 148, width: 8, height: 8 });
});

test("resizing cannot make a picture smaller than the minimum into a usable crop", () => {
  const tiny = { width: 6, height: 4 };
  const box = { x: 0, y: 0, ...tiny };
  assert.deepEqual(adjust(box, tiny, 8, 0, true), box);
});

test("keyboard resizing keeps the top left fixed and stops at eight pixels or the frame edge", () => {
  const box = { x: 425, y: 141, width: 10, height: 10 };
  assert.deepEqual(adjust(box, frame, -8, -8, true), { ...box, width: 8, height: 8 });
  assert.deepEqual(adjust(box, frame, 8, 8, true), { ...box, width: 15, height: 15 });
  assert.deepEqual(adjust(box, frame, 1, 0, true), { ...box, width: 11 });
});

test("moving a reversed drag clamps to each edge without changing its size", () => {
  const box = rectangle({ x: 120, y: 70 }, { x: 20, y: 30 });
  assert.deepEqual(box, { x: 20, y: 30, width: 100, height: 40 });
  assert.deepEqual(adjust(box, frame, -30, -40, false), { ...box, x: 0, y: 0 });
  assert.deepEqual(adjust(box, frame, 400, 150, false), { ...box, x: 340, y: 116 });
  assert.deepEqual(adjust(box, frame, -1, 1, false), { ...box, x: 19, y: 31 });
});
