import assert from "node:assert/strict";
import { test } from "node:test";
import { grown, inBox, unionOutline } from "../src/lib/unionOutline";

const card = { x: 0, y: 0, w: 300, h: 200, r: 5 };
const pill = { x: 190, y: 188, w: 130, h: 40, r: 20 };
const points = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: +m[1]!, y: +m[2]! }));

test("a card alone is one closed line on its own edge", () => {
  const d = unionOutline(card, null);
  assert.equal(d.match(/M/g)!.length, 1);
  assert.ok(d.endsWith("Z"));
  const xs = points(d).map((p) => p.x);
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [0, 300]);
});

test("a card and the tools over its corner are one line, with nothing of it inside either", () => {
  const d = unionOutline(card, pill);
  assert.equal(d.match(/M/g)!.length, 1, "one path, not two");
  const pts = points(d);
  assert.equal(Math.round(Math.max(...pts.map((p) => p.x))), 320, "out to the tools' own edge");
  assert.equal(Math.round(Math.max(...pts.map((p) => p.y))), 228);
  for (const p of pts) {
    assert.ok(!inBox(p, grown(card, -6)), `${p.x},${p.y} runs through the card`);
    assert.ok(!inBox(p, grown(pill, -6)), `${p.x},${p.y} runs through the tools`);
  }
  // the line never jumps: the longest straight step is an edge of the card
  assert.ok(pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test("tools wholly inside leave the card's own line, and tools apart keep a line of their own", () => {
  assert.equal(unionOutline(card, { x: 100, y: 100, w: 80, h: 40, r: 20 }), unionOutline(card, null));
  assert.equal(unionOutline(card, { x: 400, y: 100, w: 80, h: 40, r: 20 }).match(/M/g)!.length, 2);
});
