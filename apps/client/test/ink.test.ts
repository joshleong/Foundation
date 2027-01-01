/** Writing drawn at a size (src/ink): that nothing in it jumps as a zoom goes by, and what a run of words is read as. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { HAND_BACK, HAND_OVER, WORDS_GONE, WORDS_WHOLE, drawnAsInk, inkLook, readsAs, stroke } from "../src/ink/look";
import { fitText, linesOf, upright, within, wordSpans, splitWhere } from "../src/ink/marks";
import { paintMarks } from "../src/ink/paint";

const letters = (s: string) => s.length * 10;

test("every part of the look moves a little at a time, from whole letters to one thin stroke", () => {
  let was = inkLook(12);
  assert.deepEqual([was.words, was.strokes, was.gaps], [1, 0, 1]);
  for (let px = 12; px > 0.5; px *= 0.98) {
    const now = inkLook(px);
    for (const k of ["words", "strokes", "height", "gaps"] as const) assert.ok(Math.abs(now[k] - was[k]) < 0.08, `${k} jumps at ${px.toFixed(2)} px`);
    assert.ok(now.words <= was.words && now.gaps <= was.gaps && now.height <= was.height);
    assert.ok(Math.abs(now.words + now.strokes - 1) < 1e-9, "a stroke is as strong as its letters are faint");
    was = now;
  }
  assert.deepEqual([was.words, was.strokes, was.gaps], [0, 1, 0]);
});

test("the page and the marks change over while the smallest table type is still all letters, and not back and forth", () => {
  assert.ok(11 * HAND_OVER > WORDS_WHOLE && WORDS_WHOLE > WORDS_GONE);
  assert.equal(drawnAsInk(0.64, false), false);
  assert.equal(drawnAsInk(0.64, true), true);
  assert.equal(drawnAsInk(HAND_BACK, true), false);
});

test("a stroke is never thinner than a device pixel: it is fainter", () => {
  assert.deepEqual(stroke(4, 1), { height: 4, alpha: 1 });
  assert.deepEqual(stroke(4, 0.125), { height: 8, alpha: 0.5 });
});

test("a word stands where its letters do, and what doesn't fit ends in dots", () => {
  assert.deepEqual(wordSpans("ab cde", 60, letters), [[0, 20], [30, 60]]);
  assert.deepEqual(wordSpans("ab cde", 30, letters), [[0, 10], [15, 30]]);
  assert.equal(fitText("abc", 30, letters), "abc");
  assert.equal(fitText("abcdefgh", 40, letters), "abc…");
  assert.equal(fitText("abcdefgh", 5, letters), "");
});

test("a stroke is centred on its line at every size, and closes up into one", () => {
  const rects: number[][] = [];
  const ctx = new Proxy({ canvas: { width: 1, height: 1 }, measureText: () => ({ fontBoundingBoxAscent: 10, fontBoundingBoxDescent: 3 }), fillRect: (...a: number[]) => rects.push(a) } as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : () => {}), set: () => true });
  const run = { text: "ab cde", x: 12, mid: 20, w: 60, size: 13.5, font: "13px x", color: "#000", spacing: "0px", words: [[0, 20], [30, 60]] as Array<[number, number]> };
  for (const scale of [0.34, 0.3, 0.2, 0.1, 0.05]) {
    rects.length = 0;
    paintMarks(ctx as unknown as CanvasRenderingContext2D, { w: 100, h: 40, radius: "", bleed: 0, boxes: [], pictures: [], runs: [run] }, scale, 1);
    for (const [, y, , h] of rects) assert.ok(Math.abs(y + h / 2 - 20) < 1e-9, `at ${scale}`);
    assert.equal(rects[0][0], 12);
    assert.equal(rects.length, scale > 0.14 ? 2 : 1, `at ${scale}`);
  }
});

test("a word broken at its hyphen is a piece on each line, so the next line starts at its own edge", () => {
  const top = (i: number) => (i < 9 ? 0 : 20);
  assert.deepEqual(splitWhere(4, 12, top), [[4, 9], [9, 12]]);
  assert.deepEqual(splitWhere(4, 8, top), [[4, 8]]);
});

test("letters that can still be read have no stroke through them", () => {
  assert.equal(inkLook(5).strokes, 0);
});

test("a wrapped note's lines are the page's, in the Mac app's WebKit too", () => {
  // "The company's shared grid." at 120 px wide, pre-wrap, as WKWebView on macOS 26.6 answers (each letter 7 px here):
  // a range that starts a line has an empty box at the end of the line above. Chromium gives only the second.
  const raw = "The company's shared grid.";
  const starts = [0, 14]; // where each line starts
  const box = (left: number, top: number, width: number) => ({ left, top, width, right: left + width, height: 20 });
  const page = (empty: boolean) => (from: number, to: number) => {
    const line = from >= starts[1] ? 1 : 0;
    const own = box((from - starts[line]) * 7, line * 20, (to - from) * 7);
    return empty && line === 1 && from === starts[1] ? [box(98, 0, 0), own] : [own];
  };
  for (const empty of [false, true]) {
    const lines = linesOf(raw, page(empty), 6);
    assert.deepEqual(lines.map((l) => raw.slice(l.from, l.to)), ["The company's", "shared grid."]);
    assert.deepEqual(lines.map((l) => [l.left, l.top, l.right]), [[0, 0, 91], [0, 20, 84]]);
  }
});

test("a word broken over two lines is a piece on each, and an emoji's half breaks nothing", () => {
  const raw = "roll-\u{1F44D}up";
  // "roll-" on the first line, the rest on the second; the emoji is two units, the second with no width
  const rects = (from: number, to: number) => {
    const out = [];
    for (const [a, b, top] of [[0, 5, 0], [5, raw.length, 20]]) {
      const [f, t] = [Math.max(a, from), Math.min(b, to)];
      if (f < t) out.push({ left: (f - a) * 7, top, right: (t - a) * 7, width: from === 6 && to === 7 ? 0 : (t - f) * 7, height: 20 });
    }
    return out;
  };
  assert.deepEqual(linesOf(raw, rects, 6).map((l) => raw.slice(l.from, l.to)), ["roll-", "\u{1F44D}up"]);
});

test("a card still turning as it settles is not read, and one that stands straight is, at any zoom", () => {
  const box = (w: number, h: number, k: number, deg: number) => {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    return { width: (w * c + h * s) * k, height: (h * c + w * s) * k };
  };
  for (const k of [1.4, 0.6, 0.2]) {
    assert.ok(upright(934, 404, box(934, 404.4, k, 0)), `straight at ${k}`);
    assert.ok(!upright(934, 404, box(934, 404, k, 0.8)), `turned at ${k}`);
  }
});

test("a word in a list that scrolls is cut by the list as well as by its own box", () => {
  class Rect { constructor(readonly x: number, readonly y: number, readonly width: number, readonly height: number) {} get left() { return this.x; } get top() { return this.y; } get right() { return this.x + this.width; } get bottom() { return this.y + this.height; } }
  (globalThis as { DOMRect?: unknown }).DOMRect ??= Rect;
  const list = new DOMRect(0, 0, 100, 50);
  assert.equal(within(list, new DOMRect(10, 60, 200, 12)).height, 0, "past the foot of the list there is none of it");
  const half = within(list, new DOMRect(10, 44, 200, 12));
  assert.deepEqual([half.left, half.top, half.right, half.bottom], [10, 44, 100, 50]);
});

test("a dense screen keeps letters a step smaller", () => {
  assert.equal(readsAs(4, 1), 4);
  assert.ok(inkLook(readsAs(3.6, 2)).words === 1 && inkLook(3.6).words < 0.7);
});

test("a cell's data bar is read from its background, and nothing else is", async () => {
  const { barOf } = await import("../src/ink/marks");
  assert.deepEqual(barOf("linear-gradient(to right, color(srgb 0.2 0.3 0.8 / 0.3) 46.2%, rgba(0, 0, 0, 0) 46.2%)"), { at: 0.462, fill: "color(srgb 0.2 0.3 0.8 / 0.3)" });
  assert.deepEqual(barOf("linear-gradient(to right, rgba(30, 60, 200, 0.3) 100%, rgba(0, 0, 0, 0) 100%)"), { at: 1, fill: "rgba(30, 60, 200, 0.3)" });
  assert.equal(barOf("linear-gradient(to right, rgba(30, 60, 200, 0.3) 0%, rgba(0, 0, 0, 0) 0%)"), null);
  assert.equal(barOf("none"), null);
  assert.equal(barOf("linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255))"), null);
});
