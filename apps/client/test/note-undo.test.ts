/**
 * Undo and a note's words (2026-12-21): which keys carry on the phrase being typed (lib/keysHeld.ts), and where the
 * caret goes after a step back or forward in the words (lib/caret.ts). The whole of it, in two browsers:
 * e2e/note-undo.spec.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { carriesOn, type TextKey } from "../src/lib/keysHeld.ts";
import { changeEnd, looseSpaces, mapCaret } from "../src/lib/caret.ts";

const note = {};
const k = (key: string, text: unknown = note, mod = false): TextKey => ({ text, key, mod });

test("the letters of a phrase are one step; another text, a new line, leaving or a shortcut starts the next", () => {
  assert.equal(carriesOn(k("a"), k("b")), true);
  assert.equal(carriesOn(k("a"), k("Shift")), true, "a capital is part of the phrase");
  assert.equal(carriesOn(k("a"), k("Backspace")), true);
  assert.equal(carriesOn(null, k("a")), false, "the first letter");
  assert.equal(carriesOn(k("a", {}), k("a")), false, "another note");
  for (const key of ["Enter", "Tab", "Escape"]) assert.equal(carriesOn(k("a"), k(key)), false, key);
  assert.equal(carriesOn(k("a"), k("v", note, true)), false, "a paste is a step of its own");
  assert.equal(carriesOn(k("a", null), k("b", null)), false, "a key on the grid always starts a step");
});

test("after a step the caret is at the end of what it changed", () => {
  assert.equal(changeEnd("Call", "Call the supplier"), 17, "words put back at the end");
  assert.equal(changeEnd("Call the supplier", "Call"), 4, "and taken away");
  assert.equal(changeEnd("one four", "one two four"), 8, "in the middle");
  assert.equal(changeEnd("", ""), 0);
});

test("when someone else writes, the caret stays with the words it was among", () => {
  assert.equal(mapCaret(4, "mine", "theirs mine"), 11, "written before it");
  assert.equal(mapCaret(4, "mine", "mine theirs"), 4, "written after it");
  assert.equal(mapCaret(0, "", "theirs"), 0);
});

test("the spaces at the caret that the markdown doesn't hold are known, and nothing else is taken for them", () => {
  assert.equal(looseSpaces(5, "mine ", "mine"), " ");
  assert.equal(looseSpaces(6, "mine  theirs", "minetheirs"), "  ", "at the end of a line with another after it");
  assert.equal(looseSpaces(4, "mine", "mine"), "");
  assert.equal(looseSpaces(3, "a b c", "a b c"), "", "a space inside a line is held");
  assert.equal(looseSpaces(5, "mine!", "mine"), "", "a letter is never dropped as a space");
  assert.equal(looseSpaces(2, "a bc ", "a bc"), "", "not where the caret is");
});
