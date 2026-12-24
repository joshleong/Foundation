/**
 * Watching a build (docs/timeline.md "Watching a build"): the pace, what is on the grid after each change, what the
 * camera frames and the words under it. Everything here is made up.
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { boardMaps, type CursorSample, type ObjectDoc, type TableDoc, type TimelineEvent } from "@foundation/protocol";
import { pastTable } from "../src/panels/pastTable";
import { buildPace, MAX_BEAT, PACE_LEAD, PACE_TAIL, playOn } from "../src/timeline/logic";
import { CAMERA_SPEED, CAPTION_HOLD, LEGIBLE, SHOT_HOLD, buildBeats, buildCaptions, buildScript, buildSteps, cameraPath, captionAt, planSays, planShots, sayAt, shotAt, standsOf, stateAt, whoWords, wordsFor, workedFor, workingAt, type BuildStep, type Rect } from "../src/timeline/build";

const T0 = 1_760_000_000_000;
const MIN = 60_000;
const near = (a: number, b: number, by = 1) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);

// ---------- the pace ----------

/** a long build: bursts of work with pauses of up to forty minutes */
function longBuild(n = 1500) {
  let t = T0;
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: n }, (_, i) => ({ at: (t += i % 200 === 199 ? 40 * MIN : 400 + next() * 9000) }));
}

test("a build is played over the length chosen, every change at its own moment, in order", () => {
  const beats = longBuild();
  for (const minutes of [1, 3, 5]) {
    const pace = buildPace(beats, { length: minutes * MIN });
    near(pace.length, minutes * MIN);
    assert.equal(pace.beats.length, beats.length, "no change is left out");
    for (let i = 0; i < beats.length; i++) {
      assert.equal(pace.beats[i].at, beats[i].at);
      if (i) assert.ok(pace.beats[i].p > pace.beats[i - 1].p, "each after the one before");
      near(pace.boardAt(pace.beats[i].p), beats[i].at, 0.01);
      near(pace.playAt(beats[i].at), pace.beats[i].p, 0.01);
    }
  }
});

test("the map only goes forwards, both ways, and its ends are the build's", () => {
  const pace = buildPace(longBuild(300), { length: 3 * MIN, from: T0 - 5000, to: T0 + 100 * 60 * MIN });
  let was = -Infinity;
  for (let p = 0; p <= pace.length; p += 37) {
    const t = pace.boardAt(p);
    assert.ok(t > was, `board time stood still at ${p}`);
    near(pace.playAt(t), p, 0.5);
    was = t;
  }
  assert.equal(pace.boardAt(-10), T0 - 5000);
  assert.equal(pace.boardAt(pace.length + 10), T0 + 100 * 60 * MIN);
});

test("forty quiet minutes are a beat, no more than twice an ordinary step", () => {
  const at = [0, 2_000, 4_000, 4_000 + 40 * MIN, 6_000 + 40 * MIN, 8_000 + 40 * MIN].map((d) => ({ at: T0 + d }));
  const { beats } = buildPace(at, { length: MIN / 4 });
  const gap = (i: number) => beats[i + 1].p - beats[i].p;
  assert.ok(gap(2) > gap(1), "a pause still reads as one");
  assert.ok(gap(2) <= gap(1) * 2);
});

test("a short build ends early rather than drag, and an empty one still plays", () => {
  const few = buildPace([{ at: T0 }, { at: T0 + MIN }, { at: T0 + 2 * MIN }], { length: 5 * MIN });
  assert.ok(few.length <= PACE_LEAD + PACE_TAIL + 2 * MAX_BEAT);
  near(few.beats[0].p, PACE_LEAD);
  assert.ok(buildPace([], { length: MIN, from: T0, to: T0 + 10 }).length > 0);
  const one = buildPace([{ at: T0 }], { length: MIN });
  near(one.boardAt(one.beats[0].p), T0, 0.01);
});

test("changes at one moment are one beat; a heavier change is given more room", () => {
  const { beats } = buildPace([{ at: T0, weight: 0.3 }, { at: T0, weight: 1.5 }, { at: T0 + 2000, weight: 0.3 }, { at: T0 + 4000 }], { length: 12_000 });
  assert.equal(beats.length, 3);
  assert.ok(beats[1].p - beats[0].p > 3 * (beats[2].p - beats[1].p));
});

