/**
 * Where a margin note stands beside its card (lib/marginNotes.ts), and a section laid out with them (state/store.ts):
 * it never covers a card or another note, never moves a card in a Grid or a Free section, goes back to the pill when
 * there is no room, and wraps with its card in a Flow section.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { notePointFrom, noteSideFrom } from "@foundation/protocol";
import { flowBlock, leaderOf, LEAD, NOTE_FIRST, NOTE_GROW, NOTE_LINE, NOTE_TYPE, NOTE_WORDS, Seats, shownWords, sidesFor, standersOf, type Rect, type Stand, type Stander } from "../src/lib/marginNotes";
import { recordedSectionFlow, type AnyObject, type Section } from "../src/state/store";

const say = (n: number) => Array.from({ length: n }, (_, i) => `word${i % 10}`).join(" ");
const note = (id: string, more: Partial<Stander> = {}): Stander => ({ id, card: "a", text: say(20), side: "auto", bornAt: 1, ...more });
const ROOM: Rect = { x: 0, y: 0, w: 1200, h: 900 };
const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const seated = (cards: Record<string, Rect>, notes: Stander[], room = ROOM) => {
  const s = new Seats(room);
  for (const [id, r] of Object.entries(cards)) s.card(id, r);
  for (const n of notes) s.seat(n);
  return s.stands();
};

test("what anyone can write is read safely: a side that isn't one is none, a place off the card comes to its edge", () => {
  assert.equal(noteSideFrom("left"), "left");
  for (const bad of ["middle", "", null, 3, {}, ["left"]]) assert.equal(noteSideFrom(bad), undefined);
  assert.deepEqual(notePointFrom({ x: 4, y: -1 }), { x: 1, y: 0 });
  for (const bad of [null, "0,0", { x: 1 }, { x: NaN, y: 0 }, { x: "1", y: 1 }, [1, 1]]) assert.equal(notePointFrom(bad), undefined);
  const read = standersOf({ a: { id: "a", about: "c", beside: "left", text: "yes", at: { x: 9, y: 0.5 } }, b: { id: "b", about: "c", beside: "sideways", text: "no" }, c: { id: "c", about: 4, beside: "left", text: "no" }, d: { id: "d", about: "c", beside: "left", text: 7 } });
  assert.deepEqual([...read].map(([k, v]) => [k, v.map((n) => n.id)]), [["c", ["a"]]]);
  assert.deepEqual(read.get("c")![0].at, { x: 1, y: 0.5 });
});

test("at most forty words are shown", () => {
  assert.equal(shownWords("  Two   words "), "Two words");
  assert.equal(shownWords(say(60)).split(" ").length, NOTE_WORDS);
  assert.ok(shownWords(say(60)).endsWith("…"));
});

test("auto takes the side with room, the nearest to the place it points at, and no side is the pill", () => {
  const a = { x: 400, y: 300, w: 300, h: 220 };
  assert.equal(seated({ a }, [note("n")]).get("a")![0].side, "right");
  const right = { x: 716, y: 300, w: 300, h: 220 };
  assert.equal(seated({ a, right }, [note("n")]).get("a")![0].side, "below");
  assert.equal(seated({ a }, [note("n", { at: { x: 0.1, y: 0.5 } })]).get("a")![0].side, "left");
  assert.equal(sidesFor({ side: "above" })[0], "above");
  // boxed in on every side
  const round = { right, left: { x: 84, y: 300, w: 300, h: 220 }, above: { x: 400, y: 64, w: 300, h: 220 }, below: { x: 400, y: 536, w: 300, h: 220 } };
  assert.equal(seated({ a, ...round }, [note("n")]).size, 0);
  // a side asked for with no room: another that has it
  assert.equal(seated({ a, right }, [note("n", { side: "right" })]).get("a")![0].side, "below");
});

test("a crowded page: no note covers a card or another note, and all stand inside what the section shows", () => {
  const cards: Record<string, Rect> = {};
  let k = 7;
  const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 60; i++) {
    const r = { x: Math.floor(rnd() * 28) * 96, y: Math.floor(rnd() * 28) * 96, w: 176 + Math.floor(rnd() * 3) * 96, h: 176 + Math.floor(rnd() * 2) * 96 };
    if (!Object.values(cards).some((o) => hits({ x: r.x - 8, y: r.y - 8, w: r.w + 16, h: r.h + 16 }, o))) cards[`c${i}`] = r;
  }
  const ids = Object.keys(cards);
  const notes = Array.from({ length: 80 }, (_, i) => note(`n${i}`, { card: ids[i % ids.length], bornAt: i, text: say(4 + ((i * 7) % 40)), ...(i % 3 ? {} : { at: { x: rnd(), y: rnd() } }) }));
  const room = { x: 0, y: 0, w: 3000, h: 3000 };
  const stands = seated(cards, notes, room);
  const all = [...stands].flatMap(([c, list]) => list.map((s) => ({ x: cards[c].x + s.x, y: cards[c].y + s.y, w: s.w, h: s.h })));
  assert.ok(all.length > 20, `${all.length} found room`);
  for (const [i, r] of all.entries()) {
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= room.w && r.y + r.h <= room.h);
    for (const c of Object.values(cards)) assert.ok(!hits(r, c), "over a card");
    for (const o of all.slice(i + 1)) assert.ok(!hits(r, o), "over another note");
  }
});

test("several on one side stand in the order of the places they point at, and a line from the first line of words meets the place", () => {
  const a = { x: 100, y: 100, w: 400, h: 500 };
  const list = seated({ a }, [note("low", { side: "right", at: { x: 0.8, y: 0.8 }, text: say(5) }), note("high", { side: "right", at: { x: 0.7, y: 0.2 }, text: say(5), bornAt: 2 })]).get("a")!;
  const by = (id: string) => list.find((s) => s.id === id)!;
  assert.ok(by("high").y < by("low").y);
  const line = leaderOf(by("high"), a);
  assert.equal(line.at(-1)![0], 280);
  assert.ok(line.every(([, y]) => Math.abs(y - 100) < 1), "level all the way");
  assert.equal(line.length, 2);
  // off that level it turns once, at 45 degrees
  const [, turn, end] = leaderOf({ ...by("high"), y: 60 }, a);
  assert.ok(Math.abs(Math.abs(turn[0] - end[0]) - Math.abs(turn[1] - end[1])) < 1e-6);
  assert.deepEqual(end, [280, 100]);
  // no place: it stops at the card's edge
  assert.deepEqual(leaderOf({ ...by("high"), at: undefined, y: 0 }, a).at(-1), [400, NOTE_FIRST]);
});

test("in a Flow section a card and its notes are one block: beside it while the room is wide enough, else under it", () => {
  const card = { w: 300, h: 200 };
  const wide = flowBlock(card, [note("n")], 900);
  assert.equal(wide.stands[0].side, "right");
  assert.ok(wide.w >= 300 + LEAD.right + 136 && wide.dx === 0);
  const slim = flowBlock(card, [note("n")], 420);
  assert.equal(slim.stands[0].side, "below");
  assert.equal(slim.w, 300);
  assert.ok(slim.h > 200 + LEAD.below);
  const left = flowBlock(card, [note("n", { side: "left" })], 900);
  assert.ok(left.dx > 0, "its card moves over for it");
  assert.deepEqual(flowBlock(card, undefined, 900), { w: 300, h: 200, dx: 0, dy: 0, stands: [] });
});

// ---------- in a section ----------

const sec = (mode?: "flow" | "free"): Section => ({ id: "s", name: "S", c0: 0, r0: 0, c1: 0, r1: 0, ...(mode ? { mode } : {}) });
const CARD = { w: 1560, h: 1160 };
const base = { sectionId: "s", name: "", x: 0, y: 0, float: false };
const card = (id: string, bornAt: number, more: object = {}) => ({ ...base, id, bornAt, w: 368, h: 272, text: "a card", ...more }) as AnyObject;
const about = (id: string, of: string, bornAt: number, more: object = {}) => ({ ...base, id, bornAt, w: 280, h: 160, about: of, beside: "auto", text: say(16), ...more }) as AnyObject;
const rects = (flow: ReturnType<typeof recordedSectionFlow>, ids: string[]) => ids.map((id) => ({ id, ...flow.pos.get(id)!, ...(flow.size.get(id) ?? { w: 368, h: 272 }) }));

test("Grid: leaving a note moves no card, a later card keeps clear of it, and one in the pill takes no room", () => {
  const cards = [card("a", 1, { cell: { c: 0, r: 0 } }), card("b", 2, { cell: { c: 8, r: 0 } }), card("c", 3)];
  const before = recordedSectionFlow(sec(), CARD, cards);
  const withNote = recordedSectionFlow(sec(), CARD, [...cards, about("n", "a", 4)]);
  for (const id of ["a", "b", "c"]) assert.deepEqual(withNote.pos.get(id), before.pos.get(id));
  assert.equal(withNote.fit, before.fit);
  assert.equal(withNote.pos.has("n"), false, "it is not a card of the section");
  // the free cells between a and b are the note's now: a card made after goes elsewhere, one made before does not move
  const two = [cards[0], cards[1]];
  const later = recordedSectionFlow(sec(), CARD, [...two, about("n", "a", 3, { beside: "right" }), card("d", 4, { w: 272 })]);
  const n = later.notes.get("a")![0];
  assert.equal(n.side, "right");
  const stood = { ...later.pos.get("a")! };
  const at = { x: stood.x + n.x, y: stood.y + n.y, w: n.w, h: n.h };
  for (const r of rects(later, ["a", "b", "d"])) assert.ok(!hits(at, r), `clear of ${r.id}`);
  assert.equal(recordedSectionFlow(sec(), CARD, [...cards, about("n", "a", 4, { beside: undefined })]).notes.size, 0);
});

test("Free and Flow: beside its card where it stands; a Flow section makes room for it", () => {
  const free = recordedSectionFlow(sec("free"), CARD, [card("a", 1, { float: true, x: 40, y: 60 }), about("n", "a", 2)]);
  assert.deepEqual(free.pos.get("a"), { x: 40, y: 60 });
  assert.equal(free.notes.get("a")![0].side, "right");
  const cards = [card("a", 1), card("b", 2), card("c", 3)];
  const flow = recordedSectionFlow(sec("flow"), CARD, [...cards, about("n", "a", 4)]);
  const n = flow.notes.get("a")![0];
  assert.ok(flow.pos.get("b")!.x >= n.x + n.w, "the next card starts after the note");
  // folded to its bar, its notes wait in the pill
  assert.equal(recordedSectionFlow(sec("flow"), CARD, [card("a", 1, { folded: true }), about("n", "a", 4)]).notes.size, 0);
});

test("eighty notes among 250 cards are placed in a few milliseconds", () => {
  const cards = Array.from({ length: 250 }, (_, i) => card(`c${i}`, i, { w: 176, h: 176, cell: { c: (i % 16) * 4, r: Math.floor(i / 16) * 3 } }));
  const notes = Array.from({ length: 80 }, (_, i) => about(`n${i}`, `c${i * 3}`, 1000 + i));
  const huge = { ...sec(), layout: { columns: 24 } } as Section;
  // the quickest of many: what the work costs, not what else the computer was doing
  const quickest = (list: AnyObject[]) => {
    let best = Infinity;
    for (let i = 0; i < 30; i++) {
      const t = performance.now();
      recordedSectionFlow(huge, { w: 9000, h: 6000 }, list);
      best = Math.min(best, performance.now() - t);
    }
    return best;
  };
  const bare = quickest(cards);
  const withNotes = quickest([...cards, ...notes]);
  assert.equal(recordedSectionFlow(huge, { w: 9000, h: 6000 }, [...cards, ...notes]).pos.size, 250);
  assert.ok(withNotes - bare < 25, `${withNotes.toFixed(1)} ms with the notes, ${bare.toFixed(1)} without`);
  if (process.env.SAY) console.log(`${withNotes.toFixed(2)} ms with the notes, ${bare.toFixed(2)} without`);
});

test("the room is worked out from the type the styles draw", () => {
  const css = readFileSync(new URL("../src/shell/margin-notes.css", import.meta.url), "utf8");
  assert.ok(css.includes(`calc(${NOTE_TYPE}px * var(--mn-k)) / calc(${NOTE_LINE}px * var(--mn-k))`));
  assert.ok(css.includes(`--mn-k: ${NOTE_GROW};`));
  assert.ok(css.includes(`calc(${NOTE_LINE}px * (${NOTE_GROW} - var(--mn-k)) / 2)`));
  const s: Stand = { id: "n", side: "above", x: 0, y: -100, w: 160, h: 72, lines: 2, cw: 200, ch: 100 };
  assert.deepEqual(leaderOf(s, { w: 200, h: 100 }).at(-1), [0.5, 0]);
});
