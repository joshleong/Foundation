import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseLoops, middleDistance, LOOP_MIN_WIDTH, LOOPS_AT_ONCE, type LoopCard, type LoopRule } from "../src/lib/loopPolicy";

const rule: LoopRule = { max: 3, minWidth: 200, reduced: false };
const card = (id: string, distance: number, more: Partial<LoopCard> = {}): LoopCard => ({ id, on: true, width: 400, distance, playing: false, ...more });
const chosen = (cards: LoopCard[], r: Partial<LoopRule> = {}) => [...chooseLoops(cards, { ...rule, ...r })].sort().join("");

test("the few nearest the middle play, and the rest show their still", () => {
  assert.equal(chosen([card("a", 500), card("b", 10), card("c", 300), card("d", 200), card("e", 900)]), "bcd");
  assert.equal(chooseLoops(Array.from({ length: 24 }, (_, i) => card(`c${i}`, i)), { max: LOOPS_AT_ONCE, minWidth: LOOP_MIN_WIDTH, reduced: false }).size, LOOPS_AT_ONCE);
});

test("off the screen, or drawn too small to read, a loop is a still", () => {
  assert.equal(chosen([card("a", 0, { on: false }), card("b", 1, { width: 199 }), card("c", 2, { width: 200 })]), "c");
});

test("a loop that plays keeps its turn through a small change, and gives it up to a clear one", () => {
  assert.equal(chosen([card("a", 100, { playing: true }), card("b", 95)], { max: 1 }), "a");
  assert.equal(chosen([card("a", 100, { playing: true }), card("b", 60)], { max: 1 }), "b");
  assert.equal(chosen([card("a", 0, { playing: true, width: 180 })]), "a");
  assert.equal(chosen([card("a", 0, { playing: true, width: 150 })]), "");
});

test("someone who asks for less motion gets only what they press; a pause is kept; a press comes first", () => {
  const cards = [card("a", 1), card("b", 2, { asked: true }), card("c", 3, { asked: false })];
  assert.equal(chosen(cards, { reduced: true }), "b");
  assert.equal(chosen(cards), "ab");
  assert.equal(chosen([card("a", 1), card("b", 900, { asked: true })], { max: 1 }), "b");
  // a video card someone stopped plays when pressed, never by itself
  assert.equal(chosen([card("a", 1, { auto: false }), card("b", 2, { auto: false, asked: true })]), "b");
});

test("ties settle the same way whatever order the cards come in", () => {
  const cards = [card("b", 5), card("a", 5), card("d", 5), card("c", 5)];
  assert.equal(chosen(cards), "abc");
  assert.equal(chosen([...cards].reverse()), "abc");
});

test("a card across the middle is at the middle, however wide; its own middle settles which of two", () => {
  const wide = middleDistance({ left: 0, top: 300, right: 1000, bottom: 500 }, 1000, 800);
  const small = middleDistance({ left: 600, top: 300, right: 800, bottom: 500 }, 1000, 800);
  assert.ok(wide < small);
  assert.ok(middleDistance({ left: 0, top: 380, right: 1000, bottom: 420 }, 1000, 800) < middleDistance({ left: 0, top: 390, right: 1000, bottom: 700 }, 1000, 800));
});