// ---------- what is on the grid ----------

const table = (id: string, sectionId: string, more: object = {}) => ({ id, kind: "table", name: id, sectionId, x: 0, y: 0, cols: 2, rows: 2, bornAt: 0, ...more }) as unknown as ObjectDoc;
function grid(steps: Array<(m: ReturnType<typeof boardMaps>, doc: Y.Doc) => void>) {
  const doc = new Y.Doc();
  const base = Y.encodeStateAsUpdate(doc);
  const updates: Array<{ at: number; update: Uint8Array }> = [];
  steps.forEach((fn, i) => {
    let got: Uint8Array | null = null;
    const keep = (u: Uint8Array) => (got = u);
    doc.on("update", keep);
    doc.transact(() => fn(boardMaps(doc), doc));
    doc.off("update", keep);
    updates.push({ at: T0 + i * 1000, update: got! });
  });
  return { doc, frames: { base, updates } };
}
const section = (id: string) => ({ id, name: id, c0: 0, r0: 0, c1: 0, r1: 0 });

test("the script says when each card came, changed and settled, and counts what is there", () => {
  const { doc, frames } = grid([
    (m) => m.sections.set("s1", section("s1")),
    (m) => m.objects.set("a", table("a", "s1")),
    (m) => m.cells.set("a", { "0,0": "made up" }),
    (m) => m.objects.set("a", table("a", "s1", { x: 400, w: 300 })), // only moved: the same card to look at
    (m) => m.objects.set("b", table("b", "s1")),
    (m) => m.links.set("w", { id: "w", from: { panel: "a", port: "o" }, to: { panel: "b", port: "i" } }),
    (m) => m.objects.delete("b"),
    (m) => m.sections.set("s2", { ...section("s2"), archived: true }),
  ]);
  const before = Y.encodeStateVector(doc);
  const s = buildScript(frames, doc);
  assert.deepEqual(Y.encodeStateVector(doc), before, "the live board is only read");
  assert.equal(s.n, 8);
  assert.equal(stateAt(s.cards.get("a"), 1), undefined);
  assert.deepEqual(stateAt(s.cards.get("a"), 2), { k: 2, section: "s1", same: false });
  assert.equal(stateAt(s.cards.get("a"), 3)?.same, true);
  assert.equal(s.cards.get("a")!.length, 2, "a move is not another look");
  assert.equal(stateAt(s.cards.get("b"), 5)?.same, false, "a card that is gone now is never the live one");
  assert.equal(stateAt(s.cards.get("b"), 7)?.section, null);
  assert.equal(stateAt(s.wires.get("w"), 6)?.there, true);
  assert.deepEqual(s.counts.map((c) => `${c.sections}/${c.cards}/${c.wires}`), ["0/0/0", "1/0/0", "1/1/0", "1/1/0", "1/1/0", "1/2/0", "1/2/1", "1/1/1", "1/1/1"]);
});

test("a malformed card costs itself, never the script", () => {
  const { doc, frames } = grid([(m) => m.sections.set("s1", section("s1")), (m) => m.objects.set("bad", 7 as unknown as ObjectDoc), (m) => m.objects.set("odd", { id: "odd", kind: "note" } as unknown as ObjectDoc), (m) => m.objects.set("a", table("a", "s1"))]);
  const s = buildScript(frames, doc);
  assert.equal(stateAt(s.cards.get("a"), 4)?.same, true);
  assert.equal(s.cards.has("bad"), false);
});

// ---------- who did what ----------

let n = 0;
const ev = (kind: string, d: number, p: Partial<TimelineEvent> = {}): TimelineEvent =>
  ({ id: `e${++n}`, at: T0 + d, kind, lane: "changes", actor: { kind: "agent", id: "agent:one", name: "Stage's agent", for: "Stage" }, section: "s1", text: `added a table “T${n}”`, ...p }) as TimelineEvent;

