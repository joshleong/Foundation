/**
 * Screens in the room (screens.ts, docs/screens.md). A display pairs only on this network and only
 * by a person typing the code it shows (hashed, single-use, 10 minutes, wrong codes rate-limited). A
 * screen is its own principal: never a person, a viewer of exactly the grid it shows and nothing
 * else, refused everything outside a few reads, its sockets closed when the grid changes. Only a
 * person (never an agent, never a viewer) pairs, shows, stops, renames and forgets, with confirm.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import { Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";
import type { UserInfo } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));

const screens = await import("../src/screens.ts");
const auth = await import("../src/auth.ts");
const { run } = await import("../src/db.ts");
const { ensureBoardRow, attachConnection, closeBoards, getBoard, whoIsOn } = await import("../src/boards.ts");
after(() => closeBoards());
const { canSeeBoard } = await import("../src/members.ts");
const { canWrite } = await import("../src/roles.ts");
import type { Req } from "../src/http.ts";

const josh: UserInfo = { id: "u-josh", email: "josh@formindustries.com", name: "Josh", color: "#000", role: "admin" };
const kai: UserInfo = { id: "u-kai", email: "kai@formindustries.com", name: "Kai", color: "#000", role: "member" };
const vic: UserInfo = { id: "u-vic", email: "vic@formindustries.com", name: "Vic", color: "#000", role: "viewer" };
for (const u of [josh, kai, vic]) run("insert or ignore into users (id, email, name, color, role, created_at) values (?, ?, ?, ?, ?, ?)", u.id, u.email, u.name, u.color, u.role, Date.now());
ensureBoardRow("fan", "Fan programme");
ensureBoardRow("payroll", "Payroll");
// Payroll is members-only, and Kai isn't one
run("insert into board_members (board_id, user_id, role, added_at) values ('payroll', 'u-josh', 'owner', ?)", Date.now());

const session = (u: UserInfo, kind: "browser" | "agent" = "browser") => auth.createSession(u.id, 3600_000, kind);
function req(opts: { cookie?: string; bearer?: string; peer?: string; method?: string; headers?: Record<string, string> } = {}): Req {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  return { headers, method: opts.method ?? "GET", socket: { remoteAddress: opts.peer ?? "192.168.1.40" }, params: {}, query: new URLSearchParams() } as unknown as Req;
}
const person = (u: UserInfo) => req({ cookie: `foundation_session=${session(u)}` });
function fakeRes() {
  const set: Record<string, string> = {};
  return { set, res: { setHeader: (k: string, v: string) => (set[k.toLowerCase()] = v) } as never };
}
/** a display says hello and keeps its cookie, as a browser would */
function display(peer = "192.168.1.40") {
  const { set, res } = fakeRes();
  const said = screens.hello(req({ peer }), res);
  const token = /foundation_screen=([^;]+)/.exec(set["set-cookie"] ?? "")?.[1];
  assert.ok(token, "the display got its cookie");
  assert.match(set["set-cookie"], /HttpOnly/);
  return { said, cookie: `foundation_screen=${token}`, token: token! };
}

test("a display pairs only from this computer or a private network, and never through a proxy", () => {
  for (const peer of ["8.8.8.8", "100.64.0.9"]) assert.throws(() => screens.hello(req({ peer }), fakeRes().res), /own network/);
  assert.throws(() => screens.hello(req({ peer: "192.168.1.4", headers: { "x-forwarded-for": "8.8.8.8" } }), fakeRes().res), /own network/);
  for (const peer of ["127.0.0.1", "::ffff:10.0.0.4", "192.168.1.40"]) assert.equal(screens.hello(req({ peer }), fakeRes().res).state, "pending");
});

test("a pending display is nobody: it shows a code and reads nothing", () => {
  const d = display();
  assert.equal(d.said.state, "pending");
  assert.match(d.said.code!, /^[ACDEFGHJKMNPQRTUVWXY34679]{6}$/);
  assert.equal(auth.userFromRequest(req({ cookie: d.cookie })), null);
  assert.equal(screens.me(req({ cookie: d.cookie })).state, "pending");
  // the code is never told again by `me`, only by a hello from the display itself
  assert.equal(screens.me(req({ cookie: d.cookie })).code, undefined);
});

