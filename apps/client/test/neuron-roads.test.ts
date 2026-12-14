/**
 * The neuron view's roads and floating nodes (neuron/roads.ts): a lead, one S-curve, a lead in;
 * ports in the nodes' own order; nodes scattered, spread, and kept in their field.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { clampTo, curvePath, fieldBottom, floatNodes, portYs } from "../src/neuron/roads.ts";
import { fieldsOf, MAX_FIELDS } from "../src/neuron/carries.ts";

/** the numbers of a path, in order */
const nums = (d: string) => d.replace(/[MLC]/g, " ").trim().split(/\s+/).map(Number);

test("a road is a straight lead, one S-curve level at both ends, and a straight lead in (2026-12-11, row 12s)", () => {
  const { d, leadIn, leadOut } = curvePath({ x: 100, y: 100 }, { x: 600, y: 220 }, { leadOut: 18, leadIn: 150 });
  assert.equal(d.replace(/[^MLC]/g, ""), "MLCL");
  assert.equal(leadIn, 150);
  assert.equal(leadOut, 18);
  const n = nums(d);
  assert.deepEqual(n.slice(0, 4), [100, 100, 118, 100], "out level from the source");
  assert.equal(n[5], 100, "the curve leaves level");
  assert.equal(n[7], 220, "and arrives level");
  assert.deepEqual(n.slice(8), [450, 220, 600, 220], "the lead in, where its words ride");
});

test("a short or steep run: the leads give way so the curve keeps room to bend", () => {
  const steep = curvePath({ x: 0, y: 0 }, { x: 200, y: 400 }, { leadOut: 20, leadIn: 150 });
  assert.ok(steep.leadIn + steep.leadOut < 140, "the leads gave way");
  assert.ok(steep.leadIn > 90, "the lead in, where the words ride, kept most of its length");
  const n = nums(steep.d);
  assert.ok(n[8] - n[2] >= 79.9, "four tenths of the run is curve for a climb this steep");
  // level: the curve is a straight line, and the leads keep their length
  const level = curvePath({ x: 0, y: 5 }, { x: 300, y: 5 }, { leadOut: 20, leadIn: 150 });
  assert.equal(level.leadIn, 150);
  assert.ok(nums(level.d).filter((_, i) => i % 2 === 1).every((y) => y === 5));
  // no run at all: nothing breaks
  assert.equal(curvePath({ x: 10, y: 0 }, { x: 10, y: 80 }).d.replace(/[^MLC]/g, ""), "MLCL");
});

test("ports sit in the nodes' own order, evenly about the subject, inside the band", () => {
  const band = { top: 100, bottom: 500, centre: 300 };
  // three nodes given out of order: the highest node gets the highest port
  assert.deepEqual(portYs([400, 50, 220], band, 56), [356, 244, 300]);
  assert.deepEqual(portYs([10], band, 56), [300]);
  assert.deepEqual(portYs([], band), []);
  // more than fit at the full pitch: they close up, and none leaves the band
  const many = portYs(Array.from({ length: 12 }, (_, i) => i * 10), band, 56);
  assert.equal(Math.min(...many), 100);
  assert.equal(Math.max(...many), 500);
  // a subject near the top of its band: the ports slide down to stay inside it
  assert.deepEqual(portYs([0, 1, 2], { top: 100, bottom: 500, centre: 110 }, 56), [100, 156, 212]);
});

test("nodes float: one under the other, each drifted sideways, spread when there is height to spare, kept in their field", () => {
  const at = floatNodes([80, 120, 60], { w: 520, h: 900, nodeW: 260, reserve: 170, top: 44, gap: 18 });
  assert.equal(new Set(at.map((p) => p.x)).size, 3, "not a column");
  assert.ok(at.every((p) => p.x >= 0 && p.x <= 520 - 260 - 170));
  assert.ok(at[1].y >= at[0].y + 80 + 18 && at[2].y >= at[1].y + 120 + 18, "none over another");
  assert.ok(at[0].y > 44, "air above the first when there is height to spare");
  assert.ok(fieldBottom([80, 120, 60], at) <= 900);
  // no room to drift: a column, from the top, with only the gap between
  const tight = floatNodes([80, 80], { w: 400, h: 100, nodeW: 260, reserve: 170, top: 44, gap: 18 });
  assert.deepEqual(tight, [{ x: 0, y: 44 }, { x: 0, y: 142 }]);
  assert.deepEqual(clampTo({ x: -40, y: 5000 }, { w: 200, h: 100 }, { w: 500, h: 600 }), { x: 8, y: 492 });
});

test("a strand bows off its road and comes back to the same ends: it starts and stops where the road does", () => {
  const a = { x: 0, y: 100 };
  const b = { x: 300, y: 40 };
  const road = curvePath(a, b).d;
  const strand = curvePath(a, b, { bow: 9 }).d;
  const ends = (d: string) => [d.split(" L")[0], d.split(" L").at(-1)];
  assert.deepEqual(ends(strand), ends(road));
  assert.notEqual(strand, road);
});

test("a road draws one strand per field it carries: a table's columns, a record's keys, else one line", () => {
  assert.equal(fieldsOf(undefined), 1);
  assert.equal(fieldsOf("words"), 1);
  assert.equal(fieldsOf(42), 1);
  assert.equal(fieldsOf({ a: 1, b: 2, c: 3 }), 3);
  assert.equal(fieldsOf([{ part: "x", qty: 1 }]), 2);
  assert.equal(fieldsOf([["part", "name", "vendor", "status", "qty"], ["a", "b", "c", "d", 1]]), 5);
  assert.equal(fieldsOf([]), 1);
  assert.equal(fieldsOf(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i, i]))), MAX_FIELDS);
});
