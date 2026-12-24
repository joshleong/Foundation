/**
 * Where data lines run (DESIGN.md §5.1 rules 5a, 7b, 11 and 12), checked on the plan the grid and the design page draw.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { planLines, type PlanLine } from "../src/shell/linePlan.ts";
import { pipeCrossings, type P, type Rect } from "../src/shell/wireGeometry.ts";

const box = (x: number, y: number, w = 300, h = 200): Rect => ({ x, y, w, h });
const yard = (cards: Record<string, Rect>, pairs: Array<[string, string]>, bounds?: Rect) => {
  const lines: PlanLine[] = pairs.map(([from, to]) => ({ id: `${from}>${to}`, from: { card: from, rect: cards[from] }, to: { card: to, rect: cards[to] } }));
  return planLines({ lines, cards: Object.values(cards), bounds });
};
const bends = (pts: P[]) => {
  // a 45° step is one bend on the way, so count changes of the straight runs' direction
  const straight = pts.slice(1).map((p, i) => ({ dx: Math.abs(p.x - pts[i].x), dy: Math.abs(p.y - pts[i].y) })).filter((s) => (s.dx < 0.5) !== (s.dy < 0.5));
  return straight.slice(1).filter((s, i) => s.dx < 0.5 !== straight[i].dx < 0.5).length;
};
const length = (pts: P[]) => pts.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);
/** does a road run through a card (a point of it more than 1 px inside)? */
const through = (pts: P[], r: Rect) => {
  for (let i = 1; i < pts.length; i++)
    for (let t = 0; t <= 1; t += 0.01) {
      const x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t;
      const y = pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t;
      if (x > r.x + 1 && x < r.x + r.w - 1 && y > r.y + 1 && y < r.y + r.h - 1) return true;
    }
  return false;
};

test("a table under its chart reaches straight up, not out of its side and round", () => {
  const cards = { chart: box(0, 0, 500, 300), table: box(40, 380) };
  const l = yard(cards, [["table", "chart"]]).get("table>chart")!;
  assert.equal(l.from, "top");
  assert.equal(l.to, "bottom");
  assert.equal(l.pts.length, 2);
  assert.ok(Math.abs(l.pts[0].x - l.pts[1].x) < 0.01);
  assert.ok(Math.abs(length(l.pts) - 80) < 0.01);
});

test("a table beside its chart runs straight across", () => {
  const l = yard({ table: box(0, 0), chart: box(400, 30) }, [["table", "chart"]]).get("table>chart")!;
  assert.deepEqual([l.from, l.to], ["right", "left"]);
  assert.equal(l.pts.length, 2);
});

test("cards that touch get a short link, whichever side they touch on", () => {
  for (const [other, from] of [[box(302, 0), "right"], [box(-302, 0), "left"], [box(0, 204), "bottom"], [box(0, -204), "top"]] as const) {
    const l = yard({ a: box(0, 0), b: other }, [["a", "b"]]).get("a>b")!;
    assert.equal(l.from, from);
    assert.equal(l.pts.length, 2);
    assert.ok(length(l.pts) <= 6);
  }
});

test("a stack feeding one card gathers into one trunk that ends once", () => {
  const cards = { a: box(0, 0), b: box(0, 240), c: box(0, 480), all: box(700, 240) };
  const plan = yard(cards, [["a", "all"], ["b", "all"], ["c", "all"]]);
  const at = [...plan.values()].map((l) => l.pts[l.pts.length - 1]);
  for (const p of at) assert.deepEqual(p, at[0]);
  // the trunk is drawn once: one line owns the arrival, the others join it on the way
  assert.equal([...plan.values()].filter((l) => l.ends).length, 1);
  for (const l of plan.values()) {
    assert.ok(l.starts);
    assert.ok(bends(l.pts) <= 2, `${bends(l.pts)} bends`);
    if (!l.ends) assert.ok(length(l.own) < length(l.pts) - 200);
  }
});

test("a table feeding two charts leaves once and goes round the one in between", () => {
  const cards = { table: box(100, 100), one: box(500, 100, 400, 300), two: box(1000, 100, 400, 300) };
  const plan = yard(cards, [["table", "one"], ["table", "two"]], box(0, 0, 1500, 900));
  const [one, two] = [plan.get("table>one")!, plan.get("table>two")!];
  assert.deepEqual(one.pts[0], two.pts[0]);
  assert.equal(one.pts.length, 2);
  assert.ok(!through(two.pts, cards.one));
  assert.ok(two.pts.every((p) => p.y >= 0 && p.y <= 900));
});

test("a line never runs through a card while there is a way round, and takes no long detour", () => {
  // a made-up section of 5 × 5 cards with a line between every pair three apart
  const cards: Record<string, Rect> = {};
  for (let c = 0; c < 5; c++) for (let r = 0; r < 5; r++) cards[`${c}${r}`] = box(40 + c * 380, 40 + r * 280, 300 - ((c * 7 + r * 13) % 5) * 20, 200 - ((c * 5 + r * 3) % 4) * 20);
  const ids = Object.keys(cards);
  const pairs = ids.flatMap((a, i) => (ids[i + 7] ? [[a, ids[i + 7]] as [string, string]] : []));
  const plan = yard(cards, pairs, box(0, 0, 2000, 1500));
  assert.equal(plan.size, pairs.length);
  for (const [a, b] of pairs) {
    const l = plan.get(`${a}>${b}`)!;
    for (const id of ids) assert.ok(!through(l.pts, cards[id]), `${a}>${b} through ${id}`);
    const [p, q] = [l.pts[0], l.pts[l.pts.length - 1]];
    const plain = Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
    assert.ok(length(l.pts) < plain + 260, `${a}>${b}: ${Math.round(length(l.pts))} for ${Math.round(plain)}`);
  }
});