test("the label an agent gives itself is shown as a label, over the server's word on whose it is", () => {
  const e = [
    ev("card.add", 0, { object: "a", data: { as: "Ada", claimed: true, card: "table", name: "T" } }),
    ev("card.add", 10, { object: "b", data: { card: "note" } }),
    ev("agent.tool", 10, { object: "b", data: { as: "Babbage", claimed: true } }),
    ev("card.add", 20, { object: "c", data: { as: "Mallory" } }), // not marked as a claim: not a label
    ev("card.add", 30, { object: "d", actor: { kind: "person", id: "p1", name: "Kai Moreno" }, data: { as: "Ada", claimed: true } }),
  ] as TimelineEvent[];
  const { steps } = buildSteps(e, [T0, T0 + 10, T0 + 20, T0 + 30], (t) => t - T0);
  assert.deepEqual(steps.map((s) => whoWords(s.who)), ["Ada, an agent working for Stage", "Babbage, an agent working for Stage", "Stage's agent", "Kai Moreno"]);
  assert.equal(whoWords({ key: "", name: "Ada", kind: "agent" }), "Ada, an agent");
  assert.notEqual(steps[0].who.key, steps[1].who.key, "two labels on one token are two workers");
});

test("a step held back from this reader is never shown, counted or given room of its own", () => {
  const hidden = [ev("card.add", 0, { withheld: true, text: "something" } as never), ev("agent.say", 5, { withheld: true, text: "a secret" } as never)];
  const { steps, says } = buildSteps(hidden, [T0], (t) => t);
  assert.deepEqual([steps, says], [[], []]);
  assert.deepEqual(buildBeats(hidden, [T0]), buildBeats([], [T0]));
  // nor does a tool call become a caption: only what the document itself shows
  assert.equal(buildSteps([ev("agent.tool", 0), ev("agent.run", 0)], [T0], (t) => t).steps.length, 0);
});

test("a step is shown with the change that holds it, also when a long history was thinned", () => {
  const { steps } = buildSteps([ev("card.add", 0), ev("card.add", 400), ev("card.add", 1000)], [T0, T0 + 1000], (t) => t - T0);
  assert.deepEqual(steps.map((s) => [s.k, s.p]), [[1, 0], [2, 1000], [2, 1000]]);
});

// ---------- the camera ----------

const view = { w: 1800, h: 900 };
const rects: Record<string, Rect> = { s1: { x: 0, y: 0, w: 1400, h: 800 }, s2: { x: 1500, y: 0, w: 1400, h: 800 }, s3: { x: 9000, y: 5000, w: 1400, h: 800 }, big: { x: 0, y: 9000, w: 6000, h: 4000 } };
const whole = { x: 0, y: 0, w: 12_000, h: 13_000 };
const step = (p: number, sectionId: string, who = "Ada", more: Partial<BuildStep> = {}): BuildStep => ({ id: `s${++n}`, k: 1, p, kind: "card.add", who: { key: who, name: who, kind: "agent" }, section: sectionId, text: "added a table", ...more });
const plan = (steps: BuildStep[], length = 180_000, cards: Record<string, Rect> = {}) => planShots(steps, { sectionRect: (id) => rects[id] ?? null, cardRect: (id) => cards[id] ?? null, whole, view, length });

test("the camera opens and ends on the whole grid, and is there before the work it is for", () => {
  const steps = [step(2400, "s1"), step(60_000, "s3")];
  const shots = plan(steps);
  assert.deepEqual(shots.map((s) => s.sections), [[], ["s1"], ["s3"], []]);
  assert.deepEqual([shots[0].rect, shots.at(-1)!.rect], [whole, whole]);
  assert.ok(shots[1].p > steps[0].p, "the first change is seen on the whole grid, before the camera leaves it");
  assert.ok(shots[2].p < 60_000);
  assert.deepEqual(plan([]).length, 1);
});

test("it holds each frame long enough to read, however the work jumps about", () => {
  const steps = Array.from({ length: 300 }, (_, i) => step(2400 + i * 550, ["s1", "s3", "big"][i % 3], `w${i % 3}`));
  const shots = plan(steps);
  const from = (s: { rect: Rect }) => ({ x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2, w: Math.max(s.rect.w, s.rect.h * 2, view.w / 1.1) });
  for (let i = 1; i < shots.length - 2; i++) {
    const still = shots[i + 1].p - shots[i].p - cameraPath(from(shots[i - 1]), from(shots[i])).ms;
    assert.ok(still >= SHOT_HOLD * 0.9, `shot ${i} stood still ${still} ms`);
  }
  for (const s of steps.slice(0, -1)) assert.ok(shotAt(shots, s.p).rect.w > 0);
});

