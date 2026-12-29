import assert from "node:assert/strict";
import { test } from "node:test";
import { walkOf } from "../src/shell/pathWalk";
import { curvePath } from "../src/neuron/roads";
import { polyline } from "../src/shell/wireGeometry";

const near = (a: number, b: number, by = 0.5) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);

test("a straight line and its corners: length, place and heading", () => {
  const w = walkOf("M 10 20 L 110 20 L 110 70")!;
  assert.equal(w.length, 150);
  assert.deepEqual(w.at(50), { x: 60, y: 20, turn: 0 });
  assert.deepEqual(w.at(125), { x: 110, y: 45, turn: 90 });
  // past either end it stays on the end
  assert.deepEqual([w.at(-5).x, w.at(999).y], [10, 70]);
});

test("a curve is as long as it is, and starts and ends where it says", () => {
  // a quarter circle of radius 100 as a cubic: 157.1 long
  const w = walkOf("M0 0C55.23 0 100 44.77 100 100")!;
  near(w.length, 157.08, 0.3);
  near(w.at(w.length / 2).x, 70.7);
  near(w.at(w.length / 2).turn, 45, 3);
  near(walkOf("M0 0Q50 0 50 50")!.length, 81.2, 0.3);
});

test("it reads every path our lines are written in", () => {
  assert.ok(walkOf(curvePath({ x: 0, y: 0 }, { x: 300, y: 120 }).d)!.length > 300);
  assert.ok(walkOf(polyline([{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 120, y: 40 }, { x: 200, y: 40 }]))!.length > 200);
});

test("a round corner turns the way it is drawn", () => {
  // right then down (sweep 1): the arc's middle is out toward the corner, not across it
  const down = walkOf("M 0 0 A 100 100 0 0 1 100 100")!;
  near(down.length, 157.08, 0.3);
  near(down.at(down.length / 2).x, 70.7);
  near(down.at(down.length / 2).y, 29.3);
  // down then right (sweep 0)
  const across = walkOf("M 0 0 A 100 100 0 0 0 100 100")!;
  near(across.at(across.length / 2).x, 29.3);
  near(across.at(across.length / 2).y, 70.7);
});

test("a path it can't read is said to be one", () => {
  for (const d of ["", "M0 0A5 7 0 0 1 9 9", "M0 0A5 5 0 1 1 9 9", "M0 0l5 5", "M0 0L5 5M9 9L20 20", "L5 5"]) assert.equal(walkOf(d), null, d);
});
