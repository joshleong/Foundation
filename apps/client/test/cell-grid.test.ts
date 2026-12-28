import { test } from "node:test";
import assert from "node:assert/strict";
import { gridPlaceFrom, sameLayout, sectionLayoutFrom } from "@foundation/protocol";
import { arrange, carryTo, cellAtPx, cellsUnder, firstFree, gridSpec, rectOf, spanOf, spanPx, tidy, type Cell } from "../src/lib/cellGrid.ts";

test("the room is cut into cells: Auto is cells of 80, as many as fit; a number of columns fills the room", () => {
  const auto = gridSpec(0, 1000);
  assert.equal(auto.cell, 80);
  assert.equal(auto.cols, 10); // 10 × 80 + 9 × 16 = 944
  const six = gridSpec(0, 1000, { columns: 6, gap: 8 });
  assert.equal(six.cols, 6);
  assert.equal(six.cell, (1000 - 40) / 6);
});

test("a card's span is its size rounded to whole cells, at least one", () => {
  const s = gridSpec(0, 1000);
  assert.equal(spanOf(280, s), 3); // 296 / 96 ≈ 3.08
  assert.equal(spanOf(200, s), 2);
  assert.equal(spanOf(10, s), 1);
  assert.equal(spanOf(5000, s, s.cols), s.cols);
  assert.equal(spanPx(3, s), 272);
  assert.deepEqual(rectOf({ c: 2, r: 1, w: 3, h: 2 }, { ...s, x0: 10 }), { x: 10 + 192, y: 96, w: 272, h: 176 });
});

test("a card's top left snaps to the nearest cell, kept inside the columns", () => {
  const s = gridSpec(0, 1000);
  assert.deepEqual(cellAtPx(150, 50, s), { c: 2, r: 1 });
  assert.deepEqual(cellAtPx(-40, -40, s), { c: 0, r: 0 });
  assert.deepEqual(cellAtPx(900, 0, s, 3), { c: 7, r: 0 });
});

test("cards stand where they were put; the rest take the first free place that fits, in order, so a new card fills the first gap", () => {
  const cells = arrange(
    [
      { id: "a", w: 3, h: 2, at: { c: 0, r: 0 } },
      { id: "b", w: 3, h: 2, at: { c: 6, r: 0 } },
      { id: "new", w: 3, h: 2 },
      { id: "wide", w: 8, h: 1 },
    ],
    10,
  );
  assert.deepEqual(cells.get("a"), { c: 0, r: 0, w: 3, h: 2 });
  assert.deepEqual(cells.get("b"), { c: 6, r: 0, w: 3, h: 2 });
  assert.deepEqual(cells.get("new"), { c: 3, r: 0, w: 3, h: 2 }, "the gap between them");
  assert.deepEqual(cells.get("wide"), { c: 0, r: 2, w: 8, h: 1 });
});

test("two cards put on one place (two people at once): the later in reading order moves down clear of the first", () => {
  const cells = arrange(
    [
      { id: "a", w: 2, h: 2, at: { c: 0, r: 0 } },
      { id: "b", w: 2, h: 2, at: { c: 1, r: 1 } },
    ],
    10,
  );
  assert.deepEqual(cells.get("b"), { c: 1, r: 2, w: 2, h: 2 });
  // a place past the columns (the section got narrower) is no place: the card takes the first free one
  const narrow = arrange([{ id: "x", w: 3, h: 1, at: { c: 8, r: 0 } }], 6);
  assert.deepEqual(narrow.get("x"), { c: 0, r: 0, w: 3, h: 1 });
});

const grid = (...cs: [string, Cell][]) => new Map<string, Cell>(cs);

test("a carried card lands in the cell it is over, and a card no bigger than it moves straight down, just clear of it", () => {
  const cells = grid(["note", { c: 0, r: 0, w: 3, h: 2 }], ["pic", { c: 4, r: 0, w: 3, h: 2 }]);
  const { at, cells: next } = carryTo(cells, "card", { w: 3, h: 2 }, { c: 0, r: 0 }, 10);
  assert.deepEqual(at, { c: 0, r: 0, w: 3, h: 2 });
  assert.deepEqual(next.get("note"), { c: 0, r: 2, w: 3, h: 2 }, "down by the carried card's height");
  assert.deepEqual(next.get("pic"), { c: 4, r: 0, w: 3, h: 2 }, "untouched");
});

