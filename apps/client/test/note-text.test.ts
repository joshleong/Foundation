/** What a note says of itself (notes/noteText.ts), and the keys that say what a line is (lib/keys.ts lineKey). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { countsOf, outlineOf, plainWords, STARTS } from "../src/notes/noteText.ts";
import { NOTE_BLOCKS, rankBlocks } from "../src/notes/blocks.ts";
import { lineKey } from "../src/lib/keys.ts";

test("the outline is the headings in order, without their marks, and nothing from a code block", () => {
  const md = "# Rotor **plan**\n\ntext\n\n## [Specs](https://a.example)\n\n```\n# not a heading\n```\n\n### Later";
  assert.deepEqual(outlineOf(md), [
    { level: 1, text: "Rotor plan", at: 0 },
    { level: 2, text: "Specs", at: 1 },
    { level: 3, text: "Later", at: 2 },
  ]);
});

test("the counts are of what is read: words, and to-dos with how many are done", () => {
  const c = countsOf("## Two words\n\n- [x] three more words\n- [ ] one\n\n| a | b |\n| --- | --- |\n| c | d |\n\n---");
  assert.deepEqual(c, { words: 10, minutes: 1, todos: 2, done: 1 });
  assert.deepEqual(countsOf(""), { words: 0, minutes: 0, todos: 0, done: 0 });
  assert.equal(countsOf(Array(660).fill("word").join(" ")).minutes, 3);
  assert.equal(plainWords("snake_case stays, *this* does not"), "snake_case stays, this does not");
});

test("a start holds only what a note keeps: no empty points, which are not written down", () => {
  for (const s of STARTS) assert.doesNotMatch(s.md, /^- *$/m, s.id);
});

test("a table is a block the slash menu finds", () => {
  assert.equal(rankBlocks("table")[0].id, "table");
  assert.equal(new Set(NOTE_BLOCKS.map((b) => b.id)).size, NOTE_BLOCKS.length);
});

test("the line keys read the key, not the character, and leave AltGr alone", () => {
  const e = (code: string, o: object = {}) => ({ code, metaKey: false, ctrlKey: true, altKey: false, shiftKey: false, ...o });
  assert.equal(lineKey(e("Digit2", { altKey: true }), false), "h2");
  assert.equal(lineKey(e("Digit0", { altKey: true }), false), "p");
  assert.equal(lineKey(e("Digit9", { shiftKey: true }), false), "todo");
  assert.equal(lineKey(e("KeyX", { shiftKey: true }), false), "strike");
  assert.equal(lineKey(e("Digit2", { altKey: true, getModifierState: () => true }), false), null);
  assert.equal(lineKey(e("Digit2"), false), null);
  assert.equal(lineKey(e("Digit2", { altKey: true }), true), null);
});
