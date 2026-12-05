/**
 * A wire moves when data moves (shell/deliveries.ts, 2026-12-04): a delivery is a port's value changing in this
 * window, never a value merely being there.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { SENDING_MS, arrivedAt, arrivedWords, isSending, noteOutputs } from "../src/shell/deliveries";

const T = 1_000_000;

test("what a grid already held when it was opened is not a delivery", () => {
  assert.equal(noteOutputs("g-open", { a: { outputs: { rows: [{ n: 1 }] } } }, T), false);
  assert.equal(arrivedAt("a", "rows"), undefined);
  assert.equal(isSending("a", "rows", T), false);
});

test("a changed value is a delivery, for SENDING_MS", () => {
  noteOutputs("g-change", { a: { outputs: { rows: [{ n: 1 }] } } }, T);
  assert.equal(noteOutputs("g-change", { a: { outputs: { rows: [{ n: 2 }] } } }, T + 500), true);
  assert.equal(arrivedAt("a", "rows"), T + 500);
  assert.equal(isSending("a", "rows", T + 500 + SENDING_MS - 1), true);
  assert.equal(isSending("a", "rows", T + 500 + SENDING_MS), false);
});

test("the same value rebuilt by a sync is not a delivery", () => {
  noteOutputs("g-same", { a: { outputs: { rows: [{ n: 1 }], text: "hello" } } }, T);
  assert.equal(noteOutputs("g-same", { a: { outputs: { rows: [{ n: 1 }], text: "hello" } } }, T + 100), false);
  assert.equal(arrivedAt("a", "rows"), undefined);
});

test("a port's first value after the grid was opened is a delivery; another port is untouched", () => {
  noteOutputs("g-first", { a: { outputs: { one: 1 } }, b: {} }, T);
  assert.equal(noteOutputs("g-first", { a: { outputs: { one: 1 } }, b: { outputs: { two: 2 } } }, T + 10), true);
  assert.equal(arrivedAt("b", "two"), T + 10);
  assert.equal(arrivedAt("a", "one"), undefined);
});

test("another grid starts again: its values are taken stock of, not delivered", () => {
  noteOutputs("g-one", { a: { outputs: { one: 1 } } }, T);
  noteOutputs("g-one", { a: { outputs: { one: 2 } } }, T + 1);
  assert.equal(noteOutputs("g-two", { z: { outputs: { one: 9 } } }, T + 2), false);
  assert.equal(arrivedAt("a", "one"), undefined);
  assert.equal(arrivedAt("z", "one"), undefined);
});

test("while a grid is still loading, what comes in is what it held", () => {
  noteOutputs("g-load", {}, T, false);
  assert.equal(noteOutputs("g-load", { a: { outputs: { one: 1 } } }, T + 5, false), false);
  assert.equal(arrivedAt("a", "one"), undefined);
  assert.equal(noteOutputs("g-load", { a: { outputs: { one: 2 } } }, T + 9, true), true);
});

test("an undefined output is nothing on the port", () => {
  noteOutputs("g-undef", { a: { outputs: { one: undefined } } }, T);
  assert.equal(noteOutputs("g-undef", { a: { outputs: { one: undefined } } }, T + 1), false);
});

test("the words count in seconds, then minutes", () => {
  assert.equal(arrivedWords(T, T + 400), "arrived just now");
  assert.equal(arrivedWords(T, T + 12_000), "arrived 12 s ago");
  assert.equal(arrivedWords(T, T + 180_000), "arrived 3 min ago");
  assert.equal(arrivedWords(T, T + 2 * 3_600_000), "arrived 2 h ago");
});
