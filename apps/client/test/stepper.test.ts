/**
 * The Stepper's arithmetic (components/stepperMath.ts, 2026-12-06): − and + walk a grid, a typed value is kept
 * as typed inside its bounds, and a range may be open at either end.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { clampTo, parseEntry, stepFor, stepValue } from "../src/components/stepperMath";

test("a step is the size the value is written in", () => {
  assert.equal(stepFor(120), 1);
  assert.equal(stepFor(0.4), 0.1);
  assert.equal(stepFor(6.35), 0.01);
  assert.equal(stepFor("900"), 1);
  assert.equal(stepFor(0.000001), 0.0001); // never finer than four places
  assert.equal(stepFor("words"), 1);
  assert.equal(stepFor(undefined), 1);
});

test("stepping walks the grid without floating-point dust", () => {
  const r = { min: 0.4, max: 12, step: 0.1 };
  assert.equal(stepValue(0.7, 1, r), 0.8);
  assert.equal(stepValue(0.1 + 0.2, 1, { step: 0.1 }), 0.4);
  assert.equal(stepValue(3.2, 10, r), 4.2);
  assert.equal(stepValue(3.2, -1, r), 3.1);
});

test("from off the grid the first step goes to the next line that way", () => {
  const r = { step: 0.1 };
  assert.equal(stepValue(0.45, 1, r), 0.5);
  assert.equal(stepValue(0.45, -1, r), 0.4);
  assert.equal(stepValue(6.35, 1, { step: 1 }), 7);
  assert.equal(stepValue(6.35, -1, { step: 1 }), 6);
});

test("a step stops at an end the range has, and goes on where it has none", () => {
  assert.equal(stepValue(12, 1, { min: 1, max: 12, step: 1 }), 12);
  assert.equal(stepValue(1, -1, { min: 1, max: 12, step: 1 }), 1);
  assert.equal(stepValue(0, -1, { step: 1 }), -1);
  assert.equal(stepValue(11.5, 10, { min: 1, max: 12, step: 1 }), 12);
  // the grid starts at the low end: by 2 from 5901 stays odd
  assert.equal(stepValue(5901, 1, { min: 5901, step: 2 }), 5903);
});

test("a typed value is kept as typed inside its bounds, never snapped", () => {
  assert.equal(clampTo(0.45, { min: 0.4, max: 12, step: 0.1 }), 0.45);
  assert.equal(clampTo(40, { min: 0.4, max: 12, step: 0.1 }), 12);
  assert.equal(clampTo(-3, { min: 0.4, max: 12, step: 0.1 }), 0.4);
  assert.equal(clampTo(-3, { step: 1 }), -3);
  assert.equal(clampTo(6.355, { step: 1 }), 6.355);
});

test("what was typed is read as a number, or not at all", () => {
  assert.equal(parseEntry(" 3,5 "), 3.5);
  assert.equal(parseEntry("−2"), -2);
  assert.equal(parseEntry("1e3"), 1000);
  assert.equal(parseEntry(""), null);
  assert.equal(parseEntry("-"), null);
  assert.equal(parseEntry("12mm"), null);
  assert.equal(parseEntry("Infinity"), null);
});
