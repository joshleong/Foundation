/** The side menu's Huddles (lib/huddlePlaces.ts): what is live first, the open grid's quiet cards after, each once. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { huddlePlaces } from "../src/lib/huddlePlaces";

const live = (board: string, portal: string, people?: string[]) => ({ board, name: `Grid ${board}`, portal, huddles: 1, devices: 2, agents: 1, people });

test("live calls first, then the open grid's quiet cards; one row for a call both know of", () => {
  const rows = huddlePlaces([live("b", "p9", ["Kai"]), live("a", "p1", ["Ada"])], [
    { id: "p2", name: "Standup", people: [] },
    { id: "p1", name: "Review", people: ["Ada", "Kai"] },
  ], "a");
  assert.deepEqual(rows.map((r) => [r.board, r.portal, r.name, r.who, r.live]), [
    ["a", "p1", "Review", "Ada, Kai", true],
    ["b", "p9", "Grid b", "Kai", true],
    ["a", "p2", "Standup", "", false],
  ]);
});

test("a server that gives counts, and a private meeting the grid itself keeps quiet about", () => {
  // the open grid's card says nobody; the server says it is live, to someone invited
  const [row] = huddlePlaces([live("a", "p1")], [{ id: "p1", name: "Review", people: [] }], "a");
  assert.equal(row.live, true);
  assert.equal(row.who, "2 devices · 1 agent");
  assert.deepEqual(huddlePlaces([], [], null), []);
});
