import { test } from "node:test";
import assert from "node:assert/strict";
import { chainOf, emptyLog, noteRun, pairsOf, talkOf, type RunSnap, type ThoughtLog } from "../src/characters/thoughts";

const plan = (done: number, total = 4) => ({ goal: "A Supply section", steps: Array.from({ length: total }, (_, i) => ({ text: `step ${i + 1}`, status: i < done ? ("done" as const) : i === done ? ("active" as const) : ("pending" as const) })) });
const run = (log: ThoughtLog, snaps: RunSnap[]) => snaps.reduce((l, s, i) => noteRun(l, s, 1000 + i), log);

test("the same snapshot twice is the same log (safe to read on every render)", () => {
  const s: RunSnap = { status: "working", started: 1, doing: "reading the board", thought: "Parts first." };
  const a = noteRun(emptyLog(), s, 1);
  assert.equal(noteRun(a, s, 2), a);
  assert.equal(a.items.length, 2);
});

test("a run's thoughts collect, newest last; the goal is pinned and updated in place", () => {
  const log = run(emptyLog(), [
    { status: "pending" },
    { status: "working", started: 5, plan: plan(0), doing: "reading the board" },
    { status: "working", started: 5, plan: plan(1), doing: "reading the board", thought: "48 rows: a table." },
    { status: "working", started: 5, plan: plan(1), doing: "adding a table", act: "write" },
    { status: "working", started: 5, plan: plan(2), doing: "adding a table", act: null },
  ]);
  // Starting went once it was under way; the act change on the same words is the same bubble
  assert.deepEqual(log.items.map((t) => t.kind), ["work", "think", "work"]);
  assert.equal(log.goal?.done, 2);
  assert.equal(log.goal?.step, "step 3");
  const last = log.items[2];
  assert.ok(last.kind === "work" && last.act === null);
});

test("two or three out at a time: the goal counts as one, a look at a card as two; the rest fold into the history", () => {
  let log = emptyLog();
  for (let i = 0; i < 6; i++) log = noteRun(log, { status: "working", started: 1, plan: plan(1), doing: `step ${i}` }, i);
  let c = chainOf(log);
  assert.deepEqual(c.shown.map((t) => t.kind), ["goal", "work", "work"]);
  assert.equal(c.folded, 4);
  log = noteRun(log, { status: "working", started: 1, plan: plan(1), doing: "step 5", on: "card1" }, 9);
  c = chainOf(log);
  // the goal and the look at the card: two bubbles, the look taking the room of two
  assert.deepEqual(c.shown.map((t) => t.kind), ["goal", "media"]);
  assert.equal(c.folded, 6);
});

test("an ended run shows how it ended (and its goal); a new run starts a new log", () => {
  let log = run(emptyLog(), [
    { status: "working", started: 1, plan: plan(3), doing: "a" },
    { status: "done", started: 1, plan: plan(4) },
  ]);
  const c = chainOf(log);
  assert.deepEqual(c.shown.map((t) => t.kind), ["goal", "end"]);
  log = noteRun(log, { status: "working", started: 2, doing: "again" }, 10);
  assert.deepEqual(log.items.map((t) => t.kind), ["work"]);
  assert.equal(log.goal, null);
});

test("at rest: what it said back, alone", () => {
  const log = noteRun(emptyLog(), { status: "idle", answer: { text: "Short of three.", at: 7 } });
  assert.deepEqual(chainOf(log).shown.map((t) => t.kind), ["answer"]);
  assert.equal(chainOf(noteRun(log, { status: "idle" })).shown.length, 0);
});

test("a helper stands after its lead and the two face each other", () => {
  const seats = [
    { id: "a", name: "Kimi", status: "working", leadName: "Garnet" },
    { id: "b", name: "Codex", status: "idle" },
    { id: "c", name: "Garnet", status: "working" },
  ];
  const { order, face } = pairsOf(seats);
  assert.deepEqual(order.map((s) => s.name), ["Codex", "Garnet", "Kimi"]);
  assert.deepEqual(face.get("c"), { side: "right", with: "a" });
  assert.deepEqual(face.get("a"), { side: "left", with: "c" });
  // a lead at rest isn't talked with
  assert.equal(pairsOf([{ ...seats[0] }, { ...seats[2], status: "idle" }]).face.size, 0);
});

test("a conversation between two: each one's thoughts on its side, in the order they came, three at most", () => {
  const a = run(emptyLog(), [{ status: "working", started: 1, doing: "lead 1" }]);
  const b = noteRun(noteRun(emptyLog(), { status: "working", started: 2, doing: "help 1" }, 1500), { status: "working", started: 2, doing: "help 1", thought: "days, not weeks" }, 1600);
  const a2 = noteRun(a, { status: "working", started: 1, doing: "lead 2" }, 2000);
  const t = talkOf(a2, b);
  assert.deepEqual(t.shown.map((x) => `${x.side}:${x.kind}`), ["left:work", "left:think", "right:work"]);
  assert.equal(t.folded, 1);
  // each keeps its newest: three of the helper's after one of the lead's still shows the lead's
  const b2 = noteRun(b, { status: "working", started: 2, doing: "help 2", thought: "days, not weeks" }, 2500);
  const t2 = talkOf(a2, b2);
  assert.deepEqual(t2.shown.map((x) => x.side), ["left", "right", "left"]);
});