test("a line that joins a trunk ends on it: nothing at rest stops short or runs past", () => {
  // the design page's stack, whose trunk turns right where the first table's line comes down to it
  const cards = { a: box(24, 208, 150, 84), b: box(24, 308, 150, 84), c: box(24, 408, 150, 84), note: box(222, 224, 110, 84), all: box(392, 350, 150, 100) };
  const plan = [...yard(cards, [["a", "all"], ["b", "all"], ["c", "all"]], box(0, 28, 894, 492)).values()];
  const off = (p: P, pts: P[]) => {
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const l = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l));
      best = Math.min(best, Math.hypot(p.x - a.x - (b.x - a.x) * t, p.y - a.y - (b.y - a.y) * t));
    }
    return best;
  };
  for (const l of plan) if (!l.ends) {
    const tip = l.own[l.own.length - 1];
    assert.ok(plan.some((o) => o !== l && off(tip, o.own) < 1), JSON.stringify(l.own));
  }
});

test("a step barely longer than its two turns is one clean diagonal, with no kink in it", () => {
  const l = yard({ table: box(24, 44, 150, 104), one: box(222, 44, 190, 124), two: box(460, 44, 190, 124) }, [["table", "one"], ["table", "two"]], box(0, 28, 894, 492)).get("table>two")!;
  for (let i = 1; i < l.pts.length - 2; i++) assert.ok(Math.hypot(l.pts[i + 1].x - l.pts[i].x, l.pts[i + 1].y - l.pts[i].y) >= 10, JSON.stringify(l.pts));
});

test("a typed port keeps its place", () => {
  const a = box(0, 0);
  const b = box(100, 400);
  const l = planLines({ lines: [{ id: "w", from: { card: "a", rect: a, port: { side: "right", at: { x: 300, y: 80 } } }, to: { card: "b", rect: b } }], cards: [a, b] }).get("w")!;
  assert.deepEqual(l.pts[0], { x: 300, y: 80 });
  assert.equal(l.from, "right");
});

test("lines that leave or arrive together don't tunnel under each other", () => {
  const cards = { a: box(0, 0), b: box(0, 240), c: box(0, 480), all: box(700, 240) };
  const plan = yard(cards, [["a", "all"], ["b", "all"], ["c", "all"]]);
  const cross = pipeCrossings([...plan].map(([id, l]) => ({ id, points: l.pts })));
  assert.equal([...cross.values()].flat().length, 0);
});

test("the same cards give the same lines, whatever order the lines come in", () => {
  const cards = { a: box(0, 0), b: box(500, 300), c: box(0, 600) };
  const pairs: Array<[string, string]> = [["a", "b"], ["c", "b"]];
  const [one, two] = [yard(cards, pairs), yard(cards, [...pairs].reverse())];
  for (const id of one.keys()) assert.deepEqual(one.get(id), two.get(id));
});

test("two trunks in one gap stand apart in it, and stay on each other where it is too narrow", () => {
  const lanesIn = (gap: number) => {
    // a wall of cards either side of one upright gap, and two lines that must run down it past each other
    const right = 300 + gap;
    const cards = { a: box(0, 0), b: box(0, 220), c: box(0, 440), d: box(0, 660), e: box(right, 0), f: box(right, 220), g: box(right, 440), h: box(right, 660) };
    const plan = yard(cards, [["a", "g"], ["b", "h"]], box(-10, -10, right + 320, 880));
    for (const [id, l] of plan) for (const [n, r] of Object.entries(cards)) assert.ok(!through(l.pts, r), `${id} through ${n} in a ${gap} px gap`);
    return [...plan.values()].map((l) => l.pts[Math.floor(l.pts.length / 2)].x);
  };
  const [p, q] = lanesIn(60);
  assert.ok(Math.abs(p - q) >= 5, `${p} ${q}`);
  lanesIn(10);
});

test("a card put back where it was, to a hair, gives its line the same road", () => {
  const roadAt = (off: number) => {
    const cards = { from: box(0, 0), above: box(500, -300), past: box(900, -180, 300, 230), to: box(1500, 40) };
    const moved = Object.fromEntries(Object.entries(cards).map(([k, r], i) => [k, { ...r, x: r.x + off * Math.sin(i + 1), y: r.y + off * Math.cos(i + 1) }]));
    return yard(moved, [["from", "to"], ["from", "above"]]).get("from>to")!.pts;
  };
  const was = roadAt(0);
  for (const off of [1e-9, -1e-9, 1e-6, -1e-6, 0.01, -0.01]) {
    const now = roadAt(off);
    assert.equal(now.length, was.length);
    now.forEach((p, i) => assert.ok(Math.hypot(p.x - was[i].x, p.y - was[i].y) < 0.1, `${off}: ${JSON.stringify(now)} was ${JSON.stringify(was)}`));
  }
});
