/** The threads a drop is drawn with (lib/dotThreads.ts): always between the paper's own neighbouring dots, strongest where the card lands. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { away, PULSE, pulseInk, REACH, SETTLE_MS, threadsFor } from "../src/lib/dotThreads";

const dots = { pitch: 28, x: 9, y: 3 };
const room = { w: 900, h: 700 };
const land = { x: 220, y: 124, w: 272, h: 176 };
const at = (v: number, first: number) => Math.abs((v - first) / dots.pitch - Math.round((v - first) / dots.pitch)) < 1e-9;

test("a thread joins two neighbouring dots, inside the section", () => {
  const all = threadsFor(land, dots, room);
  assert.ok(all.length > 100);
  for (const t of all) {
    assert.ok(at(t.x1, dots.x) && at(t.x2, dots.x) && at(t.y1, dots.y) && at(t.y2, dots.y), t.key);
    assert.equal(Math.hypot(t.x2 - t.x1, t.y2 - t.y1), dots.pitch);
    assert.ok(t.x1 >= 0 && t.x2 <= room.w && t.y1 >= 0 && t.y2 <= room.h);
  }
  assert.equal(new Set(all.map((t) => t.key)).size, all.length);
  // a landing at the section's corner draws nothing past it
  for (const t of threadsFor({ x: 0, y: 0, w: 80, h: 80 }, dots, { w: 100, h: 90 })) assert.ok(t.x1 >= 0 && t.x2 <= 100 && t.y1 >= 0 && t.y2 <= 90);
});

test("full where the card lands, thinning to nothing REACH dots away", () => {
  for (const t of threadsFor(land, dots, room)) {
    const far = away((t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2, land);
    if (far === 0) assert.equal(t.ink, 1);
    else assert.ok(t.ink < 0.8 && far < REACH * dots.pitch);
  }
});

test("no thread runs beside the landing's own edge, nearly on it", () => {
  // a dot row 1 px above the landing's top edge
  const top = dots.y + 5 * dots.pitch + 1;
  const all = threadsFor({ ...land, y: top }, dots, room);
  const along = all.filter((t) => t.y1 === t.y2 && t.y1 === top - 1);
  for (const t of along) assert.ok((t.x1 + t.x2) / 2 < land.x || (t.x1 + t.x2) / 2 > land.x + land.w);
  assert.ok(along.length > 0, "it still runs on past the corners");
});

test("a landing moved by a little keeps the threads both share", () => {
  const a = new Set(threadsFor(land, dots, room).map((t) => t.key));
  const b = threadsFor({ ...land, x: land.x + 96 }, dots, room).map((t) => t.key);
  assert.ok(b.filter((k) => a.has(k)).length > b.length / 2);
});

test("a card set down sends one faint ripple out, later and fainter the further it goes, and then nothing", () => {
  const over = (d: number) => {
    let top = 0, when = 0;
    for (let ms = 0; ms <= SETTLE_MS; ms += 4) if (pulseInk(ms, d) > top) (top = pulseInk(ms, d)), (when = ms);
    return { top, when };
  };
  const near = over(0), mid = over(1), far = over(2);
  assert.ok(near.top <= PULSE && PULSE < 0.4, "never a thread's own full ink");
  assert.ok(near.top > mid.top && mid.top > far.top && far.top > 0);
  assert.ok(near.when < mid.when && mid.when < far.when);
  for (let d = 0; d <= REACH + 1; d += 0.5) {
    assert.equal(pulseInk(0, d), 0, "not before the card is down");
    assert.equal(pulseInk(SETTLE_MS, d), 0);
  }
  assert.equal(pulseInk(SETTLE_MS / 2, REACH), 0);
});

test("nothing to draw for no landing or no dots", () => {
  assert.deepEqual(threadsFor({ x: 0, y: 0, w: 0, h: 10 }, dots, room), []);
  assert.deepEqual(threadsFor(land, { pitch: 0, x: 0, y: 0 }, room), []);
});
