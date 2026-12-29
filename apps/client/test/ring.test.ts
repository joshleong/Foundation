import { test } from "node:test";
import assert from "node:assert/strict";
import { arrange, ringFits, RING_FROM, type Spot } from "../src/panels/ring";

const ring = (count: number, w: number, h: number) => {
  const a = arrange(count, w, h);
  assert.equal(a.kind, "ring", `${count} on ${w}x${h}`);
  return a as { kind: "ring"; size: number; spots: Spot[] };
};

test("a few people, or a short or narrow card, stand in the row at the foot", () => {
  assert.equal(arrange(RING_FROM - 1, 700, 900).kind, "row");
  assert.equal(arrange(20, 560, 420).kind, "row");
  assert.equal(arrange(20, 1400, 700).kind, "row", "wide, not tall");
  assert.equal(arrange(12, 300, 900).kind, "row");
  assert.equal(arrange(0, 700, 900).kind, "row");
});

test("many people on a tall card stand round its edges, on the card and clear of its top", () => {
  for (const [n, w, h] of [[9, 480, 600], [14, 700, 820], [16, 700, 820], [22, 900, 1100]]) {
    const { spots, size } = ring(n, w, h);
    assert.equal(spots.length, n);
    assert.ok(size >= 46 && size <= 118);
    for (const s of spots) {
      assert.ok(s.x >= 0 && s.x <= w && s.y <= h && s.y >= 100, JSON.stringify(s));
      // they lean in, never out of the card
      assert.ok(Math.sign(s.turn) !== Math.sign(s.x - w / 2) || Math.abs(s.x - w / 2) < 1e-6);
    }
    assert.ok(spots.some((s) => s.x < w * 0.1) && spots.some((s) => s.x > w * 0.9), "both sides are used");
    // no two stand on each other
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > size * 0.7)));
  }
});

test("the first spots are the foot's middle, upright, and both halves mirror each other", () => {
  const { spots } = ring(13, 700, 820);
  assert.ok(Math.abs(spots[0].x - 350) < 1e-9 && Math.abs(spots[0].turn) < 1e-9 && spots[0].y === 820);
  for (let i = 1; i < 13; i += 2) {
    assert.ok(Math.abs(spots[i].x + spots[i + 1].x - 700) < 1e-6);
    assert.ok(Math.abs(spots[i].turn + spots[i + 1].turn) < 1e-6);
  }
});

test("more people than its edges hold go back to rows", () => {
  assert.equal(arrange(80, 480, 600).kind, "row");
  assert.ok(ringFits(700, 820) && !ringFits(560, 420));
});
