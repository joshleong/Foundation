/** Rest is counted in the frames the page drew (lib/still.ts): a stalled frame is not a pause. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { whenStill } from "../src/lib/still";

function clock() {
  let now = 0;
  let next: ((now: number) => void) | null = null;
  return {
    now: () => now,
    frame: (fn: (now: number) => void) => ((next = fn), 1),
    cancel: () => void (next = null),
    /** draw one frame that took `ms` */
    draw(ms: number) {
      now += ms;
      const fn = next;
      next = null;
      fn?.(now);
    },
    waiting: () => next !== null,
  };
}

test("it runs once, after that much rest", () => {
  const c = clock();
  let ran = 0;
  const s = whenStill(160, () => ran++, c);
  s.moved();
  for (let i = 0; i < 9; i++) c.draw(16);
  assert.equal(ran, 0);
  c.draw(16);
  assert.equal(ran, 1);
  assert.equal(c.waiting(), false, "nothing runs at rest");
});

test("moving starts the count again", () => {
  const c = clock();
  let ran = 0;
  const s = whenStill(160, () => ran++, c);
  for (let i = 0; i < 60; i++) {
    s.moved();
    c.draw(16);
  }
  assert.equal(ran, 0);
});

test("one frame that stalled longer than the rest is not a rest", () => {
  const c = clock();
  let ran = 0;
  const s = whenStill(160, () => ran++, c);
  s.moved();
  c.draw(210);
  c.draw(16);
  assert.equal(ran, 0, "the gesture's next step is still on its way");
  s.moved();
  for (let i = 0; i < 9; i++) c.draw(16);
  assert.equal(ran, 0);
  c.draw(16);
  assert.equal(ran, 1);
});

test("stopped, it never runs", () => {
  const c = clock();
  let ran = 0;
  const s = whenStill(40, () => ran++, c);
  s.moved();
  s.stop();
  c.draw(100);
  assert.equal(ran, 0);
});
