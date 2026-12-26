/** What a person says to the grid that is done at once, with no agent (src/quick/parse.ts), and what is left to one. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { block, type Cell } from "../src/lib/cellGrid";
import { askBody, isArranging } from "../src/quick/ask";
import { changesBoard, named, parseQuick, type QuickCard, type QuickWorld } from "../src/quick/parse";
import { getState, holdDrawing, requestSnap, subscribe } from "../src/state/store";

const card = (id: string, kind: QuickCard["kind"], name: string, section = "a", words = ""): QuickCard => ({ id, kind, name, section, words });
const world: QuickWorld = {
  cards: [
    card("n1", "note", "Pricing", "a", "What we charge a seat"),
    card("n2", "note", "Launch week", "a", "Pricing goes live Monday"),
    card("n3", "note", "Hiring", "b", "Two engineers"),
    card("t1", "table", "Suppliers", "b"),
    card("t2", "table", "Parts", "a"),
    card("p1", "picture", "Hero shot", "b"),
  ],
  sections: [{ id: "a", name: "Research" }, { id: "b", name: "Q3 plan" }, { id: "c", name: "Launch" }],
  these: ["n3", "t1"],
  here: "b",
};
const say = (s: string, w = world) => parseQuick(s, w);

test("cards are gathered by kind, by what they are about, by name and by what is picked", () => {
  assert.deepEqual(say("Put all the notes in Launch."), { do: "gather", moves: [{ ids: ["n1", "n2", "n3"], to: "c", how: "pack" }] });
  assert.deepEqual(say("okay, bring the notes about pricing here"), { do: "gather", moves: [{ ids: ["n1", "n2"], to: "b", how: "pack" }] });
  assert.deepEqual(say("move suppliers to research"), { do: "gather", moves: [{ ids: ["t1"], to: "a", how: "pack" }] });
  assert.deepEqual(say("Collect Pricing, Hiring and Parts into launch please"), { do: "gather", moves: [{ ids: ["n1", "n3", "t2"], to: "c", how: "pack" }] });
  assert.deepEqual(say("put these in a row"), { do: "gather", moves: [{ ids: ["n3", "t1"], to: "b", how: "row" }] });
  assert.deepEqual(say("line up the notes in Research"), { do: "gather", moves: [{ ids: ["n1", "n2"], to: "a", how: "row" }] });
  assert.deepEqual(say("stack all the tables"), { do: "gather", moves: [{ ids: ["t1", "t2"], to: "b", how: "column" }] });
  assert.deepEqual(say("move everything in Q3 plan to Launch"), { do: "gather", moves: [{ ids: ["n3", "t1", "p1"], to: "c", how: "pack" }] });
});

test("the view, a section's mode, tidying and undo", () => {
  assert.deepEqual(say("show me everything"), { do: "fit" });
  assert.deepEqual(say("go to research"), { do: "go", kind: "section", id: "a" });
  assert.deepEqual(say("find the hiring note"), { do: "go", kind: "object", id: "n3" });
  assert.deepEqual(say("make Research a flow"), { do: "mode", section: "a", mode: "flow" });
  assert.deepEqual(say("tidy up"), { do: "tidy", section: "b" });
  assert.deepEqual(say("tidy up launch"), { do: "tidy", section: "c" });
  assert.deepEqual(say("undo that"), { do: "undo" });
  assert.equal(changesBoard({ do: "fit" }), false);
  assert.equal(changesBoard({ do: "undo" }), true);
});

test("what it can't be sure of goes to the agents: a name that fits two, one that fits none, and any other work", () => {
  for (const s of ["move the note to Launch", "go to plans for tomorrow", "put the invoices in Launch", "delete all the notes", "send the pricing note to Dana", "write a summary of Research", "buy more parts", "add a note to Research", ""]) assert.equal(say(s), null, s);
  assert.equal(say("put these in a row", { ...world, these: [] }), null);
  assert.equal(say("bring the notes here", { ...world, here: null }), null);
});

test("a name heard a letter off is still that name, and never one of two", () => {
  assert.equal(named("supplyers", [{ name: "Suppliers" }])?.name, "Suppliers");
  assert.equal(named("part", [{ name: "Parts" }, { name: "Parts archive" }])?.name, "Parts");
  assert.equal(named("archive", [{ name: "Parts archive" }, { name: "Old archive" }]), null);
});

test("reading a sentence on a grid of 400 cards takes no time a person could notice", () => {
  const cards = Array.from({ length: 400 }, (_, i) => card(`c${i}`, "note", `Card number ${i}`, "a", "some words about parts and prices ".repeat(6)));
  const t = performance.now();
  for (let i = 0; i < 10; i++) say("put all the notes about prices in Launch", { ...world, cards });
  assert.ok((performance.now() - t) / 10 < 40);
});

test("a group is put down as one block, clear of the cards already there", () => {
  const items = [{ id: "a", w: 2, h: 1 }, { id: "b", w: 2, h: 2 }, { id: "c", w: 1, h: 1 }];
  const at = (how: "row" | "column" | "pack", fixed: Cell[] = []) => Object.fromEntries([...block(items, 4, how, fixed)].map(([id, c]) => [id, [c.c, c.r]]));
  assert.deepEqual(at("row"), { a: [0, 0], b: [2, 0], c: [0, 2] });
  assert.deepEqual(at("column"), { a: [0, 0], b: [0, 1], c: [0, 3] });
  assert.deepEqual(at("pack"), { a: [0, 0], b: [2, 0], c: [0, 1] });
  // a card in the way: the whole block goes under it, and one that only leaves a gap too small for the block is passed
  assert.deepEqual(at("row", [{ c: 3, r: 0, w: 1, h: 2 }]), { a: [0, 2], b: [2, 2], c: [0, 4] });
  assert.deepEqual(at("column", [{ c: 0, r: 0, w: 1, h: 1 }, { c: 0, r: 3, w: 1, h: 1 }]), { a: [0, 4], b: [0, 5], c: [0, 7] });
});

test("only arranging and looking wait for the small model; work for an agent goes straight to one", () => {
  for (const s of ["put anything to do with money on the left", "sort these by who they're for", "where's the thing about hiring"]) assert.equal(isArranging(s), true, s);
  for (const s of ["write a summary of Research", "put together and create a budget table", "delete the old ones", "what does the pricing note say"]) assert.equal(isArranging(s), false, s);
});

test("the small model is sent names and first words, and never a part of a grid as if it were all of it", () => {
  const body = askBody("sort these", "seat", { ...world, cards: [card("n", "note", "x".repeat(200), "a", "word ".repeat(200))] })!;
  assert.equal(body.cards[0].name.length, 80);
  assert.ok(body.cards[0].words.length <= 160);
  assert.equal(askBody("sort these", "seat", { ...world, cards: Array.from({ length: 401 }, (_, i) => card(`c${i}`, "note", "n")) }), null);
});

test("while drawing is held nothing is told of a change, and once it is let go it is told once", () => {
  const seen: string[] = [];
  const off = subscribe(() => seen.push("drawn"));
  const draw = holdDrawing();
  requestSnap({ kind: "all" });
  assert.deepEqual(seen, []);
  assert.equal(getState().snapRequest?.kind, "all");
  draw();
  draw();
  assert.deepEqual(seen, ["drawn"]);
  off();
});
