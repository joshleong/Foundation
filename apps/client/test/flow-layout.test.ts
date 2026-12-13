import { test } from "node:test";
import assert from "node:assert/strict";
import { sameLayout, sectionLayoutFrom } from "@foundation/protocol";
import { flowIndexAtPoint, flowSlots, packFlow, tracksOf, type Box, type Room } from "../src/lib/flowLayout.ts";

const NOTE: Box = { w: 220, h: 160 };
const TABLE: Box = { w: 600, h: 300 };
const ROOM: Room = { x0: 0, limit: 1000, height: Infinity };

test("unset, the flow is the one sections always had: left to right, 26 apart, wrapping at the room's edge", () => {
  const p = packFlow([NOTE, NOTE, NOTE, NOTE, NOTE], ROOM);
  assert.deepEqual(p.pos, [
    { x: 0, y: 0 },
    { x: 246, y: 0 },
    { x: 492, y: 0 },
    { x: 738, y: 0 },
    { x: 0, y: 186 },
  ]);
  assert.deepEqual(p.lines, [
    { x: 0, y: 0, w: 1000, h: 160 },
    { x: 0, y: 186, w: 1000, h: 160 },
  ]);
  assert.deepEqual(p.tracks, []);
  assert.deepEqual(p.extent, { w: 958, h: 346 });
});

test("a card of every size keeps its size: a table and a note share a shelf, a second table wraps", () => {
  const p = packFlow([TABLE, NOTE, TABLE], ROOM);
  assert.deepEqual(p.pos, [
    { x: 0, y: 0 },
    { x: 626, y: 0 },
    { x: 0, y: 326 },
  ]);
});

test("the gap is the layout's", () => {
  const p = packFlow([NOTE, NOTE], ROOM, { gap: 12 });
  assert.equal(p.pos[1].x, 232);
});

test("justify spreads each shelf: centred, to its end, or with the space between", () => {
  const two = [NOTE, NOTE];
  assert.equal(packFlow(two, ROOM, { justify: "center" }).pos[0].x, (1000 - 466) / 2);
  assert.equal(packFlow(two, ROOM, { justify: "end" }).pos[1].x, 1000 - 220);
  const between = packFlow([NOTE, NOTE, NOTE], ROOM, { justify: "between" }).pos;
  assert.equal(between[0].x, 0);
  assert.equal(between[2].x, 780);
  assert.equal(between[1].x, 390);
});

test("align sets each card across its shelf", () => {
  const tall: Box = { w: 220, h: 300 };
  assert.equal(packFlow([tall, NOTE], ROOM, { align: "center" }).pos[1].y, 70);
  assert.equal(packFlow([tall, NOTE], ROOM, { align: "end" }).pos[1].y, 140);
});

test("columns cut the room into equal tracks: every card starts on one and spans what its width needs", () => {
  const room: Room = { x0: 0, limit: 974, height: Infinity }; // 4 tracks of 224, 26 apart
  const t = tracksOf(room, { columns: 4 });
  assert.deepEqual(
    t.map((x) => x.x),
    [0, 250, 500, 750],
  );
  const p = packFlow([NOTE, TABLE, NOTE], room, { columns: 4 });
  // the note takes one track, the table three (600 > 2 tracks of 474), the last note wraps to the first track
  assert.deepEqual(p.pos, [
    { x: 0, y: 0 },
    { x: 250, y: 0 },
    { x: 0, y: 326 },
  ]);
  for (const q of p.pos) assert.ok(t.some((x) => x.x === q.x), "every card is on a track");
});

test("columns and justify move a shelf by whole tracks, so cards stay on the lattice", () => {
  const room: Room = { x0: 0, limit: 974, height: Infinity };
  const p = packFlow([NOTE], room, { columns: 4, justify: "end" });
  assert.equal(p.pos[0].x, 750);
  assert.equal(packFlow([NOTE], room, { columns: 4, justify: "center" }).pos[0].x, 250);
});

test("down: cards stack in a column and wrap right at the room's foot", () => {
  const p = packFlow([NOTE, NOTE, NOTE], { x0: 0, limit: 1000, height: 400 }, { dir: "column" });
  assert.deepEqual(p.pos, [
    { x: 0, y: 0 },
    { x: 0, y: 186 },
    { x: 246, y: 0 },
  ]);
  assert.equal(p.lines.length, 2);
  assert.deepEqual(p.lines[0], { x: 0, y: 0, w: 220, h: 400 });
});

test("down with columns: each card takes the shortest track (masonry)", () => {
  const room: Room = { x0: 0, limit: 724, height: Infinity }; // 3 tracks of 224
  const tall: Box = { w: 220, h: 400 };
  const p = packFlow([tall, NOTE, NOTE, NOTE], room, { dir: "column", columns: 3 });
  assert.deepEqual(p.pos, [
    { x: 0, y: 0 },
    { x: 250, y: 0 },
    { x: 500, y: 0 },
    { x: 250, y: 186 },
  ]);
});

