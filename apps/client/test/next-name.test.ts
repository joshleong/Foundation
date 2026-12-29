import { test } from "node:test";
import assert from "node:assert/strict";
import { nextName } from "../src/lib/nextName.ts";

const named = (...names: string[]) => names.map((name) => ({ name }));

test("a new card's name is one past the grid's highest, and never one that is there", () => {
  assert.equal(nextName("Note", []), "Note 1");
  assert.equal(nextName("Note", named("Note 1", "Note 2")), "Note 3");
  assert.equal(nextName("Note", named("Note 7", "Budget", "Text 9")), "Note 8", "a gap is not filled, another kind doesn't count");
  assert.equal(nextName("Note", named("Note 1.10", "Note two", "Notes 5", "note 6", "Note 99999999999999999999")), "Note 1", "only its own plain numbers");
  assert.equal(nextName("Section", named("Design", "Vision"), 2), "Section 2", "a grid has its first section already");
  assert.equal(nextName("Section", named("Section 1", "Section 4"), 2), "Section 5");
});
