/**
 * A wire is a route (shell/wireWay.ts, 2026-12-06): the card it leaves decides its dash.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { WAY_WORDS, wayOf } from "../src/shell/wireWay";

test("what the grid makes itself is a solid line", () => {
  assert.equal(wayOf(undefined), "grid"); // a note, a table, a card that is gone
  assert.equal(wayOf({}), "grid");
  for (const op of ["split", "watch", "filter", "gate", "collect", "merge", "count", "pick", "template"]) assert.equal(wayOf({ panel: "node", logic: { op } }), "grid", op);
  for (const panel of ["tool", "file", "collection", "stage", "pipeline", "character"]) assert.equal(wayOf({ panel }), "grid", panel);
});

test("a timer's wire is timed, and only a timer's", () => {
  assert.equal(wayOf({ panel: "node", logic: { op: "timer" } }), "timed");
  assert.equal(wayOf({ panel: "node" }), "grid");
  assert.equal(wayOf({ panel: "node", logic: null }), "grid");
});

test("what is read from outside the grid is dotted", () => {
  for (const panel of ["connector", "machine", "app", "link", "agent", "slack", "local"]) assert.equal(wayOf({ panel }), "away", panel);
});

test("every route has its words", () => {
  for (const way of ["grid", "timed", "away"] as const) assert.ok(WAY_WORDS[way].length > 8);
});