test("a build of the size it is for: six at once, five columns of seven, 900 steps", () => {
  // 1920 px columns, 1080 px rows; each agent works down its own column, the sixth goes round
  const at = (c: number, r: number) => `c${c}r${r}`;
  const rect = (id: string) => ({ x: Number(id[1]) * 1960, y: Number(id[3]) * 1120, w: 1920, h: 1080 });
  const events: TimelineEvent[] = [];
  for (let i = 0; i < 900; i++) {
    const who = i % 6;
    const s = who < 5 ? at(who, Math.floor((i / 900) * 7)) : at(i % 5, Math.floor((i / 900) * 7));
    const actor = { kind: "agent", id: `crew:${who}`, name: "Stage's agent", for: "Stage" } as TimelineEvent["actor"];
    const data = { as: `Agent ${who}`, claimed: true, card: "note" };
    events.push(ev("card.add", i * 6000 + (who === 0 ? 0 : who * 300), { section: s, actor, data, object: `o${i}` }));
    if (i % 5 === 0) events.push(ev("agent.say", i * 6000 + 2000, { section: s, actor, data, text: "A made-up line about why this card is here, long enough to read." }));
  }
  const updates = events.filter((e) => e.kind === "card.add").map((e) => e.at);
  for (const minutes of [1, 3, 5]) {
    const pace = buildPace(buildBeats(events, updates), { length: minutes * MIN });
    const { steps, says } = buildSteps(events, updates, pace.playAt);
    const shots = planShots(steps, { sectionRect: rect, cardRect: () => null, whole: { x: 0, y: 0, w: 9800, h: 7840 }, view: { w: 1864, h: 880 }, length: pace.length });
    assert.ok(shots.at(-1)!.p <= pace.length - 2_500 && shots.at(-1)!.p >= steps.at(-1)!.p, "the whole grid is back before the end, after the last change");
    const looked = new Set(shots.flatMap((s) => s.sections));
    assert.ok(shots.length - 2 <= (minutes * 60) / 4, `${shots.length} shots in ${minutes} min`);
    if (minutes === 5) assert.ok(looked.size >= 28, `${looked.size} of 35 sections were looked at`);
    const captions = buildCaptions(steps, shots);
    assert.equal(captions.reduce((n, c) => n + c.n, 0) > 0, true);
    const lines = planSays(says, captions, shots);
    assert.ok(lines.length >= 8 * minutes, `${lines.length} lines in ${minutes} min`);
    lines.forEach((l, i) => assert.ok(l.until - l.p >= 3_000 && (!i || l.p >= lines[i - 1].until), "each has the strip to itself, long enough to read"));
  }
});
test("work beside work shares a frame while it can be read; else the busiest has it and the rest are named", () => {
  const both = plan([step(2400, "s1", "Ada"), step(2600, "s2", "Bab")])[1];
  assert.deepEqual([...both.sections].sort(), ["s1", "s2"]);
  assert.ok(Math.min(view.w / both.rect.w, view.h / both.rect.h) >= LEGIBLE);
  const steps = [step(2400, "s1", "Ada"), step(2500, "s3", "Bab"), step(2600, "s3", "Bab")];
  const shots = plan(steps);
  assert.deepEqual(shots[1].sections, ["s3"]);
  const working = workingAt(steps, [], [], 3000);
  assert.deepEqual(working.filter((w) => !shots[1].sections.includes(w.section!)).map((w) => `${w.who.name} · ${w.section}`), ["Ada · s1"]);
});

test("a section that draws its cards small is not shared with another, and is come nearer to", () => {
  const steps = [step(2400, "s1", "Ada"), step(2600, "s2", "Bab")];
  const shots = planShots(steps, { sectionRect: (id) => rects[id], cardRect: () => null, fit: () => 0.6, whole, view, length: 60_000 });
  assert.deepEqual(shots[1].sections, ["s1"]);
  assert.ok(shots[1].cap > 1.2);
});

test("a section too large to read whole is framed on the cards being made, inside it", () => {
  const [, shot] = plan([step(2400, "big", "Ada", { object: "c1" })], 180_000, { c1: { x: 5000, y: 12_000, w: 400, h: 300 } });
  assert.ok(view.w / shot.rect.w >= LEGIBLE);
  assert.ok(shot.rect.x + shot.rect.w <= 6000 && shot.rect.y + shot.rect.h <= 13_000);
  assert.ok(shot.rect.x <= 5000 && shot.rect.x + shot.rect.w >= 5400);
});

