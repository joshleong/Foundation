import { strict as assert } from "node:assert";
import test from "node:test";
import type { BoardRow } from "../src/lib/grids";
import { isGridResult, matchGridTitles } from "../src/lib/gridSearch";

const grid = (id: string, name: string): BoardRow => ({ id, name, role: "viewer" });
const grids = [
  grid("manual", "Illustrated assembly · Arc A6.1"),
  grid("product", "Arc A6.1"),
  grid("review", "Arc A6.1 — Review"),
  grid("alternative", "A6.1 Arc"),
  grid("copy", "Arc A6.1"),
];

test("exact titles outrank prefixes, phrases and unordered terms, preserving distinct Grids", () => {
  assert.deepEqual(matchGridTitles(grids, "  ARC   a6-1  ").map(g => g.id),
    ["product", "copy", "review", "manual", "alternative"]);
  assert.equal(matchGridTitles(grids, "arc ·  review")[0]?.name, "Arc A6.1 — Review");
});

test("Unicode titles work and punctuation alone never selects a Grid", () => {
  const title = grid("catalog", "Étude · 機械");
  assert.deepEqual(matchGridTitles([title], "e\u0301tude 機械"), [title]);
  for (const q of ["", "   ", " · — ! "]) assert.deepEqual(matchGridTitles(grids, q), []);
});

test("deduplicate Grid results by identity, preserving same-name cards and files", () => {
  const hit = { source: "board" as const, id: "board:product", title: "Arc A6.1", snippet: "", score: 1 };
  assert.ok(isGridResult(hit, grids));
  assert.ok(isGridResult({ ...hit, id: "product" }, grids));
  assert.ok(!isGridResult({ ...hit, id: "board:other" }, grids));
  assert.ok(!isGridResult({ ...hit, objectId: "product" }, grids));
  assert.ok(!isGridResult({ ...hit, source: "file" }, grids));
});
