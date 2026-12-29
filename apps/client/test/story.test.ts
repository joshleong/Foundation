/**
 * The tall timeline's story (src/timeline/story.ts): a run of the same thing is one stop, each kind has an icon, where
 * the playhead is, what a stop shows from its own facts (withheld and junk included), and how a card that has gone last
 * looked, read from the history without moving or writing anything.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { boardMaps, setNoteText, TIMELINE_KINDS, type TakeFrames, type TimelineEvent } from "@foundation/protocol";
import { eventIcon, lastLooks, plainWords, storyAt, storyLook, storyOf, storyWindow } from "../src/timeline/story";
import { photoProblem } from "../src/lib/photoRules";

const MIN = 60_000;
let n = 0;
const ev = (kind: string, at: number, p: Partial<TimelineEvent> = {}): TimelineEvent => ({ id: `e${n++}`, board: "b", section: "s", at, kind, actor: { kind: "person", id: "ada", name: "Ada" }, text: kind, ...p });
const kai = { kind: "person" as const, id: "kai", name: "Kai" };

test("a run of the same thing by the same hand is one stop; another hand, kind, a held-back one or a long pause starts the next", () => {
  const s = storyOf([
    ev("card.add", 3 * MIN, { object: "c" }), ev("card.add", 1 * MIN, { object: "a" }), ev("card.add", 2 * MIN, { object: "b" }),
    ev("card.add", 4 * MIN, { object: "d", actor: kai }),
    ev("card.add", 30 * MIN, { object: "e", actor: kai }),
    ev("card.edit", 31 * MIN, { object: "e", actor: kai, text: "edited “E”" }), ev("card.edit", 33 * MIN, { object: "e", actor: kai, text: "edited “E”" }),
    ev("chat.message", 34 * MIN), ev("chat.message", 34 * MIN + 1),
  ]);
  assert.deepEqual(s.map((x) => [x.events.length, x.text]), [[3, "added 3 cards"], [1, "card.add"], [1, "card.add"], [2, "edited “E”"], [1, "chat.message"], [1, "chat.message"]]);
  assert.equal(s[0].at, MIN, "a stop stands where it began");
});

test("a huddle carried between sections is one stop, and what is before the range isn't a stop in it", () => {
  const ref = { type: "huddle" as const, id: "h1" };
  assert.equal(storyOf([ev("huddle", 1, { ref }), ev("huddle", 5, { ref }), ev("huddle", 9, { ref: { type: "huddle", id: "h2" } })]).length, 2);
  assert.equal(storyOf([ev("card.add", 1), ev("card.add", 50)], 10).length, 1);
});

test("every kind the timeline keeps has an icon of its own meaning; one it doesn't know has the plain one", () => {
  for (const kind of Object.keys(TIMELINE_KINDS)) assert.notEqual(eventIcon({ kind }), "other", kind);
  assert.equal(eventIcon({ kind: "card.place", data: { how: "size" } }), "resize");
  assert.equal(eventIcon({ kind: "constructor" }), "other");
});

test("the stop at the playhead is the last begun by then; now is the last; a long story draws a window", () => {
  const s = storyOf([ev("chat.ask", 10), ev("chat.answer", 20), ev("chat.ask", 30)]);
  assert.deepEqual([storyAt(s, 5), storyAt(s, 20), storyAt(s, 25), storyAt(s, null)], [-1, 1, 1, 2]);
  assert.equal(storyAt([], null), -1);
  assert.deepEqual(storyWindow(500, 250, 40), [210, 290]);
  assert.deepEqual(storyWindow(10, -1, 40), [0, 10]);
});

test("a stop shows only its own facts: what is held back stays held back, and junk is a drawing, never an error", () => {
  const look = (e: TimelineEvent) => storyLook(storyOf([e])[0]);
  assert.deepEqual(look(ev("chat.answer", 1, { withheld: "Only Kai sees it", data: { body: "secret" } })), { is: "withheld", words: "Only Kai sees it" });
  assert.deepEqual(look(ev("huddle", 1, { data: { people: ["Ada", 7, "", "Kai"] } })), { is: "people", names: ["Ada", "Kai"] });
  assert.deepEqual(look(ev("wire.add", 1, { text: "wired “A” to “B”" })), { is: "wire", from: "A", to: "B", cut: false, ends: [null, null] });
  assert.equal((look(ev("section.mode", 1, { data: { mode: { x: 1 } } })) as { mode: string }).mode, "grid");
  assert.deepEqual(look(ev("note.audio", 1, { data: { note: { peaks: ["loud", 4, -1], ms: "long" } } })), { is: "wave", ms: 0, peaks: [0, 1, 0] });
  for (const kind of [...Object.keys(TIMELINE_KINDS), "later.kind"]) for (const data of [undefined, { card: 7, name: {}, note: "x", people: 4, body: 9, track: [], command: {} }]) look(ev(kind, 1, { data }));
  const many = storyLook(storyOf([1, 2, 3, 4, 5].map((i) => ev("card.add", i, { object: `c${i}` })))[0]);
  assert.equal(many.is === "cards" && many.cards.length + many.more, 5);
});

test("a card that has gone is shown as it last was, and reading it leaves the history as it was", () => {
  const doc = new Y.Doc();
  const m = boardMaps(doc);
  const note = { id: "n", kind: "note", sectionId: "s", name: "Brief", x: 0, y: 0, w: 1, h: 1, float: false, bornAt: 1 };
  m.objects.set("n", note as never);
  setNoteText(doc, "n", "first");
  const base = Y.encodeStateAsUpdate(doc);
  const updates: TakeFrames["updates"] = [];
  let at = 1;
  doc.on("update", (update: Uint8Array) => updates.push({ at: at++, update }));
  doc.transact(() => m.objects.set("p", { id: "p", kind: "media", media: "image", src: "/files/f_1", sectionId: "s", name: "Part" } as never));
  setNoteText(doc, "n", "# Last\n\n- **words** here");
  doc.transact(() => (m.objects.delete("n"), m.noteText.delete("n"), m.objects.delete("p")));
  const frames = { head: {}, base, updates, cursors: [] } as unknown as TakeFrames;
  const looks = lastLooks(frames, new Set(["n", "p", "never"]));
  assert.deepEqual([...looks].sort(), [["n", { words: "Last\nwords here" }], ["p", { src: "/files/f_1" }]]);
  assert.equal(frames.updates.length, updates.length);
  assert.equal(lastLooks({ ...frames, base: new Uint8Array([9, 9]) }, new Set(["n"])).size, 0, "a history that doesn't read");
});

test("a note's marks come off its words", () => {
  assert.equal(plainWords("## Title\n\n- [ ] do *this*\n1. [link](https://x.test)"), "Title\ndo this\nlink");
  assert.equal(plainWords({}), "");
});

test("a photo is checked before it is sent: a picture, not empty, at most 8 MB", () => {
  assert.equal(photoProblem({ type: "image/png", size: 10 }), null);
  assert.match(photoProblem({ type: "image/svg+xml", size: 10 })!, /PNG, JPEG/);
  assert.match(photoProblem({ type: "image/png", size: 9 * 1024 * 1024 })!, /8 MB/);
  assert.match(photoProblem({ type: "image/png", size: 0 })!, /empty/);
});