test("a move starts and ends still and never streams past faster than an eye follows", () => {
  for (const [a, b] of [[{ x: 0, y: 0, w: 2000 }, { x: 9000, y: 5000, w: 1800 }], [{ x: 0, y: 0, w: 12_000 }, { x: 700, y: 400, w: 1500 }], [{ x: 0, y: 0, w: 2000 }, { x: 120, y: 0, w: 2000 }]]) {
    const path = cameraPath(a, b);
    assert.deepEqual([path.at(0), path.at(1)], [a, b]);
    const dt = 1000 / 60;
    let was = a;
    for (let t = dt; t <= path.ms; t += dt) {
      const v = path.at(t / path.ms);
      const speed = (Math.hypot(v.x - was.x, v.y - was.y) / Math.min(v.w, was.w)) / (dt / 1000);
      assert.ok(speed < CAMERA_SPEED * 2.2, `${speed} screens a second`);
      assert.ok(Math.abs(Math.log(v.w / was.w)) / (dt / 1000) < CAMERA_SPEED * 2.2);
      was = v;
    }
    near(path.at(0.999).x, b.x, Math.max(2, Math.abs(b.x - a.x) * 0.001));
  }
  assert.equal(cameraPath({ x: 1, y: 1, w: 5 }, { x: 1, y: 1, w: 5 }).ms, 0);
});

// ---------- the words ----------

test("each line stays up long enough to read, and says the several things one worker did", () => {
  const steps = Array.from({ length: 40 }, (_, i) => step(2400 + i * 300, "s1", "Ada", { card: "table", name: `T${i}`, text: `added a table “T${i}”` }));
  const captions = buildCaptions(steps, plan(steps));
  for (let i = 1; i < captions.length; i++) assert.ok(captions[i].p - captions[i - 1].p >= CAPTION_HOLD);
  assert.equal(captions.reduce((a, c) => a + c.n, 0), 40);
  assert.match(captions[0].what, /^added \d+ tables, the last “T\d+”$/);
  assert.equal(captionAt(captions, 0), null);
  assert.equal(captionAt(captions, 1e9), captions.at(-1));
  assert.equal(wordsFor([steps[0]]), "added a table “T0”");
  assert.equal(wordsFor([steps[0], step(0, "s1", "Ada", { kind: "wire.add" }), step(0, "s1", "Ada", { kind: "wire.add" })]), "added a table and drew 2 wires, the last “T0”");
});

test("with several at work the line is the one in the frame", () => {
  const steps = [step(2400, "s3", "Ada"), step(2450, "s1", "Bab"), step(2500, "s3", "Ada")];
  assert.equal(buildCaptions(steps, plan(steps))[0].who.name, "Ada");
});

test("what an agent said is under the line while it is recent, the caption's own worker first", () => {
  const say = (d: number, as: string, text: string) => ev("agent.say", d, { text, data: { as, claimed: true } });
  const e = [say(0, "Ada", "Prices first, then the total."), say(6000, "Ada", "I am checking the units."), say(6000, "Bab", "This one is mine.")];
  const { says } = buildSteps(e, [T0], (t) => t - T0);
  const caption = { p: 0, who: says[0].who, what: "", section: null, n: 1 };
  const lines = planSays(says, [caption], [{ p: 0, rect: whole, sections: [], cap: 1 }]);
  assert.deepEqual(lines.map((l) => l.text), ["Prices first, then the total.", "I am checking the units."]);
  assert.equal(sayAt(lines, 200)?.text, "Prices first, then the total.");
  assert.equal(sayAt(lines, 60_000), null);
  assert.equal(sayAt(planSays([], [], []), 0), null);
});