test("only a person pairs, never an agent or a viewer; whose screen it is comes from the session", () => {
  screens.resetPairLimits();
  const d = display();
  const body = { code: d.said.code, name: "Review wall", kind: "vibe_board" };
  assert.throws(() => screens.pair(req({ bearer: session(kai, "agent") }), body), /needs a person/);
  assert.throws(() => screens.pair(person(vic), body), /viewers/);
  const s = screens.pair(person(kai), { ...body, code: d.said.code!.toLowerCase().replace(/(...)/, "$1 ") });
  assert.equal(s.name, "Review wall");
  assert.equal(s.kind, "vibe_board");
  assert.equal(s.pairedBy, "Kai");
  assert.equal(s.showing, null);
  // the code was single-use
  assert.throws(() => screens.pair(person(josh), body), /No screen is showing that code/);
});

test("a code lasts 10 minutes, and wrong codes are limited", () => {
  screens.resetPairLimits();
  const d = display();
  const now = Date.now();
  screens.screenClock.now = () => now + screens.CODE_MS + 1000;
  try {
    assert.throws(() => screens.pair(person(josh), { code: d.said.code, name: "Late" }), /No screen is showing that code/);
  } finally {
    screens.screenClock.now = () => Date.now();
  }
  screens.resetPairLimits();
  for (let i = 0; i < screens.PAIR_TRIES; i++) assert.throws(() => screens.pair(person(josh), { code: "AAAAAA", name: "x" }), /No screen/);
  const fresh = display();
  assert.throws(() => screens.pair(person(josh), { code: fresh.said.code, name: "x" }), /Too many wrong codes/);
  screens.resetPairLimits();
});

function paired(name = "Review wall") {
  screens.resetPairLimits();
  const d = display();
  const s = screens.pair(person(josh), { code: d.said.code, name, kind: "vibe_board" });
  return { ...d, id: s.id, user: auth.userFromRequest(req({ cookie: d.cookie }))! };
}

test("a paired screen is its own principal: never a person, a viewer, and sees nothing until it is shown a grid", () => {
  const s = paired();
  assert.equal(s.user.id, `screen:${s.id}`);
  assert.equal(s.user.role, "viewer");
  assert.equal(auth.isPerson(req({ cookie: s.cookie })), false);
  assert.throws(() => auth.requirePerson(req({ cookie: s.cookie }), "Starting a machine"), /needs a person/);
  assert.equal(canSeeBoard(s.user, "fan"), false);
  assert.equal(canSeeBoard(s.user, "company"), false);
});

test("showing a grid lets the screen read that grid only, never write it; stopping takes it away", () => {
  const s = paired();
  // a person shows only a grid they can see; agents and viewers show nothing
  assert.throws(() => screens.show(person(kai), s.id, { board: "payroll" }), /no such board/);
  assert.throws(() => screens.show(req({ bearer: session(kai, "agent") }), s.id, { board: "fan" }), /needs a person/);
  assert.throws(() => screens.show(person(vic), s.id, { board: "fan" }), /viewers/);
  assert.throws(() => screens.show(person(kai), s.id, { board: "nope" }), /no such board/);
  // a screen can't show itself anything
  assert.throws(() => screens.show(req({ cookie: s.cookie }), s.id, { board: "fan" }), /needs a person/);
  const shown = screens.show(person(kai), s.id, { board: "fan" });
  assert.deepEqual([shown.showing?.board, shown.showing?.boardName, shown.showing?.by], ["fan", "Fan programme", "Kai"]);
  assert.equal(canSeeBoard(s.user, "fan"), true);
  assert.equal(canSeeBoard(s.user, "payroll"), false);
  assert.equal(canSeeBoard(s.user, "company"), false);
  assert.equal(canWrite(s.user.id, "fan"), false);
  assert.equal(screens.me(req({ cookie: s.cookie })).screen?.showing?.board, "fan");
  screens.stop(person(josh), s.id);
  assert.equal(canSeeBoard(s.user, "fan"), false);
});

test("a screen reads a game's art only while it shows that art book's own grid, and never answers it", () => {
  ensureBoardRow("art-frontier", "Frontier");
  ensureBoardRow("art-wildchild", "Wild Child");
  const s = paired();
  const gate = (path: string, method = "GET") => screens.screenGate(req({ cookie: s.cookie, method }), path);
  const items = (book: string) => [`/api/art/books/${book}/items`, `/api/art/books/${book}/items/01-harbour/file`];
  screens.show(person(josh), s.id, { board: "fan" });
  for (const p of [...items("frontier"), ...items("wildchild")]) assert.match(gate(p) ?? "", /only shows/, p);
  screens.show(person(josh), s.id, { board: "art-frontier" });
  for (const p of items("frontier")) assert.equal(gate(p), null, p);
  for (const p of [...items("wildchild"), ...items("nope"), "/api/art/books", "/api/art/books/frontier", "/api/art/books/frontier/items/a/b/file"]) assert.match(gate(p) ?? "", /only shows/, p);
  for (const p of ["answers", "more", "items"]) assert.match(gate(`/api/art/books/frontier/${p}`, "POST") ?? "", /only shows/, p);
  screens.stop(person(josh), s.id);
  for (const p of items("frontier")) assert.match(gate(p) ?? "", /only shows/, p);
});

