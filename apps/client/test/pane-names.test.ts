/** The side menu's names, folded to the room there is (lib/paneNames.ts, 2026-12-27) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { namedViews } from "../src/lib/paneNames.ts";

const ids = ["all", "recent", "notes", "tables", "sessions", "chats"];
const names = { all: 54, recent: 46, notes: 40, tables: 44, sessions: 56, chats: 42 };
const at = (room: number, now = "all") => ids.filter((id) => namedViews(ids, now, { room, mark: 26, names }).has(id));

test("the list that shows is named first, then the rest from the left while they fit", () => {
  assert.deepEqual(at(156), [], "marks alone when there is room for nothing else");
  assert.deepEqual(at(210), ["all"]);
  assert.deepEqual(at(256), ["all", "recent"]);
  assert.deepEqual(at(340), ["all", "recent", "notes", "tables"]);
  assert.deepEqual(at(438), ids);
  assert.deepEqual(at(212, "sessions"), ["sessions"]);
  assert.deepEqual(at(268, "sessions"), ["all", "sessions"]);
});

test("wider only ever adds names, and what is drawn always fits", () => {
  for (const now of ids) {
    let before = new Set<string>();
    for (let room = 150; room <= 480; room++) {
      const named = namedViews(ids, now, { room, mark: 26, names });
      for (const id of before) assert.ok(named.has(id), `${id} stays at ${room} with ${now} showing`);
      if (named.size) assert.ok(ids.length * 26 + [...named].reduce((n, id) => n + names[id as keyof typeof names], 0) <= room);
      before = named;
    }
  }
});

test("a list that isn't one of them names nothing", () => {
  assert.equal(namedViews(ids, "gone", { room: 900, mark: 26, names }).size, 0);
});
