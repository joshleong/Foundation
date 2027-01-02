/**
 * The side menu's signs on a grid (gridsigns.ts, 2026-12-27, Josh: "who was in there recently who owns it").
 * - A grid is its maker's when a person's own session made it, and nobody's when an agent's bearer did.
 * - A grid with no owner on record can be said to be yours once; one that is somebody's cannot be taken.
 * - Who was on a grid is read from its presence, by the account their socket signed in as, and is said only to people
 *   who can see that grid. An agent or a room screen is not someone who was there.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";

const { run } = await import("../src/db.ts");
const { upsertUser, createSession } = await import("../src/auth.ts");
const { attachConnection, closeBoards, createBoardRow, editBoard, ensureBoardRow } = await import("../src/boards.ts");
const { setMember } = await import("../src/members.ts");
const { joinCrew, leaveCrew, _resetCrew } = await import("../src/crew.ts");
const { WHERE_SETTLE_MS } = await import("../src/whereabouts.ts");
const { claimGrid, gridOwners, gridVisits, recordVisits, RECENT_MS } = await import("../src/gridsigns.ts");
const { extractSection } = await import("../src/subgrids.ts");
const { appendSection } = await import("@foundation/protocol");
const Y = await import("yjs");
const awarenessProtocol = await import("y-protocols/awareness");
const encoding = await import("lib0/encoding");
type Req = import("../src/http.ts").Req;

after(() => {
  _resetCrew();
  closeBoards();
});

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = upsertUser("kai@formindustries.com", "Kai");
const vic = upsertUser("vic@formindustries.com", "Vic");
run("update users set role = 'viewer' where id = ?", vic.id);

const req = (headers: Record<string, string>): Req => {
  const r = Readable.from([Buffer.alloc(0)]) as unknown as Req;
  Object.assign(r, { headers, params: {}, query: new URLSearchParams(), url: "/", method: "POST" });
  return r;
};
const as = (id: string) => req({ cookie: `foundation_session=${createSession(id)}` });
const agentOf = (id: string) => req({ authorization: `Bearer ${createSession(id, 864e5, "agent")}` });

class FakeSocket extends EventEmitter {
  readyState = 1;
  OPEN = 1;
  binaryType = "arraybuffer";
  send() {}
  close() {
    this.readyState = 3;
    this.emit("close");
  }
}
/** a window on a grid, signed in as `userId`, claiming `name` */
function openWindow(boardId: string, userId: string, name: string) {
  const ws = new FakeSocket();
  attachConnection(boardId, ws as never, false, userId);
  const doc = new Y.Doc();
  const aw = new awarenessProtocol.Awareness(doc);
  aw.setLocalState({ user: { name, color: "#e0564f" }, cursor: null, focus: null });
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, 1);
  encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(aw, [doc.clientID]));
  ws.emit("message", encoding.toUint8Array(enc));
  return { close: () => (ws.close(), aw.destroy()) };
}
const settled = () => new Promise((r) => setTimeout(r, WHERE_SETTLE_MS + 80));

test("a grid is whose own session made it; an agent's making leaves it nobody's", () => {
  const mine = createBoardRow("Rig", { owner: ada.id });
  const agents = createBoardRow("Made by an agent");
  assert.deepEqual(gridOwners().get(mine), { id: ada.id, name: "Ada Lovelace" });
  assert.equal(gridOwners().has(agents), false);

  editBoard(mine, "system", (doc) => appendSection(doc, "Bench"));
  const byPerson = extractSection(mine, "Bench", { userId: kai.id, name: "Kai", role: "human", person: true });
  assert.equal(gridOwners().get(byPerson.board)?.id, kai.id, "a section made a grid is theirs who did it");
  editBoard(mine, "system", (doc) => appendSection(doc, "Annex"));
  const byAgent = extractSection(mine, "Annex", { userId: kai.id, name: "Lark", role: "agent" });
  assert.equal(gridOwners().has(byAgent.board), false, "and nobody's when their agent did");
});

test("a grid kept to some people names its owner", () => {
  const id = createBoardRow("Quiet", { owner: ada.id });
  setMember(id, kai.id, "owner");
  assert.equal(gridOwners().get(id)?.id, kai.id);
});

test("one with no owner is said to be yours once, by a person who can write it", () => {
  const id = createBoardRow("From before");
  assert.throws(() => claimGrid(agentOf(kai.id), id), /needs a person/);
  assert.throws(() => claimGrid(as(vic.id), id), /view|write|read-only|403/i);
  assert.deepEqual(claimGrid(as(kai.id), id), { owner: { id: kai.id, name: "Kai" } });
  assert.deepEqual(claimGrid(as(kai.id), id), { owner: { id: kai.id, name: "Kai" } }, "again is no change");
  assert.throws(() => claimGrid(as(ada.id), id), /Kai's/);
  ensureBoardRow("company", "Form Industries");
  assert.throws(() => claimGrid(as(ada.id), "company"), /company's own/);
  const hers = createBoardRow("Restricted");
  setMember(hers, ada.id, "editor");
  assert.throws(() => claimGrid(as(kai.id), hers), /no such board/i, "one they can't see isn't there");
});

test("who was on a grid: by account, as they come and as they go, never an agent", async () => {
  const id = createBoardRow("Shop floor");
  const t0 = Date.now();
  const w = openWindow(id, kai.id, "Somebody else");
  const lark = joinCrew({ boardId: id, userId: ada.id, userName: ada.name, runId: "run_v1", task: "tidy the floor" });
  await settled();
  const here = gridVisits(as(ada.id)).visits[id];
  assert.deepEqual(here.map((v) => [v.id, v.name]), [[kai.id, "Kai"]], "the account's name, not the one the window claims");
  const came = here[0].at;
  assert.ok(came >= t0);
  await new Promise((r) => setTimeout(r, 20));
  w.close();
  leaveCrew(lark, "done", 0);
  await settled();
  const gone = gridVisits(as(ada.id)).visits[id];
  assert.equal(gone.length, 1);
  assert.ok(gone[0].at > came, "stamped again as they leave");
});

test("only for the grids a person can see, the last fortnight's, the last there first", () => {
  const open = createBoardRow("Open one");
  const shut = createBoardRow("Kept one");
  setMember(shut, ada.id, "owner");
  const on = (...ids: string[]) => ({ people: ids.map((id) => ({ id, name: "", color: "" })), agents: [] });
  const now = Date.now();
  recordVisits({}, { [open]: on(ada.id), [shut]: on(ada.id) }, now - 5000);
  recordVisits({ [open]: on(ada.id) }, { [open]: on(ada.id, kai.id, "screen:wall", "nobody") }, now - 1000);
  assert.deepEqual(gridVisits(as(kai.id)).visits[open].map((v) => v.id), [kai.id, ada.id]);
  assert.equal(gridVisits(as(kai.id)).visits[shut], undefined, "a grid kept from them isn't named");
  assert.equal(gridVisits(as(ada.id)).visits[shut].length, 1);
  assert.throws(() => gridVisits(agentOf(ada.id)), /needs a person/);
  assert.equal(gridVisits(as(kai.id), now + RECENT_MS).visits[open], undefined, "older than a fortnight is not recent");
});
