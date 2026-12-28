/** Where an agent's light goes, how long a look lasts, and one cursor for a huddle seat and the run it starts. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cursorAgents, heldLook, LOOK_HOLD_MS, lookPath } from "../src/lib/agentLook";
import type { PeerState } from "../src/sync/board";

const box = (x: number) => ({ x, y: 50, w: 400, h: 300 });

test("every stop of a look is inside what it looks at, and a big grid is looked over in a few", () => {
  for (const look of ["reading", "scanning"] as const) {
    const path = lookPath(look, [box(10)]);
    assert.ok(path.length > 2);
    for (const p of path) assert.ok(p.x > 10 && p.x < 410 && p.y > 50 && p.y < 350);
  }
  const many = Array.from({ length: 40 }, (_, i) => box(i * 500));
  const stops = lookPath("surveying", many);
  assert.equal(stops.length, 8);
  assert.ok(stops[0].x < 400 && stops.at(-1)!.x > 39 * 500, "from the first section to the last");
  assert.deepEqual(lookPath("surveying", [box(10)]), lookPath("scanning", [box(10)]));
  for (const still of ["thinking", "writing", "listening", null] as const) assert.deepEqual(lookPath(still, [box(10)]), []);
  assert.deepEqual(lookPath("scanning", []), []);
});

test("a look lasts long enough to be seen, and never holds back a write", () => {
  const shown = { look: "scanning" as const, since: 1000 };
  assert.equal(heldLook(shown, "thinking", 1100), "scanning");
  assert.equal(heldLook(shown, "thinking", 1000 + LOOK_HOLD_MS), "thinking");
  assert.equal(heldLook(shown, "writing", 1001), "writing");
  assert.equal(heldLook(shown, "reading", 1001), "reading");
  assert.equal(heldLook({ look: "thinking", since: 1000 }, null, 1001), null);
});

test("a seat's run takes over its cursor and gives it back", () => {
  const seat = { clientId: 1, user: { name: "Wren", color: "", agent: true }, seat: { id: "h/Wren", hue: 2, huddle: "h", look: "thinking", by: "Ada" } } as PeerState;
  const run = (id: string) => ({ clientId: 2, user: { name: "Wren", color: "", agent: true }, crew: { id, huddleSeat: "h/Wren", hue: 2, asker: "u", askerName: "Ada", task: "", doing: "writing", look: "writing", target: { id: "n1", kind: "object" }, guide: null, status: "working", at: 0 } }) as PeerState;
  assert.deepEqual(cursorAgents([seat]).map((a) => [a.key, a.look, a.target?.id]), [["h/Wren", "thinking", "h"]]);
  assert.deepEqual(cursorAgents([seat, run("c1")]).map((a) => [a.key, a.look, a.target?.id]), [["h/Wren", "writing", "n1"]]);
  assert.deepEqual(cursorAgents([seat, run("c1"), run("c2")]).map((a) => a.key), ["h/Wren", "c2"], "never two on one key");
});
