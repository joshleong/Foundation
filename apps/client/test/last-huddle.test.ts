/** What a quiet huddle shows of the one before (src/panels/heldHuddle.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { HuddleLine } from "@foundation/protocol";
import { lastHuddle } from "../src/panels/heldHuddle";

const line = (speaker: string, text: string, source: HuddleLine["source"] = "speech") => ({ id: text, speaker, text, source, at: 1 }) as HuddleLine;
const held = (id: string, started_at: number, lines: HuddleLine[], people = ["Ada"], ended_at: number | null = started_at + 60_000) => ({ id, started_at, ended_at, people, lines });

test("a new huddle, one still running and one that left nothing have nothing to show", () => {
  assert.equal(lastHuddle([]), null);
  assert.equal(lastHuddle([held("live", 9, [line("Ada", "hello")], ["Ada"], null)]), null);
  assert.equal(lastHuddle([held("empty", 9, [line("x", "Ada joined", "system")], [])]), null);
});

test("the newest that left something: its last three turns, one speaker's lines as one", () => {
  const was = lastHuddle([
    held("older", 1, [line("Kai", "old")]),
    held("last", 5, [line("Ada", "one"), line("Kai", "two"), line("Ada", "three"), line("Ada", "four"), line("Sage", "five", "agent"), line("x", "Ada left", "system")], ["Ada", "Kai", "Ada"]),
    held("empty", 9, [], []),
  ])!;
  assert.equal(was.id, "last");
  assert.deepEqual(was.said.map((t) => [t.speaker, t.text, t.agent]), [["Kai", "two", false], ["Ada", "three four", false], ["Sage", "five", true]]);
  assert.deepEqual([was.people, was.lines, was.before], [["Ada", "Kai"], 5, 1]);
});
