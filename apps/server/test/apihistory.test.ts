import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";
import { keep, resume } from "../src/apihistory.ts";

type M = Anthropic.MessageParam;
const ask = (text: string): M => ({ role: "user", content: text });
const says = (text: string): M => ({ role: "assistant", content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text }] });
const calls = (id: string): M => ({ role: "assistant", content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "tool_use", id, name: "read_board", input: {} }] });
const answers = (id: string): M => ({ role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] });
const reasons = (ms: M[]) => ms.filter((m) => typeof m.content !== "string" && m.content.some((b) => b.type === "thinking")).length;
const turn = (n: number): M[] => [ask(`ask ${n}`), calls(`c${n}`), answers(`c${n}`), says(`said ${n}`)];

test("a conversation nothing changed in goes back byte for byte, reasoning and all, as a list of its own", () => {
  const said = [...turn(1), ...turn(2)];
  const kept = keep(said, "a", 40);
  const next = resume(kept, "a");
  assert.deepEqual(next, said);
  next.push(ask("more"));
  assert.equal(kept.messages.length, 8, "a run that fails doesn't change what was kept");
  assert.deepEqual(resume(undefined, "a"), []);
});

test("older turns fall off whole: never a tool's answer without its call, and no reasoning that was made after them", () => {
  const kept = keep([1, 2, 3, 4].flatMap(turn), "a", 9);
  assert.equal(kept.messages[0].content, "ask 3");
  assert.equal(kept.messages.length, 8);
  assert.equal(reasons(kept.messages), 0);
  // the newest turn stays however long it is
  assert.equal(keep(turn(1), "a", 2).messages.length, 4);
});

test("under another model or other instructions the words, the calls and their answers stay, and the reasoning goes", () => {
  const next = resume(keep(turn(1), "a", 40), "b");
  assert.equal(next.length, 4);
  assert.equal(reasons(next), 0);
  assert.deepEqual(next[3].content, [{ type: "text", text: "said 1" }]);
  // one that was only reasoning leaves nothing, not an empty message
  assert.deepEqual(resume({ under: "a", messages: [ask("x"), { role: "assistant", content: [{ type: "thinking", thinking: "", signature: "s" }] }] }, "b"), [ask("x")]);
});

test("a run cut off in the middle keeps what it had done, without the call nothing answered", () => {
  assert.deepEqual(keep([...turn(1), ask("go on"), calls("c2")], "a", 40).messages.at(-1), ask("go on"));
  assert.equal(keep([ask("x"), calls("c1"), answers("c1")], "a", 40).messages.length, 3);
  assert.equal(keep([ask("x"), { role: "assistant", content: [] }], "a", 40).messages.length, 1);
});
