import { test } from "node:test";
import assert from "node:assert/strict";
import { GESTURE_GAP_MS, PINCH_BREAKS, defaultWheelMode, gestureAction, guessGesture, newGesture, notePan, pinchStep, touchGesture, type WheelLike } from "../src/lib/wheel.ts";

const ev = (deltaY: number, extra: Partial<WheelLike> = {}): WheelLike =>
  ({ deltaY, deltaX: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...extra });

test("until someone chooses, a wheel zooms at once on small steps and full notches; on a Mac two fingers pan", () => {
  assert.equal(defaultWheelMode(true), "auto");
  for (const dy of [-6.25, 0.5, -33, 33, -100, 120]) {
    assert.equal(gestureAction(newGesture(), ev(dy), defaultWheelMode(false)), "zoom", `deltaY = ${dy}`);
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

test("a Mac mouse's wheel zooms in Auto, though its steps are small and fractional", () => {
  for (const dy of [4.000244140625, -4.000244140625, 12.0001220703125]) assert.equal(gestureAction(newGesture(), ev(dy), "auto"), "zoom", `deltaY = ${dy}`);
  // a trackpad's whole and fractional steps are still fingers
  for (const dy of [1, -4, 8, 6.25, 0.5]) assert.equal(gestureAction(newGesture(), ev(dy), "auto"), "pan", `deltaY = ${dy}`);
});

test("a swipe taken for a notch is a pan again at its next step; a notch stays a zoom", () => {
  const g = newGesture();
  guessGesture(g, "zoom");
  assert.equal(gestureAction(g, ev(100), "auto"), "zoom");
  assert.equal(gestureAction(g, ev(31), "auto"), "pan");
  assert.equal(gestureAction(g, ev(100), "auto"), "pan", "and it stays one");
});

test("a swipe delivered late by a stalled frame is still one gesture", () => {
  const g = newGesture();
  // the events' own times, 8 ms apart, however long the page took to hear of them
  assert.equal(touchGesture(g, 1000), true);
  assert.equal(touchGesture(g, 1008), false);
  assert.equal(touchGesture(g, 1008 + GESTURE_GAP_MS + 1), true);
});

test("the drift of two panning fingers never zooms; a pinch meant as one does, without a jump", () => {
  const g = newGesture();
  // four seconds of panning whose fingers spread 40 % along the way
  let t = 0;
  for (let i = 0; i < 250; i++, t += 16) {
    notePan(g, t);
    assert.equal(pinchStep(g, Math.exp(0.336 / 250), t), 1);
  }
  // then a real pinch out, 3 % a frame, while the pan's last steps still arrive
  const steps: number[] = [];
  for (let i = 0; i < 6; i++, t += 16) {
    notePan(g, t);
    steps.push(pinchStep(g, 1.03, t));
  }
  const held = steps.filter((s) => s === 1).length;
  assert.ok(held >= 1 && held <= Math.ceil(PINCH_BREAKS / Math.log(1.03)), `held ${held}`);
  assert.deepEqual(steps.slice(held), Array(6 - held).fill(1.03), "it follows the fingers from there");
});

test("a pinch with no pan before it zooms from its first step", () => {
  const g = newGesture();
  assert.equal(pinchStep(g, 1.01, 0), 1.01);
  notePan(g, 100);
  assert.equal(pinchStep(newGesture(), 0.99, 100), 0.99);
  assert.equal(pinchStep(g, 1.02, 110), 1.02, "and keeps going while the fingers slide");
});
