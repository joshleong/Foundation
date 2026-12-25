/**
 * Wire chips never lie on each other (lib/chipPile.ts): a chip whose words would touch one kept folds to its dot,
 * the most important keeps its words, and the choice doesn't change with where the grid is panned.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { coveredChips, foldedChips, type ChipBox } from "../src/lib/chipPile.ts";

const box = (id: string, x: number, y: number, rank = 0, w = 120, h = 20): ChipBox => ({ id, x, y, w, h, rank });

test("chips apart keep their words", () => {
  assert.deepEqual([...foldedChips([box("a", 0, 0), box("b", 200, 0), box("c", 0, 40)])], []);
});

test("of two chips on each other, one folds, and none of the words left touch", () => {
  const boxes = [box("a", 0, 0), box("b", 60, 4), box("c", 100, 10), box("d", 400, 0)];
  const folded = foldedChips(boxes);
  const kept = boxes.filter((b) => !folded.has(b.id));
  for (const p of kept) for (const q of kept) if (p !== q) assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${p.id} and ${q.id} touch`);
  assert.ok(folded.size >= 1 && folded.size <= 2);
  assert.ok(!folded.has("d"), "a chip on its own is untouched");
});

test("the wire pointed at, or one with news, keeps its words over a quiet one", () => {
  assert.deepEqual([...foldedChips([box("quiet", 0, 0, 0), box("hot", 30, 0, 3)])], ["quiet"]);
  assert.deepEqual([...foldedChips([box("fresh", 0, 0, 1), box("working", 30, 0, 2)])], ["fresh"]);
});

test("the choice is the same wherever the grid is panned, and in any order the chips come", () => {
  const at = (dx: number, dy: number) => [box("a", 10 + dx, 0 + dy), box("b", 50 + dx, 5 + dy), box("c", 90 + dx, 0 + dy)];
  const first = [...foldedChips(at(0, 0))].sort();
  assert.deepEqual([...foldedChips(at(-3000, 1200))].sort(), first);
  assert.deepEqual([...foldedChips(at(0, 0).reverse())].sort(), first);
});

test("a gap keeps kept words a little apart", () => {
  assert.deepEqual([...foldedChips([box("a", 0, 0), box("b", 124, 0)], 0)], []);
  assert.deepEqual([...foldedChips([box("a", 0, 0), box("b", 124, 0)], 6)], ["b"]);
});

test("a chip whose words would lie on a card folds; one in the gap between cards keeps them", () => {
  const cards = [{ x: 0, y: 0, w: 300, h: 200 }, { x: 400, y: 0, w: 300, h: 200 }];
  const covered = coveredChips([box("on", 100, 50), box("gap", 310, 50, 0, 80), box("edge", 250, 190)], cards);
  assert.deepEqual([...covered].sort(), ["edge", "on"]);
});

test("a chip with news, or under the pointer, keeps its words on a card", () => {
  const cards = [{ x: 0, y: 0, w: 300, h: 200 }];
  assert.deepEqual([...coveredChips([box("working", 100, 50, 2), box("hot", 100, 90, 3), box("quiet", 100, 130, 1)], cards)], ["quiet"]);
});