test("a screen may ask only for the reads a grid view needs; a person's own session isn't gated", () => {
  const s = paired();
  const gate = (path: string, method = "GET") => screens.screenGate(req({ cookie: s.cookie, method }), path);
  for (const ok of ["/api/me", "/api/boards", "/files/f_123", "/api/faces", "/api/screens/me"]) assert.equal(gate(ok), null, ok);
  // of its grid, what the cards draw; of any other grid, nothing
  screens.show(person(josh), s.id, { board: "fan" });
  for (const ok of ["epoch", "marks", "machines/p1", "pages/p1/picture"]) {
    assert.equal(gate(`/api/boards/fan/${ok}`), null, ok);
    assert.match(gate(`/api/boards/payroll/${ok}`) ?? "", /only shows/, ok);
  }
  for (const no of ["history", "timeline", "council", "council/sessions/x", "kept", "egress", "machines/p1/functions", "clusters/p1/kubeconfig", "tools"]) assert.match(gate(`/api/boards/fan/${no}`) ?? "", /only shows/, no);
  for (const no of ["/files/huddles/x", "/api/chat/channels", "/api/today/brief", "/api/screens", "/api/devices", "/api/search?q=x", "/m/fan/card/80/", "/api/agent/runs/1/events"]) assert.match(gate(no) ?? "", /only shows/, no);
  for (const write of ["/api/boards/fan/tools/add_note", "/api/prefs", "/api/screens/pair", "/api/files"]) assert.match(gate(write, "POST") ?? "", /only shows/, write);
  // the person's own browser, which also holds a screen's cookie, is the person
  assert.equal(screens.screenGate(req({ cookie: `${s.cookie}; foundation_session=${session(josh)}`, method: "POST" }), "/api/boards/fan/tools/add_note"), null);
  // the gate goes by who the request is, not by which headers it has: none of these is a session, so each is the screen
  for (const authorization of ["Basic eA==", "Bearer ", "bearer x", "x"]) {
    const dressed = req({ cookie: s.cookie, headers: { authorization } });
    assert.equal(auth.userFromRequest(dressed)?.id, s.user.id, authorization);
    assert.match(screens.screenGate(dressed, "/api/chat/channels") ?? "", /only shows/, authorization);
  }
  // a display that isn't a screen (no cookie) isn't gated here: it's nobody, and the routes say so
  assert.equal(screens.screenGate(req({ method: "POST" }), "/api/boards/fan/tools/add_note"), null);
});

test("a screen's sockets close when it is shown another grid, stopped or forgotten", () => {
  const s = paired();
  screens.show(person(josh), s.id, { board: "fan" });
  const closed: string[] = [];
  const socket = (label: string) => {
    let onClose = () => {};
    return { close: () => (closed.push(label), onClose()), once: (_: "close", fn: () => void) => void (onClose = fn) };
  };
  screens.holdScreenSocket(s.user, socket("first"));
  screens.show(person(josh), s.id, { board: "payroll" });
  assert.deepEqual(closed, ["first"]);
  screens.holdScreenSocket(s.user, socket("second"));
  screens.stop(person(josh), s.id);
  assert.deepEqual(closed, ["first", "second"]);
  // a person's own socket is never held
  screens.holdScreenSocket(kai, socket("kai"));
  screens.show(person(josh), s.id, { board: "fan" });
  assert.deepEqual(closed, ["first", "second"]);
});

test("the team sees its screens; renaming and forgetting are a person's, forgetting needs confirm", () => {
  const s = paired("Lobby TV");
  assert.throws(() => screens.listScreens(person(vic)), /viewers/);
  assert.throws(() => screens.listScreens(req({ cookie: s.cookie })), /needs a person/);
  const listed = screens.listScreens(person(kai)).screens.find((x) => x.id === s.id)!;
  assert.equal(listed.name, "Lobby TV");
  assert.equal(listed.online, false);
  screens.me(req({ cookie: s.cookie }));
  assert.equal(screens.listScreens(person(kai)).screens.find((x) => x.id === s.id)!.online, true);
  assert.equal(screens.rename(person(kai), s.id, { name: "  Front desk\u0007 " }).name, "Front desk");
  assert.throws(() => screens.forget(person(kai), s.id, {}), /confirm/);
  assert.throws(() => screens.forget(person(vic), s.id, { confirm: true }), /viewers/);
  assert.deepEqual(screens.forget(person(kai), s.id, { confirm: true }), { forgotten: s.id });
  // its cookie is nobody now; the display says hello again and gets a new code
  assert.equal(auth.userFromRequest(req({ cookie: s.cookie })), null);
  assert.throws(() => screens.me(req({ cookie: s.cookie })), /say hello/);
});

