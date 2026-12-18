/**
 * A council's silhouettes (2026-11-21, Josh: "the silhouettes should be closer to each other until an agent is added,
 * and then there should only be one silhouette to add new agents").
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GRID_PLACE } from "@foundation/protocol";
import { councilHome, councilPlaces } from "../src/characters/councilPlaces.ts";
import { COUNCIL_PLACES, ghostCount } from "../src/characters/places.ts";

test("nobody on it: three silhouettes", () => {
  assert.equal(COUNCIL_PLACES, 3);
  assert.equal(ghostCount(0, true), 3);
});

test("from the first agent on, one silhouette to add another, however many there are", () => {
  for (const n of [1, 2, 3, 4, 9]) assert.equal(ghostCount(n, true), 1);
});

test("a viewer can't add an agent: no silhouettes", () => {
  assert.equal(ghostCount(0, false), 0);
  assert.equal(ghostCount(2, false), 0);
});

const sections = { review: { name: "Design review" }, lab: { name: "" } };
const grid = { kind: "board" } as const;
const review = { kind: "section", id: "review" } as const;

test("the shared Grid can find members posted only to sections while the full host keeps separate councils", () => {
  const posted: Record<string, string[]> = { review: ["Mira", "Kit"], archived: ["Gone"] };
  const visible = councilPlaces(grid, sections).flatMap(place => posted[place] ?? []);
  assert.deepEqual(visible, ["Mira", "Kit"]);
  assert.deepEqual(councilPlaces(grid), [GRID_PLACE]);
  assert.deepEqual(councilPlaces(review, sections), ["review"]);
  assert.deepEqual(councilPlaces(review), ["review"]);
});

test("the roster labels a shared seat by its own place", () => {
  assert.equal(councilHome(GRID_PLACE, sections), "Whole grid");
  assert.equal(councilHome("review", sections), "Design review");
  assert.equal(councilHome("lab", sections), "Untitled section");
});
