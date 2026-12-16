import { test } from "node:test";
import assert from "node:assert/strict";
import { localVoice } from "@foundation/protocol";
import { listen } from "../src/lib/voice";

test("local voice uses names from this grid, refuses ambiguity and leaves general tasks to the council", () => {
  const choose = (text: string) => localVoice(text, ["Parts", "Fasteners", "Parts archive"], "grid");
  assert.deepEqual(choose("show Parts."), { kind: "focus", index: 0 });
  assert.deepEqual(choose("Go to fast"), { kind: "focus", index: 1 });
  assert.equal(choose("show part").kind, "unclear");
  assert.equal(choose("show suppliers").kind, "unclear");
  assert.equal(choose("Fit the grid").kind, "fit");
  assert.equal(choose("Add a note to Parts").kind, "ask");
  assert.equal(choose("Cancel").kind, "unclear");
});

test("a local desktop proposal needs exact input, never falls through to the council", () => {
  const choose = (text: string) => localVoice(text, [], "window");
  assert.deepEqual(choose("Double click 25, 45"), { kind: "double", x: .25, y: .45 });
  assert.deepEqual(choose("scroll down"), { kind: "scrollDown", x: .5, y: .5 });
  assert.deepEqual(choose("Type Good morning."), { kind: "type", text: "Good morning." });
  assert.equal(choose("delete this").kind, "risky");
  for (const text of ["click", "click 10 101", "click -1 9", "type foo\nbar", "open the app"]) {
    assert.equal(choose(text).kind, "unclear");
  }
});

test("cancel, error and startup failure never submit a partial transcript", () => {
  let rec: Recognition;
  class Recognition {
    onresult!: (e: unknown) => void;
    onerror!: (e: {error: string}) => void;
    onend!: () => void;
    start() { rec = this; }
    abort() { this.onend(); }
  }
  const events: string[] = [];
  const on = { heard: (s: string) => events.push(s), done: () => events.push("sent"), failed: () => events.push("failed") };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { SpeechRecognition: Recognition } });
  try {
    const r = listen(on)!;
    rec!.onresult({ results: [[{ transcript: "first" }]] });
    r.cancel();
    rec!.onresult({ results: [[{ transcript: "late" }]] });
    listen(on);
    rec!.onerror({ error: "network" });
    rec!.onend();
    Recognition.prototype.start = () => { throw new Error("no microphone"); };
    assert.equal(listen(on), null);
    assert.deepEqual(events, ["first", "failed", "failed"]);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});
