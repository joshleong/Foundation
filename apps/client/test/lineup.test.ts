import { test } from "node:test";
import assert from "node:assert/strict";
import { lineup } from "../src/panels/lineup";

test("a row not drawn yet takes the best offers: three people at least, and agents in the rest of six", () => {
  assert.deepEqual(lineup(null, ["a", "b", "c", "d", "e"], ["x", "y"]), { people: ["a", "b", "c", "d"], agents: ["x", "y"] });
  assert.deepEqual(lineup(null, ["a", "b", "c", "d"], ["v", "w", "x", "y"]), { people: ["a", "b", "c"], agents: ["v", "w", "x"] });
  assert.deepEqual(lineup(null, [], ["x"]), { people: [], agents: ["x"] });
});

test("whoever stands in it keeps their place when the offers change order, or agents arrive", () => {
  const was = lineup(null, ["a", "b", "c", "d", "e", "f", "g"], []);
  assert.deepEqual(lineup(was, ["g", "f", "e", "d", "c", "b", "a"], []), was);
  assert.deepEqual(lineup(was, ["a", "b", "c", "d", "e", "f"], ["x", "y"]), was);
});

test("someone who can't be invited any more leaves, and a newcomer takes the free place at the end", () => {
  const was = lineup(null, ["a", "b", "c", "d"], ["x", "y"]);
  assert.deepEqual(lineup(was, ["e", "d", "c", "a"], ["y", "x"]), { people: ["a", "c", "d", "e"], agents: ["x", "y"] });
  assert.deepEqual(lineup({ people: ["a"], agents: [] }, ["b", "a"], ["x"]), { people: ["a", "b"], agents: ["x"] });
});
