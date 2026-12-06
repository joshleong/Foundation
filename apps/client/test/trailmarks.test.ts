/**
 * The grid's marks as a person reads them (shell/trailModel.ts, 2026-12-05): ages in steps, a card's chips, a run's
 * path in the order it took its steps, and the words a screen reader says.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { TRAIL_MARK_MS, type TrailMark } from "@foundation/protocol";
import { ageStep, agoWords, cardChips, markWords, runPath } from "../src/shell/trailModel";

const NOW = 10_000_000_000;
const MIN = 60_000;
const m = (card: string, agent: string, act: TrailMark["act"], ago: number, run = `crew_${agent}`): TrailMark => ({ card, section: "s", agent, crew: 0, act, at: NOW - ago, run });

test("ages are steps: under 5 min, under an hour, under a day, under 7 days, then gone", () => {
  assert.equal(ageStep(NOW, NOW), "fresh");
  assert.equal(ageStep(NOW - 5 * MIN + 1, NOW), "fresh");
  assert.equal(ageStep(NOW - 5 * MIN, NOW), "hour");
  assert.equal(ageStep(NOW - 60 * MIN + 1, NOW), "hour");
  assert.equal(ageStep(NOW - 60 * MIN, NOW), "day");
  assert.equal(ageStep(NOW - 24 * 60 * MIN, NOW), "week");
  assert.equal(ageStep(NOW - TRAIL_MARK_MS + 1, NOW), "week");
  assert.equal(ageStep(NOW - TRAIL_MARK_MS, NOW), null);
  assert.equal(ageStep(NOW + 5000, NOW), "fresh", "a clock a little ahead is now");
});

test("a mark in words: who, what, when", () => {
  assert.equal(markWords(m("c", "Wren", "write", 12 * MIN), NOW), "Wren changed this card 12 min ago");
  assert.equal(markWords(m("c", "Wren", "read", 10_000), NOW), "Wren read this card just now");
  assert.equal(markWords(m("c", "Kestrel", "made", 3 * 60 * MIN), NOW), "Kestrel made this card 3 h ago");
  assert.equal(agoWords(NOW - 26 * 60 * MIN, NOW), "yesterday");
  assert.equal(agoWords(NOW - 4 * 24 * 60 * MIN, NOW), "4 days ago");
});

test("a card's chips: one per agent (its newest act), newest first, three then +n", () => {
  const marks = [m("c", "Wren", "read", 30 * MIN), m("c", "Wren", "write", 2 * MIN), m("c", "Kestrel", "read", 5 * MIN), m("c", "Basalt", "made", 50 * MIN), m("c", "Heron", "read", 70 * MIN)];
  const { shown, more } = cardChips(marks);
  assert.deepEqual(
    shown.map((x) => [x.agent, x.act]),
    [
      ["Wren", "write"],
      ["Kestrel", "read"],
      ["Basalt", "made"],
    ],
  );
  assert.equal(more, 1);
  assert.deepEqual(cardChips([]), { shown: [], more: 0 });
});

test("a run's path: its own cards only, each once, in the order it first touched them", () => {
  const marks = [
    m("plan", "Wren", "write", 4 * MIN),
    m("brief", "Wren", "read", 9 * MIN),
    m("plan", "Wren", "read", 7 * MIN),
    m("notes", "Wren", "made", 2 * MIN),
    m("other", "Kestrel", "write", 8 * MIN),
    m("old", "Wren", "write", 90 * MIN, "crew_wren_before"),
  ];
  assert.deepEqual(runPath(marks, "crew_Wren"), ["brief", "plan", "notes"]);
  assert.deepEqual(runPath(marks, "crew_Kestrel"), ["other"]);
  assert.deepEqual(runPath(marks, "crew_none"), []);
});