test("a screen follows only a window of the person who pressed, on the grid it shows, while that window is there", () => {
  const s = paired();
  /** a window of this person's on a grid: its socket, and the presence that socket announces */
  const open = (who: UserInfo, board: string, says?: { client: number; times: number }) => {
    let onClose = () => {};
    let onMessage = (_: Buffer) => {};
    const ws = { readyState: 1, binaryType: "", send() {}, close() {}, on: (ev: string, fn: never) => void (ev === "close" ? (onClose = fn) : (onMessage = fn)) };
    attachConnection(board, ws as never, false, who.id);
    const doc = new Y.Doc();
    if (says) doc.clientID = says.client;
    const aw = new Awareness(doc);
    for (let i = 0; i < (says?.times ?? 1); i++) aw.setLocalState({ user: { name: who.name } });
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, 1);
    encoding.writeVarUint8Array(enc, encodeAwarenessUpdate(aw, [aw.clientID]));
    onMessage(Buffer.from(encoding.toUint8Array(enc)));
    const client = aw.clientID;
    aw.destroy();
    return { client, close: () => onClose() };
  };
  assert.ok(getBoard("fan"));
  const mine = open(kai, "fan");
  const joshs = open(josh, "fan");
  const elsewhere = open(josh, "payroll");
  const following = () => screens.me(req({ cookie: s.cookie })).screen?.showing?.follow;

  // somebody else's window, one on another grid, or one that isn't there: refused, and nothing changes
  for (const follow of [joshs.client, elsewhere.client, 12345, "x"]) assert.throws(() => screens.show(person(kai), s.id, { board: "fan", follow }), /Open that grid here first/);
  assert.equal(screens.me(req({ cookie: s.cookie })).screen?.showing, null);

  screens.show(person(kai), s.id, { board: "fan" });
  let closed = 0;
  screens.holdScreenSocket(s.user, { close: () => void closed++, once: () => {} });
  assert.equal(screens.show(person(kai), s.id, { board: "fan", follow: mine.client }).showing?.follow, mine.client);
  assert.equal(following(), mine.client);
  // following is the same grid framed another way: the screen keeps its socket
  assert.equal(closed, 0);

  // shown again without it, nobody is followed; and a window that closes stops being followed by itself
  screens.show(person(kai), s.id, { board: "fan" });
  assert.equal(following(), null);
  screens.show(person(kai), s.id, { board: "fan", follow: mine.client });
  mine.close();
  assert.equal(following(), null);
  assert.equal(screens.me(req({ cookie: s.cookie })).screen?.showing?.board, "fan");
  // back after a dropped connection it is the same window, and is followed again, once its own socket holds it
  const back = open(kai, "fan", { client: mine.client, times: 2 });
  assert.equal(following(), mine.client);
  assert.deepEqual(whoIsOn("fan").people.map((p) => p.id).sort(), [josh.id, kai.id].sort());
  // a socket that announces somebody else's presence doesn't get to hold it
  const thief = open(kai, "fan", { client: joshs.client, times: 3 });
  assert.throws(() => screens.show(person(kai), s.id, { board: "fan", follow: joshs.client }), /Open that grid here first/);
  thief.close();
  assert.equal(screens.show(person(josh), s.id, { board: "fan", follow: joshs.client }).showing?.follow, joshs.client);
  back.close();
  assert.deepEqual(whoIsOn("fan").people.map((p) => p.id), [josh.id]);
  // the wall itself has the grid open, and is nobody on it
  const wall = open({ ...kai, id: s.user.id, name: s.user.name }, "fan");
  assert.deepEqual(whoIsOn("fan").people.map((p) => p.id), [josh.id]);
  wall.close();
  joshs.close();
  elsewhere.close();
});

test("displays waiting to be paired are bounded, newest kept, and paired screens are never dropped for them", () => {
  const kept = paired("Lobby");
  const first = display();
  const rest = Array.from({ length: screens.PENDING_MAX }, () => display());
  assert.throws(() => screens.me(req({ cookie: first.cookie })), /say hello/);
  for (const d of [rest[0]!, rest.at(-1)!]) assert.equal(screens.me(req({ cookie: d.cookie })).state, "pending");
  assert.equal(screens.me(req({ cookie: kept.cookie })).state, "paired");
});
