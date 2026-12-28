/** Writing drawn at a size (src/ink): that nothing in it jumps as a zoom goes by, and what a run of words is read as. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { HAND_BACK, HAND_OVER, WORDS_GONE, WORDS_WHOLE, drawnAsInk, inkLook, stroke } from "../src/ink/look";
import { fitText, lettered, wordSpans, splitWhere } from "../src/ink/marks";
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

test("the first word after a line break stands on its own line: the Mac's empty rectangle before it is not letters", () => {
  // what WKWebView answers for the "M" of "Hello There\nMy name is Josh"
  const before = { left: 364, right: 364, top: 29 };
  const letter = { left: 28, right: 61, top: 77 };
  assert.deepEqual(lettered([before, letter]), [letter]);
  // a caret's place alone is still a place
  assert.deepEqual(lettered([before]), [before]);
  const y = { left: 60, right: 82, top: 77 };
  const tops = [[before, letter], [y]].map((r) => lettered(r)[0].top);
  assert.deepEqual(splitWhere(0, 2, (i) => tops[i]), [[0, 2]]);
});