test("an agent's own pointer moves its mark on, a person's never shows, and both lapse", () => {
  const steps = [step(1000, "s1", "Ada", { object: "a" })];
  const cursors = [{ at: 0, who: [{ n: "Ada", a: true, t: "a" }, { n: "Kai", x: 1, y: 1 }] }, { at: 1500, who: [{ n: "Ada (Stage's agent)", a: true, t: "b" }] }, { at: 2500, who: [{ n: "Ada", a: true, t: "b" }] }] as unknown as CursorSample[];
  const stands = standsOf(cursors, (t) => t);
  assert.deepEqual(stands.map((s) => [s.p, s.name, s.card]), [[0, "Ada", "a"], [1500, "Ada (Stage's agent)", "b"], [2500, "Ada", "b"]]);
  assert.equal(workingAt(steps, [], stands, 1200)[0].object, "a");
  assert.equal(workingAt(steps, [], stands, 1600)[0].object, "b");
  assert.deepEqual(workingAt(steps, [], stands, 60_000), []);
});

test("an agent that comes back under its own label is one worker, whichever seat it takes; another's agent isn't", () => {
  const as = (id: string, whose: string) => ({ actor: { kind: "agent" as const, name: `${whose}'s agent`, id, for: whose }, data: { as: "Ada", claimed: true } });
  const { steps } = buildSteps([ev("card.add", 1, as("seat-1", "Stage")), ev("card.add", 2, as("seat-2", "Stage")), ev("card.add", 3, as("seat-3", "Mo"))], [T0 + 1, T0 + 2, T0 + 3], (t) => t);
  assert.equal(steps[0].who.key, steps[1].who.key);
  assert.notEqual(steps[0].who.key, steps[2].who.key);
});

test("a line says the two things that say most, not everything done", () => {
  const { steps } = buildSteps(["card.add", "card.edit", "card.move", "card.remove"].map((k, i) => ev(k, i + 1, { object: `o${i}`, text: k, data: { name: "Beds" } })), [T0 + 1, T0 + 2, T0 + 3, T0 + 4], (t) => t);
  assert.equal(wordsFor(steps), "added a card and edited a card, the last “Beds”");
});

test("a watched build keeps to the clock: a slow frame shows more, and takes no longer", () => {
  const pace = buildPace(longBuild(300), { length: MIN });
  let p = 0;
  for (let t = 0, i = 0; t < 30_000; i++) {
    const dt = i % 2 ? 900 : 16;
    t += dt;
    p = playOn(pace, p, dt);
    near(p, t);
  }
  assert.equal(playOn(pace, p, 3_600_000) - p, 2_000, "a window put away for an hour comes back to where it was");
  assert.equal(playOn(pace, pace.length - 5, 900), pace.length);
});

test("a table in the past shows what its formulas came to then, on the live table's tracks, every row there is room for", () => {
  const doc = new Y.Doc();
  const table = { id: "t", kind: "table", name: "Trays", sectionId: "s", cols: 3, rows: 25, x: 0, y: 0, colWidths: [200, null, null] } as unknown as TableDoc;
  boardMaps(doc).objects.set("t", table);
  boardMaps(doc).cells.set("t", { "0,0": "Year", "1,0": "Trays", "0,1": "2027", "1,1": "1200", "1,2": "300", "1,24": "=SUM(B2:B3)", "2,24": "=B25/0" } as never);
  const t = pastTable(doc, table, { w: 10_000, h: 10_000 });
  assert.deepEqual([t.cols, t.rows.length], [[200, 148, 148], 25]);
  assert.equal(t.cells[24][1]?.text, "1,500");
  assert.match(t.cells[24][2]!.text, /^#/, "an error reads as one");
  assert.equal(t.cells[1][0]?.text, "2027", "a year is not an amount");
  assert.equal(t.cells[5][0], null);
  // only what the card has room for: its bar, its letters and three rows
  assert.equal(pastTable(doc, table, { w: 10_000, h: 52 + 32 + 120 }).rows.length, 3);
  assert.equal(pastTable(doc, { ...table, rows: Infinity, cols: "x" } as never, { w: 500, h: 500 }).rows.length, 0, "a malformed size costs the table only");
});

test("a build is as long as it was worked on: a change the next day does not stretch it", () => {
  const night = [0, 3 * MIN, 5 * MIN, 14 * MIN].map((d) => T0 + d);
  assert.equal(workedFor(night), 14 * MIN);
  assert.equal(workedFor([...night, T0 + 18 * 60 * MIN]), 14 * MIN);
  assert.equal(workedFor([...night, T0 + 18 * 60 * MIN, T0 + 18 * 60 * MIN + 2 * MIN]), 16 * MIN, "a second sitting is added");
  assert.equal(workedFor([T0]), 0);
  assert.equal(workedFor([]), 0);
});
