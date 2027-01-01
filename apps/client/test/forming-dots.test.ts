/** The dots a wait is drawn with (components/formingDots.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { dotAt, figureOf, formed, inShape, SHAPES, TURN } from "../src/components/formingDots.ts";

const lattice = (reach: number) => Array.from({ length: (2 * reach + 1) ** 2 }, (_, n) => [(n % (2 * reach + 1)) / reach - 1, Math.floor(n / (2 * reach + 1)) / reach - 1]);

test("the same words wait under the same dots, and others under others", () => {
  assert.deepEqual(figureOf("Opening the note…"), figureOf("Opening the note…"));
  const words = ["Opening the note…", "Opening the replay…", "Reading the model…", "Opening Foundation", "", "Reading bracket.step…"];
  assert.equal(new Set(words.map((w) => JSON.stringify(figureOf(w)))).size, words.length);
  for (const w of words) assert.deepEqual([...figureOf(w).order].sort(), [...SHAPES].sort(), "every shape has its turn");
});

test("every shape can be told from the others at each size it is drawn", () => {
  for (const reach of [2, 4, 6]) {
    const seen = SHAPES.map((s) => lattice(reach).map(([x, y]) => (inShape(s, x, y, 1 / reach, [0.4, 0.9, 0.6, 1, 0.3]) > 0.5 ? "#" : ".")).join(""));
    assert.equal(new Set(seen).size, SHAPES.length, `reach ${reach}`);
    for (const s of seen) assert.ok(s.includes("#") && s.includes("."), `reach ${reach}: ${s}`);
  }
});

test("the grid forms outward, and no dot jumps from one frame to the next", () => {
  assert.equal(formed(0, 0), 0);
  assert.ok(formed(0, 0.3) > formed(1, 0.3));
  assert.equal(formed(3, 3), 1);
  const f = figureOf("Opening Foundation");
  for (const [x, y] of lattice(4)) {
    let last = dotAt(f, x, y, 0.25, 0);
    for (let t = 1 / 60; t < TURN * 9; t += 1 / 60) {
      const v = dotAt(f, x, y, 0.25, t);
      assert.ok(v >= 0 && v <= 1);
      // a ripple's own first frame at the dot it starts from may be quick; that dot is lit
      if (f.from.every(([a, b]) => Math.hypot(x - a, y - b) > 0.35)) assert.ok(Math.abs(v - last) < 0.25, `(${x}, ${y}) at ${t.toFixed(2)}: ${last} → ${v}`);
      last = v;
    }
  }
});
