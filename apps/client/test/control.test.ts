import { test } from "node:test";
import assert from "node:assert/strict";
import { spoken, withRun, type Run } from "../src/capture/controlRun";

const run = (over: Partial<Run> = {}): Run => ({ id: "1", at: 1, task: "x", who: "practice", hands: "plan", state: "running", why: null, steps: [], asks: null, ...over });

test("only what is said, asked, how it ended and why it failed speak up, each once", () => {
  assert.equal(spoken(run({ steps: [{ t: 0, kind: "think", text: "hm" }] })), null);
  const steps = [{ t: 0, kind: "say" as const, text: "Hello" }, { t: 1, kind: "act" as const, text: "Press “Next”" }];
  assert.deepEqual(spoken(run({ steps })), { key: "1", text: "Hello", tone: "say" });
  assert.deepEqual(spoken(run({ steps, asks: { n: 2, what: "Press “Send”", why: "" } })), { key: "ask2", text: "Press “Send”?", tone: "ask" });
  assert.deepEqual(spoken(run({ state: "failed", why: "no answer", steps })), { key: "end", text: "no answer", tone: "bad" });
});

test("a press of Stop says nothing, and a person's own hands stopping it is said", () => {
  assert.equal(spoken(run({ state: "stopped", steps: [{ t: 0, kind: "say", text: "Hello" }] })), null);
  assert.equal(spoken(run({ state: "stopped", why: "You pressed Esc twice." }))?.text, "You pressed Esc twice.");
});

test("a run told again takes its own place, newest first", () => {
  const runs = [run({ id: "2", at: 2 }), run()];
  assert.deepEqual(withRun(runs, run({ state: "done" })).map((r) => [r.id, r.state]), [["2", "running"], ["1", "done"]]);
});