test("a small card never pushes a bigger one: it takes the nearest place that covers none bigger than itself", () => {
  const cells = grid(["big", { c: 4, r: 0, w: 6, h: 4 }]);
  const { at, cells: next } = carryTo(cells, "small", { w: 2, h: 2 }, { c: 6, r: 1 }, 10);
  assert.deepEqual(next.get("big"), { c: 4, r: 0, w: 6, h: 4 }, "the big card holds still");
  assert.ok(at.c + at.w <= 4 || at.r >= 4, `clear of the big card: ${JSON.stringify(at)}`);
  assert.deepEqual(at, { c: 6, r: 4, w: 2, h: 2 }, "the nearest legal place: just under it, where it was aimed");
});

test("a pushed card pushes what it then covers, each by just enough", () => {
  const cells = grid(["a", { c: 0, r: 0, w: 2, h: 2 }], ["b", { c: 0, r: 2, w: 2, h: 2 }]);
  const { cells: next } = carryTo(cells, "x", { w: 2, h: 3 }, { c: 0, r: 0 }, 10);
  assert.deepEqual(next.get("a"), { c: 0, r: 3, w: 2, h: 2 });
  assert.deepEqual(next.get("b"), { c: 0, r: 5, w: 2, h: 2 });
});

test("the carried card's own old place stays empty: nothing closes up behind it", () => {
  const cells = grid(["x", { c: 0, r: 0, w: 2, h: 2 }], ["y", { c: 0, r: 2, w: 2, h: 2 }]);
  const { cells: next } = carryTo(cells, "x", { w: 2, h: 2 }, { c: 6, r: 0 }, 10);
  assert.deepEqual(next.get("y"), { c: 0, r: 2, w: 2, h: 2 });
});

test("Tidy packs every card up in reading order", () => {
  const t = tidy(grid(["a", { c: 5, r: 4, w: 2, h: 2 }], ["b", { c: 0, r: 0, w: 2, h: 2 }]), 10);
  assert.deepEqual(t.get("b"), { c: 0, r: 0, w: 2, h: 2 });
  assert.deepEqual(t.get("a"), { c: 2, r: 0, w: 2, h: 2 });
  assert.deepEqual(firstFree([{ c: 0, r: 0, w: 10, h: 1 }], 10, 2, 1), { c: 0, r: 1 });
});

test("a layout and a card's cell are read as untrusted", () => {
  assert.equal(sectionLayoutFrom({ dir: "column", justify: "center", align: "end" }), undefined, "the flow's old fields are dropped");
  assert.deepEqual(sectionLayoutFrom({ columns: 6, gap: 8 }), { columns: 6, gap: 8 });
  assert.equal(sectionLayoutFrom({ columns: 1, gap: 999 }), undefined);
  assert.equal(sectionLayoutFrom({ gap: 16 }), undefined, "the default is no layout");
  assert.ok(sameLayout(undefined, { gap: 16 }));
  assert.deepEqual(gridPlaceFrom({ c: 3, r: 2, extra: 1 }), { c: 3, r: 2 });
  for (const bad of [null, "3,2", { c: -1, r: 0 }, { c: 1.5, r: 0 }, { c: 0 }, { c: 1e9, r: 0 }, [1, 2]]) assert.equal(gridPlaceFrom(bad), undefined, JSON.stringify(bad));
});

test("cells keep clear of a card standing at its own place (the Beta line's floating ones): nothing lands on it, nothing moves it", () => {
  const s = gridSpec(0, 1000);
  const fixed = [cellsUnder({ x: 100, y: 10, w: 200, h: 150 }, s)];
  assert.deepEqual(fixed[0], { c: 1, r: 0, w: 3, h: 2 }, "every cell it reaches into");
  const cells = arrange([{ id: "a", w: 2, h: 2 }], 10, fixed);
  assert.deepEqual(cells.get("a"), { c: 4, r: 0, w: 2, h: 2 });
  const { at } = carryTo(cells, "a", { w: 2, h: 2 }, { c: 1, r: 0 }, 10, fixed);
  assert.ok(at.c >= 4 || at.c + at.w <= 1 || at.r >= 2, `clear of it: ${JSON.stringify(at)}`);
});

test("a card against a table that spills into its column steps one cell aside, and so does the next along; with no room it goes down", () => {
  const row = (cols: number, spills = true) =>
    arrange([{ id: "table", w: 5, h: 2, at: { c: 0, r: 0 }, spills }, { id: "a", w: 2, h: 2, at: { c: 4, r: 0 } }, { id: "b", w: 2, h: 2, at: { c: 6, r: 0 } }], cols);
  assert.deepEqual([row(10).get("a"), row(10).get("b")], [{ c: 5, r: 0, w: 2, h: 2 }, { c: 7, r: 0, w: 2, h: 2 }]);
  assert.deepEqual(row(8).get("b"), { c: 6, r: 2, w: 2, h: 2 }, "no room beside it");
  assert.deepEqual(row(10, false).get("a"), { c: 4, r: 2, w: 2, h: 2 }, "any other card in the way: down, as before");
});