test("the flow keeps clear of a card floating locked on the section, as it always did", () => {
  const p = packFlow([NOTE, NOTE], ROOM, undefined, [{ x: 250, y: 0, w: 200, h: 100 }]);
  assert.deepEqual(p.pos[1], { x: 476, y: 0 });
  // spreading a shelf that would cover it leaves the shelf at its start
  const c = packFlow([NOTE], { x0: 0, limit: 1000, height: Infinity }, { justify: "end" }, [{ x: 700, y: 0, w: 100, h: 100 }]);
  assert.equal(c.pos[0].x, 0);
});

test("slots: the next card's place first, then the rest of the row and the rows below, in the order they fill", () => {
  const s = flowSlots([NOTE, NOTE], ROOM, undefined, [], NOTE, 400);
  assert.deepEqual(s.next, { x: 492, y: 0, w: 220, h: 160 });
  assert.deepEqual(s.slots[0], { x: 738, y: 0, w: 220, h: 160, n: 2 });
  assert.deepEqual(s.slots[1], { x: 0, y: 186, w: 220, h: 160, n: 3 });
  assert.ok(s.slots.every((p) => p.y <= 400));
  // on tracks, every slot is a track's cell
  const room: Room = { x0: 0, limit: 974, height: Infinity };
  const t = tracksOf(room, { columns: 4 }).map((x) => x.x);
  const on = flowSlots([NOTE], room, { columns: 4 }, [], NOTE, 600);
  for (const p of [on.next!, ...on.slots]) assert.ok(t.includes(p.x));
});

test("slots on a spread line never lie over a card as it stands, and the next card's place is given only where it is drawn", () => {
  const two = [NOTE, NOTE];
  const c = flowSlots(two, ROOM, { justify: "center" }, [], NOTE, 600);
  const now = packFlow(two, ROOM, { justify: "center" }).pos.map((p) => ({ ...p, ...NOTE }));
  const over = (p: { x: number; y: number }) => now.some((r) => p.x < r.x + r.w && p.x + NOTE.w > r.x && p.y < r.y + r.h && p.y + NOTE.h > r.y);
  assert.equal(c.next, null, "a third card re-centres the row: its place isn't where it would be drawn");
  assert.ok(c.slots.length > 0);
  assert.ok(c.slots.every((p) => !over(p)));
  // numbered in the order they fill, gaps where a place is left out
  assert.ok(c.slots.every((p, i) => i === 0 || p.n > c.slots[i - 1].n));
});

test("where a carried card lands follows the flow's reading order", () => {
  const rects = packFlow([NOTE, NOTE, NOTE], ROOM).pos.map((p) => ({ ...p, ...NOTE }));
  assert.equal(flowIndexAtPoint(rects, 10, 50), 0);
  assert.equal(flowIndexAtPoint(rects, 300, 50), 1);
  assert.equal(flowIndexAtPoint(rects, 900, 50), 3);
  assert.equal(flowIndexAtPoint(rects, 10, 900), 3);
  const down = packFlow([NOTE, NOTE, NOTE], { x0: 0, limit: 1000, height: 400 }, { dir: "column" }).pos.map((p) => ({ ...p, ...NOTE }));
  assert.equal(flowIndexAtPoint(down, 100, 200, { dir: "column" }), 1);
  assert.equal(flowIndexAtPoint(down, 300, 10, { dir: "column" }), 2);
});

test("a section's layout is read as untrusted: only valid fields, defaults dropped, empty is none", () => {
  assert.equal(sectionLayoutFrom(undefined), undefined);
  assert.equal(sectionLayoutFrom("row"), undefined);
  assert.equal(sectionLayoutFrom([1]), undefined);
  assert.equal(sectionLayoutFrom({ dir: "row", gap: 26, justify: "start", align: "start" }), undefined);
  assert.deepEqual(sectionLayoutFrom({ dir: "column", gap: 12, justify: "between", align: "end", columns: 3, extra: "x" }), { dir: "column", gap: 12, justify: "between", align: "end", columns: 3 });
  assert.deepEqual(sectionLayoutFrom({ dir: "diagonal", gap: -4, justify: "around", align: 2, columns: 99 }), undefined);
  assert.deepEqual(sectionLayoutFrom({ gap: 1e9, columns: 2.5 }), undefined);
  assert.equal(sectionLayoutFrom({ gap: Number.NaN }), undefined);
  assert.ok(sameLayout(undefined, { gap: 26 }));
  assert.ok(!sameLayout(undefined, { columns: 2 }));
});
