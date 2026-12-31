import { test } from "node:test";
import assert from "node:assert/strict";
import { plainly, spoken, withRun, type Run } from "../src/capture/freefallRun";

const run = (over: Partial<Run> = {}): Run => ({ id: "1", at: 1, task: "x", model: "practice", state: "running", why: null, steps: [], ...over });

test("Freefall's command lines are said plainly, and one not known is left as it is", () => {
  assert.equal(plainly("click 640 360"), "Click at 640, 360");
  assert.equal(plainly("type [typed 19 chars: text]"), "Type 19 characters");
  assert.equal(plainly("el_type 4 [typed 8 chars: password]"), "Type 8 characters (password)");
  assert.equal(plainly("press win+r"), "Press Win R");
  assert.equal(plainly('open "Notepad"'), "Open Notepad");
  assert.equal(plainly("el_press 12"), "el_press 12");
  assert.equal(plainly(""), "");
});

test("only what is said, how it ended and why it failed speak up, each once", () => {
  assert.equal(spoken(run({ steps: [{ t: 0, kind: "think", text: "hm" }] })), null);
  const said = [{ t: 0, kind: "say" as const, text: "Hello" }, { t: 1, kind: "act" as const, text: "click 1 2" }];
  assert.deepEqual(spoken(run({ steps: said })), { count: 1, text: "Hello", tone: "say" });
  assert.deepEqual(spoken(run({ state: "failed", why: "no key", steps: said })), { count: 2, text: "no key", tone: "bad" });
  assert.equal(spoken(run({ state: "stopped" })), null);
});

test("a run told again takes its own place, newest first", () => {
  const runs = [run({ id: "2", at: 2 }), run()];
  assert.deepEqual(withRun(runs, run({ state: "done" })).map((r) => [r.id, r.state]), [["2", "running"], ["1", "done"]]);
});
