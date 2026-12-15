/**
 * A grid archived and restored (gridarchive.ts, 2026-12-13): never deleted. Its row, board and cards stay; it leaves
 * the lists; the grids inside it go up; only a person who can write it, with confirm; never Foundation's own grids;
 * someone who can't see it gets 404. Restored, it goes back inside its grid if that is still here.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));

const { upsertUser, createSession } = await import("../src/auth.ts");
const { archiveGrid, restoreGrid, archivedGrids } = await import("../src/gridarchive.ts");
const { listBoards, ensureBoardRow } = await import("../src/boards.ts");
const { run, one } = await import("../src/db.ts");
type Req = import("../src/http.ts").Req;

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const vic = upsertUser("vic@formindustries.com", "Vic");
run("update users set role = 'viewer' where id = ?", vic.id);
const req = (headers: Record<string, string>): Req => {
  const r = Readable.from([Buffer.alloc(0)]) as unknown as Req;
  Object.assign(r, { headers, params: {}, query: new URLSearchParams(), url: "/", method: "POST" });
  return r;
};
const as = (id: string) => req({ cookie: `foundation_session=${createSession(id)}` });

ensureBoardRow("g_rig", "Rig");
ensureBoardRow("g_inside", "Inside");
run("update boards set parent = 'g_rig' where id = 'g_inside'");
ensureBoardRow("company", "Form Industries");

test("archiving asks for confirm, keeps the row, leaves the lists, and lifts the grids inside it", () => {
  assert.throws(() => archiveGrid(as(ada.id), "g_rig", {}), /confirm/);
  assert.deepEqual(archiveGrid(as(ada.id), "g_rig", { confirm: true }), { archived: true });
  assert.ok(!listBoards().some((b) => b.id === "g_rig"), "out of the lists");
  assert.ok(one("select 1 from boards where id = 'g_rig'"), "its row is kept");
  assert.equal(one<{ parent: string | null }>("select parent from boards where id = 'g_inside'")?.parent, null, "the grid inside went up");
  assert.deepEqual(archivedGrids(as(ada.id)).grids.map((g) => g.id), ["g_rig"]);
  assert.throws(() => archiveGrid(as(ada.id), "g_rig", { confirm: true }), /No such grid/, "not twice");
});

test("restoring brings it back; a viewer, an agent's bearer and Foundation's own grid are refused", () => {
  assert.throws(() => restoreGrid(as(vic.id), "g_rig"), /view|write|read-only|403/i);
  assert.deepEqual(restoreGrid(as(ada.id), "g_rig"), { restored: true });
  assert.ok(listBoards().some((b) => b.id === "g_rig"));
  assert.throws(() => archiveGrid(as(ada.id), "company", { confirm: true }), /Foundation's own/);
  assert.throws(() => archiveGrid(req({ authorization: "Bearer not-a-person" }), "g_rig", { confirm: true }));
  assert.throws(() => archiveGrid(as(vic.id), "g_rig", { confirm: true }), /view|write|read-only|403/i);
});
