/** A pile of notes as data (src/lib/notePile.ts): what is out of sight, in what order, and that no note can be lost. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { canPile, onMiddle, pileUnderNote, placeInPile, topOf, turned, type PileNote } from "../src/lib/notePile";
import { clipOf, pasteCards, type ClipCard } from "../src/state/cardClip";
import type { NoteMeta } from "../src/state/store";

const bag = (...ns: PileNote[]) => Object.fromEntries(ns.map((n) => [n.id, n]));
const n = (id: string, more: Partial<PileNote> = {}): PileNote => ({ id, sectionId: "s", ...more });

test("the notes under a top one, nearest first", () => {
  const notes = bag(n("a"), n("b", { under: "a", underAt: 2 }), n("c", { under: "a", underAt: 1 }), n("d"));
  assert.deepEqual(pileUnderNote("a", notes).map((x) => x.id), ["c", "b"]);
  assert.equal(topOf(notes.b!, notes)?.id, "a");
  assert.equal(topOf(notes.d!, notes), null);
});

test("a note is never lost: its top gone, elsewhere, itself, or two under each other, and it shows as a card", () => {
  const gone = bag(n("b", { under: "a" }));
  assert.equal(topOf(gone.b!, gone), null);
  const moved = bag(n("a", { sectionId: "t" }), n("b", { under: "a" }));
  assert.equal(topOf(moved.b!, moved), null);
  const self = bag(n("a", { under: "a" }), n("b", { under: "a" }));
  assert.equal(topOf(self.a!, self), null);
  assert.equal(topOf(self.b!, self)?.id, "a");
  const both = bag(n("a", { under: "b" }), n("b", { under: "a" }));
  assert.equal(topOf(both.a!, both), null);
  assert.equal(topOf(both.b!, both), null);
  // whatever the links are, some note of every group is drawn
  const ids = ["a", "b", "c"];
  const links = [undefined, ...ids];
  for (const x of links) for (const y of links) for (const z of links) {
    const notes = bag(n("a", { under: x }), n("b", { under: y }), n("c", { under: z }));
    for (const id of ids) {
      const top = topOf(notes[id]!, notes);
      if (top) assert.equal(topOf(top, notes), null, `${id} hides under ${top.id}, which is drawn (${x} ${y} ${z})`);
    }
  }
});

test("what can be put on what", () => {
  const notes = bag(n("a"), n("b"), n("u", { under: "a" }), n("line", { line: true }), n("margin", { about: "a" }), n("far", { sectionId: "t" }));
  assert.equal(canPile("b", "a", notes), true);
  assert.equal(canPile("a", "b", notes), true);
  for (const [s, t] of [["a", "a"], ["b", "u"], ["line", "a"], ["margin", "a"], ["far", "a"], ["none", "a"]]) assert.equal(canPile(s!, t!, notes), false, `${s} on ${t}`);
});

test("a turn goes round and comes back", () => {
  assert.deepEqual(turned(["a", "b", "c"], 1), ["b", "c", "a"]);
  assert.deepEqual(turned(turned(["a", "b", "c"], 1), -1), ["a", "b", "c"]);
  assert.deepEqual(turned(["a"], 1), ["a"]);
});

test("the middle of a note stacks, its edges do not", () => {
  const box = { x: 100, y: 100, w: 200, h: 100 };
  assert.equal(onMiddle({ x: 200, y: 150 }, box), true);
  assert.equal(onMiddle({ x: 110, y: 150 }, box), false);
  assert.equal(onMiddle({ x: 200, y: 105 }, box), false);
});

test("a copied pile pastes as a pile of its own; a note copied from under one pastes as a card", () => {
  const note = (id: string, more: object = {}) => ({ id, name: id, text: id, sectionId: "s", x: 10, y: 10, w: 300, h: 200, float: true, bornAt: 1, ...more }) as NoteMeta;
  const clip = (m: NoteMeta) => (clipOf(m) as { clip: ClipCard }).clip;
  let k = 0;
  const opts = { round: 1, now: 5, id: (p: string) => `${p}_${++k}`, tableNames: [] };
  const [b, a] = pasteCards([clip(note("b", { under: "a", underAt: 0 })), clip(note("a"))], { sectionId: "s" }, opts).map((p) => p.card as NoteMeta);
  assert.equal(b!.under, a!.id);
  assert.notEqual(a!.id, "a");
  assert.deepEqual([b!.x, b!.y], [a!.x, a!.y]);
  const [alone] = pasteCards([clip(note("b", { under: "a", underAt: 0 }))], { sectionId: "s" }, opts).map((p) => p.card as NoteMeta);
  assert.equal(alone!.under, undefined);
});

test("the pile's index counts from the note made first, goes up by one with a turn and comes round", () => {
  const made: Record<string, number> = { a: 30, b: 10, c: 20 };
  const at = (order: string[]) => placeInPile(order.map((id) => ({ id, bornAt: made[id] })));
  let order = ["b", "a", "c"];
  const seen = [at(order)];
  for (let i = 0; i < 3; i++) seen.push(at((order = turned(order, 1))));
  assert.deepEqual(seen, [0, 1, 2, 0]);
  assert.equal(at(turned(["b", "a", "c"], -1)), 2);
  assert.equal(placeInPile([{ id: "x" }]), 0);
});
