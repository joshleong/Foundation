/**
 * The camera's zoom comes to rest without a jump (physics/spring.ts presets.zoom): what the last step skips is
 * under half a pixel at the far edge of a large grid, and it never swings past where it was sent.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Spring, presets } from "../src/physics/spring";

/** the grid's far edge, from the point the zoom holds still */
const EDGE = 10_000;

for (const [from, to] of [[1, 0.12], [0.12, 1], [0.5, 0.4], [1, 4]] as const) {
  test(`${from} to ${to}`, () => {
    const s = new Spring(from, presets.zoom);
    const seen: number[] = [];
    s.onChange((v) => void seen.push(v));
    s.to(to);
    for (let i = 0; i < 600 && s.restless; i++) s.step(1 / 60);
    assert.equal(s.value, to);
    const last = Math.abs(seen.at(-1)! - seen.at(-2)!) * EDGE;
    assert.ok(last < 0.5, `the last step moves the edge ${last.toFixed(2)} px`);
    const past = Math.max(...seen.map((v) => (v - to) * Math.sign(to - from))) / Math.abs(to - from);
    assert.ok(past < 0.001, `it goes ${(past * 100).toFixed(2)} % past`);
    assert.ok(seen.length < 90, `${seen.length} frames`);
  });
}
