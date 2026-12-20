import { test } from "node:test";
import assert from "node:assert/strict";
import { gestureAction, newGesture, touchGesture, wheelMode, type WheelLike } from "../src/lib/wheel.ts";

const ev = (deltaY: number, extra: Partial<WheelLike> = {}): WheelLike =>
  ({ deltaY, deltaX: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...extra });

test("the default zooms immediately on small steps and full notches in either direction", () => {
  for (const dy of [-6.25, 0.5, -33, 33, -100, 120]) {
    assert.equal(gestureAction(newGesture(), ev(dy), wheelMode()), "zoom", `deltaY = ${dy}`);
  }
});

test("Auto pans from a vertical start through a flick and its momentum", () => {
  const g = newGesture();
  for (const dy of [2, 6.25, 45, 120, 100, 0.25]) assert.equal(gestureAction(g, ev(dy), "auto"), "pan");
  assert.equal(gestureAction(g, ev(-3, { ctrlKey: true }), "auto"), "zoom");
  assert.equal(gestureAction(g, ev(1), "auto"), "pan");
});

test("only an ambiguous vertical pixel notch waits for a second sample", () => {
  const g = newGesture();
  touchGesture(g, 0);
  assert.equal(gestureAction(g, ev(100), "auto"), "wait");
  assert.equal(gestureAction(g, ev(75, { deltaX: 1 }), "auto"), "pan");
  touchGesture(g, 300);
  assert.equal(gestureAction(g, ev(3, { deltaMode: 1 }), "auto"), "zoom");
  assert.equal(gestureAction(newGesture(), ev(120, { metaKey: true }), "auto"), "zoom");
  assert.equal(gestureAction(newGesture(), ev(100, { shiftKey: true }), "auto"), "pan");
  assert.equal(gestureAction(newGesture(), ev(100), "pan"), "pan");
  assert.equal(gestureAction(newGesture(), ev(1), "zoom"), "zoom");
});
