/**
 * Talking to an agent invited into a shared call (lib/sharedCouncil.ts): which lines are for it, and what it says
 * without its model. 2026-12-24, Josh: it "doesn't respond to me talking … and I can see my words being transcribed".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { HuddleLine, MeetingSeat } from "@foundation/protocol";
import { addressedTask, askedMember, smallTalk } from "../src/lib/sharedCouncil.ts";

const seat = (name: string, invitation = "inv-" + name) =>
  ({ name, state: "listening", by: "Ada", hostPeer: "me", invitation, council: { place: "*", seatId: name } }) as unknown as MeetingSeat;
const line = (text: string, source: HuddleLine["source"] = "speech", speaker = "Ada Lovelace") => ({ id: text, at: 1, text, source, speaker }) as HuddleLine;
const owen = seat("Owen");
const ask = (text: string, over: Partial<Parameters<typeof askedMember>[1]> = {}, source?: HuddleLine["source"]) =>
  askedMember(line(text, source), { agents: [owen], you: "me", alone: true, lines: [], speaking: false, ...over }, new Set(["inv-Owen", "inv-Mira"]));

test("a name first or last calls the agent, by the shared server's own list of cases", () => {
  const cases = JSON.parse(readFileSync(new URL("../../chatserver/tests/addressed.json", import.meta.url), "utf8"));
  for (const [text, task] of cases.addressed) assert.equal(addressedTask(text, cases.name), task, text);
  for (const text of cases.not) assert.equal(addressedTask(text, cases.name), undefined, text);
});

test("one person and one agent: any line is for it, and only its name lets it write", () => {
  assert.deepEqual(ask("What should we do first?"), { member: owen, task: "What should we do first?", named: false });
  assert.equal(ask("What should we do first, Owen?")?.named, true);
  assert.equal(ask("What should we do first?", { alone: false }), undefined, "someone else is in the call");
  assert.equal(ask("What should we do first?", { agents: [owen, seat("Mira")] }), undefined, "two agents");
  assert.equal(ask("Owen, what should we do first?", { alone: false, agents: [owen, seat("Mira")] })?.member, owen);
  assert.equal(ask("What should we do first?", { you: "another" }), undefined, "invited from another computer");
  assert.equal(ask("What should we do first?", {}, "agent"), undefined);
});

test("a breath, a cough and the agent's own voice coming back ask nothing", () => {
  for (const noise of ["Thank you.", "[BLANK_AUDIO]", "(coughs)", "Um...", "you"]) assert.equal(ask(noise), undefined, noise);
  assert.ok(ask("Owen, thank you."));
  const lines = [line("Start with the fixture, then check both cameras.", "agent", "Owen")];
  assert.equal(ask("Start with the fixture then check both cameras", { lines }), undefined);
  assert.ok(ask("Should I start with the lights or the fixture?", { lines }));
  assert.equal(ask("Both cameras.", { lines, speaking: true }), undefined);
  assert.ok(ask("Can you hear me?", { lines: [line("Yes, I can hear you.", "agent", "Owen")] }));
});

test("a hello, a sound check and thanks are answered at once, in plain words", () => {
  const say = (task: string, source: HuddleLine["source"] = "speech") => smallTalk(task, "Owen", line(task, source));
  assert.equal(say("can you hear me?"), "Yes, I can hear you.");
  assert.equal(say("Hello, hello, can you hear me now?"), "Yes, I can hear you.");
  assert.equal(say("Testing, one two."), "Yes, I can hear you.");
  assert.equal(say("are you there", "typed"), "Yes, I’m here.");
  assert.equal(say("Hello!"), "Hi Ada. What are we working on?");
  assert.equal(say(""), "I’m here. What do you need?");
  assert.equal(say("Great, thanks"), "Any time.");
  assert.match(say("What can you do?") ?? "", /^I’m Owen\./);
  for (const real of ["Can you hear the fan in that clip?", "What do you think we should do first?", "How are you going to test it?", "Stop the test at noon?"])
    assert.equal(say(real), undefined, real);
});
