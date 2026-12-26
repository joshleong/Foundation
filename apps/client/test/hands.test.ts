/** Hands in front of a camera, read as moves on the grid (src/hands/gesture.ts), from made-up hands. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HandReader, Steady, type Hand } from "../src/hands/gesture";

/** a hand whose pinch point is at (x, y) of the view as the person sees it; `open` is thumb to finger over the palm */
function hand(x: number, y: number, open: number, side: Hand["side"] = "right", size = 0.2): Hand {
  const cx = 1 - (0.16 + x * 0.68);
  const cy = 0.18 + y * 0.64;
  const points = Array.from({ length: 21 }, () => ({ x: cx, y: cy + size }));
  points[0] = { x: cx, y: cy + size * 1.5 };
  points[9] = { x: cx, y: cy + size * 0.5 };
  points[4] = { x: cx - (open * size) / 2, y: cy };
  points[8] = { x: cx + (open * size) / 2, y: cy };
  return { points, side, tall: 1 };
}
const OPEN = 0.9, SHUT = 0.15;
/** plays frames 33 ms apart and returns the kinds of move seen, runs of one kind as one */
function play(r: HandReader, frames: Hand[][], from = 0) {
  const out = frames.map((f, i) => r.read(f, from + i * 33));
  return { out, kinds: out.map((o) => o.move.kind).filter((k, i, a) => k !== a[i - 1]) };
}
const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

test("an open hand only points; a pinch holds, moves and lets go, near the camera and far from it", () => {
  for (const size of [0.3, 0.08]) {
    const { out, kinds } = play(new HandReader(), [...times(5, () => [hand(0.3, 0.4, OPEN, "right", size)]), ...times(20, (i) => [hand(0.3 + i * 0.02, 0.4, SHUT, "right", size)]), ...times(5, () => [hand(0.68, 0.4, OPEN, "right", size)])]);
    assert.deepEqual(kinds, ["none", "hold", "drag", "drop", "none"], `size ${size}`);
    assert.ok(Math.abs(out[0].cursors[0].x - 0.3) < 0.01, "it points where the person sees their hand, not mirrored");
    const drop = out.find((o) => o.move.kind === "drop")!.move as { x: number; lost: boolean };
    assert.ok(Math.abs(drop.x - 0.68) < 0.05 && !drop.lost);
  }
});

test("in a wide picture a hand reads the same whichever way it is turned", () => {
  const tall = 9 / 16;
  const turned = (open: number, turn: number): Hand => {
    const h = hand(0.5, 0.5, open);
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const points = h.points.map((p) => ({ x: 0.5 + (p.x - 0.5) * cos - (p.y - 0.5) * sin, y: 0.5 + ((p.x - 0.5) * sin + (p.y - 0.5) * cos) / tall }));
    return { ...h, points, tall };
  };
  for (const open of [OPEN, 0.4, SHUT]) {
    const seen = [0, 0.8, Math.PI / 2, 2.4].map((turn) => play(new HandReader(), times(6, () => [turned(open, turn)])).out.at(-1)!.cursors[0]);
    for (const c of seen) assert.ok(Math.abs(c.close - seen[0].close) < 1e-6 && c.held === (open === SHUT), `${open}: ${seen.map((s) => s.close.toFixed(3))}`);
  }
});

test("a pinch half closed, or closed for one frame, holds nothing", () => {
  assert.deepEqual(play(new HandReader(), times(30, (i) => [hand(0.5, 0.5, 0.36 + (i % 2) * 0.06)])).kinds, ["none"]);
  assert.deepEqual(play(new HandReader(), times(30, (i) => [hand(0.5, 0.5, i === 9 ? SHUT : OPEN)])).kinds, ["none"]);
});

test("a hand lost for a moment keeps its hold, and one that is gone says it was lost", () => {
  const shut = () => [hand(0.5, 0.5, SHUT)];
  assert.deepEqual(play(new HandReader(), [...times(6, shut), ...times(5, () => []), ...times(4, shut)]).kinds, ["none", "hold", "drag"]);
  const gone = play(new HandReader(), [...times(6, shut), ...times(12, () => [])]);
  assert.deepEqual(gone.kinds, ["none", "hold", "drag", "drop", "none"]);
  assert.equal((gone.out.find((o) => o.move.kind === "drop")!.move as { lost: boolean }).lost, true);
});

test("two hands pull the paper: apart is closer by as much as they part, and the hand left closed holds nothing", () => {
  const r = new HandReader();
  const both = (d: number, open = SHUT) => [hand(0.5 - d, 0.5, open, "left"), hand(0.5 + d, 0.5, open, "right")];
  const { out, kinds } = play(r, [...times(3, () => both(0.1, OPEN)), ...times(30, (i) => both(0.1 + Math.min(20, i) * 0.01)), ...times(6, () => [hand(0.2, 0.5, OPEN, "left"), hand(0.8, 0.5, SHUT, "right")])]);
  assert.deepEqual(kinds, ["none", "zoom", "none"]);
  const by = out.reduce((k, o) => k * (o.move.kind === "zoom" ? o.move.ratio : 1), 1);
  assert.ok(by > 2.4 && by < 3.1, `three times as far apart, ${by.toFixed(2)} times closer`);
});

test("a tracker that swaps left and right for a frame does not swap the hands", () => {
  const { out } = play(new HandReader(), times(12, (i) => (i === 6 ? [hand(0.2, 0.5, SHUT, "right"), hand(0.8, 0.5, OPEN, "left")] : [hand(0.2, 0.5, SHUT, "left"), hand(0.8, 0.5, OPEN, "right")])));
  for (const o of out.slice(4)) assert.deepEqual(o.cursors.map((c) => c.held), [true, false]);
});

test("a still hand is still, and a quick one is followed within a couple of frames", () => {
  const s = new Steady();
  let worst = 0;
  for (let i = 0; i < 60; i++) {
    const v = s.next(0.5 + (i % 2 ? 0.004 : -0.004), i * 33);
    if (i > 10) worst = Math.max(worst, Math.abs(v - 0.5));
  }
  assert.ok(worst < 0.002, `shakes by ${worst}`);
  const q = new Steady();
  let lag = 0;
  for (let i = 0; i < 20; i++) lag = 0.05 * i - q.next(0.05 * i, i * 33);
  assert.ok(lag < 0.1, `behind by ${lag}`);
});

test("the hand tracker installed has nowhere to send anything (src/hands/README.md: 1.5.0 reports each use to Google)", () => {
  const code = readFileSync(new URL(import.meta.resolve("@mediapipe/tasks-vision")), "utf8");
  assert.doesNotMatch(code, /https:\/\/[a-z0-9.-]*\.googleapis\.com/);
  assert.doesNotMatch(code, /sendBeacon|XMLHttpRequest/);
});
