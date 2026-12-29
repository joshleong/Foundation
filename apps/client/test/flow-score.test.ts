/** What travels a data line (shell/flowScore.ts): the film's times and curve, and each mark telling the truth. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOP_S, PASS_S, amountOf, flowAt, flowEase, scoreOf } from "../src/shell/flowScore.ts";

const rows = (n: number) => Array.from({ length: n }, () => ["a"]);

test("a mark moves as the shapes in the film do, within 2 %", () => {
  const film = [0, 0.05, 0.13, 0.23, 0.35, 0.47, 0.6, 0.73, 0.84, 0.93, 1];
  film.forEach((p, i) => assert.ok(Math.abs(flowEase(i / 10) - p) < 0.02, `at ${i * 10} %: ${flowEase(i / 10)} for ${p}`));
});

test("the line grows out of its source, reaches the end and drains into it, once a loop", () => {
  const s = scoreOf("rows", rows(3));
  const at = (t: number) => flowAt(s, t, 600).line;
  assert.deepEqual(at(0), [0, 0]);
  assert.equal(at(0.8)[0], 0, "its tail waits");
  assert.ok(at(0.8)[1] > 40);
  assert.ok(at(PASS_S)[1] > 599.9, "its head has arrived");
  assert.ok(at(PASS_S)[0] > 100 && at(PASS_S)[0] < 600);
  assert.ok(at(LOOP_S - 0.001)[0] > 599.5, "all of it has gone in");
  assert.deepEqual(flowAt(s, 1.3, 600), flowAt(s, 1.3 + LOOP_S, 600), "the same moment is the same picture");
});

test("every mark rides on the drawn line, in order: which way, how much, what kind", () => {
  const s = scoreOf("text", "a few words here");
  for (let t = 0; t < LOOP_S; t += 0.02) {
    const f = flowAt(s, t, 700);
    for (const r of f.riders) assert.ok(r.at >= f.line[0] - 0.01 && r.at <= f.line[1] + 0.01, `${r.part} at ${t}`);
    const [lead, body, kind] = (["lead", "body", "kind"] as const).map((p) => f.riders.find((r) => r.part === p)?.at);
    if (lead !== undefined && body !== undefined) assert.ok(lead > body);
    if (body !== undefined && kind !== undefined) assert.ok(body > kind);
  }
});

test("the dash says how much, and nothing is said of what isn't known", () => {
  assert.deepEqual([amountOf(rows(9)), amountOf(rows(10)), amountOf(rows(100))], [1, 2, 3]);
  assert.deepEqual([amountOf("one two"), amountOf({ a: 1 }), amountOf(0), amountOf(false)], [1, 1, 1, 1]);
  assert.deepEqual([amountOf(undefined), amountOf(null), amountOf(""), amountOf([])], [null, null, null, null]);
  const span = (n: number) => flowAt(scoreOf("rows", rows(n)), 1.4, 900).riders.find((r) => r.part === "body")!.span;
  assert.ok(span(5) < span(50) && span(50) < span(500));
  assert.equal(flowAt(scoreOf("json", undefined), 1.4, 900).riders.some((r) => r.part === "body"), false);
});

test("a short line keeps the kind, then the way, and drops the amount first", () => {
  const parts = (len: number) => [...new Set(Array.from({ length: 60 }, (_, i) => flowAt(scoreOf("rows", rows(20)), i / 20, len).riders.map((r) => r.part)).flat())].sort();
  assert.deepEqual(parts(60), ["kind"]);
  assert.deepEqual(parts(120), ["kind", "lead"]);
  assert.deepEqual(parts(300), ["body", "kind", "lead"]);
});
