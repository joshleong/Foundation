import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { appendSection, boardMaps, type HuddleWire, type PanelDoc, type UserInfo } from "@foundation/protocol";
import type { Req } from "../src/http.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-private-huddles-"));
const { createSession, upsertUser } = await import("../src/auth.ts");
const { closeBoards, createBoardRow, editBoard, getBoard } = await import("../src/boards.ts");
const { setMember } = await import("../src/members.ts");
const { one, run } = await import("../src/db.ts");
const { canSeeFile, storeFile } = await import("../src/files.ts");
const { Router } = await import("../src/http.ts");
const { attachHuddle, attachMeetingGuest, huddleArchive, huddleRoutes, sessionFor, sessionsFor } = await import("../src/huddles.ts");
const { meetingRoutes, saveMeeting } = await import("../src/meetings.ts");
const { keepVoice } = await import("../src/meetingVoice.ts");
const { addReplayCard, replayRoutes, timelineFor: replay } = await import("../src/replay.ts");
const { timelineFor } = await import("../src/timeline.ts");
const { searchLocal } = await import("../src/search.ts");
const { runTool } = await import("../src/tools.ts");
const router = new Router();
huddleRoutes(router);
meetingRoutes(router);
replayRoutes(router);
after(closeBoards);

const host = upsertUser("host@example.test", "Host");
const invited = { ...upsertUser("friend@example.test", "Friend"), role: "viewer" as const };
run("update users set role='viewer' where id=?", invited.id);
const colleague = upsertUser("editor@example.test", "Editor");
const outsider = upsertUser("outside@example.test", "Outside");
const portal = "pnl_review";
const draft = { name: "Review", starts_at: "2090-03-01T00:00:00Z", private: true, attendees: [invited.email.toUpperCase(), outsider.email], request_id: "invite" };
function grid() {
  const board = createBoardRow("Review");
  setMember(board, host.id, "owner");
  setMember(board, invited.id, "viewer");
  setMember(board, colleague.id, "editor");
  editBoard(board, "system", doc => {
    const sectionId = appendSection(doc, "Review").id;
    // Deliberately omit the editable meeting flag. Only the server record decides.
    boardMaps(doc).objects.set(portal, { id: portal, kind: "panel", panel: "huddle", sectionId, name: "Review",
      x: 0, y: 0, float: false, bornAt: 1, w: 560, h: 420, ports: [] } as PanelDoc);
  });
  return board;
}

function socket(t: TestContext) {
  const heard: HuddleWire[] = [];
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1, OPEN: 1, code: 0, heard,
    send(raw: string) { heard.push(JSON.parse(raw)); },
    say(message: unknown) { ws.emit("message", JSON.stringify(message)); },
    close(code = 1000) {
      if (ws.readyState !== 1) return;
      ws.readyState = 3;
      ws.code = code;
      ws.emit("close");
    },
  });
  t.after(() => ws.close());
  return ws;
}
function enter(t: TestContext, board: string, user: UserInfo, send = true, person = true, sessionMedia = true) {
  const ws = socket(t);
  attachHuddle(board, portal, ws as never, user, send, person, undefined, { sessionMedia, canRecord: user.role !== "viewer" });
  return ws;
}

// Route handlers receive real app sessions. Only the HTTP transport is simulated.
async function request(user: UserInfo, path: string, body?: object | Buffer, range?: string) {
  const url = new URL(path, "http://localhost");
  const method = body ? "POST" : "GET";
  const route = router.match(method, url.pathname)!;
  const bytes = Buffer.isBuffer(body) ? body : body ? Buffer.from(JSON.stringify(body)) : undefined;
  const req = Object.assign(Readable.from(bytes ? [bytes] : []), {
    method, url: path, params: route.params, query: url.searchParams,
    headers: { authorization: "Bearer " + createSession(user.id, 60000, "app"), range,
      "content-type": Buffer.isBuffer(body) ? "video/webm" : "application/json", "content-length": String(bytes?.length ?? 0) },
  }) as unknown as Req;
  const chunks: Buffer[] = [];
  const res = Object.assign(new Writable({ write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); } }), {
    status: 0, headers: {} as Record<string, string>,
    writeHead(status: number, headers: Record<string, string>) { res.status = status; res.headers = headers; },
  });
  const result = await route.handler(req, res as never);
  return { result, status: res.status, headers: res.headers, bytes: Buffer.concat(chunks) };
}

test("open Grid rooms still accept viewers, and idle watchers cannot inherit a private room", async t => {
  const board = grid();
  const idle = enter(t, board, colleague, false);
  assert.equal(idle.heard[0]?.t, "welcome");
  assert.throws(() => saveMeeting(board, portal, draft, host.id), { status: 409 });
  idle.close();
  const viewer = enter(t, board, invited);
  // An older desktop build has no sessionMedia capability, and attaches the existing Grid upload.
  const editor = enter(t, board, colleague, true, true, false);
  assert.equal(editor.heard[0]?.t, "welcome");
  viewer.say({ t: "line", source: "typed", text: "hello" });
  assert.ok(!editor.heard.some(m => m.t === "line" && m.line.text === "hello"));
  editor.say({ t: "line", source: "typed", text: "from the editor" });
  assert.ok(viewer.heard.some(m => m.t === "line" && m.line.text === "from the editor"));
  viewer.say({ t: "recording", on: true });
  assert.ok(!editor.heard.some(m => m.t === "recording"));
  const [session] = huddleArchive(host, board, portal);
  const media = `/api/huddles/${portal}/media?board=${board}&sessionId=${session.id}&startedAt=${session.started_at}&endedAt=${Date.now()}`;
  await request(colleague, media, Buffer.from("open clip"));
  assert.match(sessionFor(invited, session.id)!.media[0].url, /^\/files\/f_/);
  const file = await storeFile(Buffer.from("classic clip"), { name: "old.webm", mime: "video/webm", boardId: board, userId: colleague.id });
  await request(colleague, "/api/huddles/" + portal + "/recordings", { board, fileId: file.id, sessionId: session.id });
  assert.ok(sessionFor(invited, session.id)!.media.some(m => m.fileId === file.id));
});

test("private Grid sockets check the invitation and Grid membership before any peers, audio or transcript", t => {
  const board = grid();
  saveMeeting(board, portal, draft, host.id);
  const owner = enter(t, board, host);
  const welcome = owner.heard[0];
  assert.ok(welcome?.t === "welcome");
  for (const refused of [enter(t, board, colleague), enter(t, board, colleague, false), enter(t, board, outsider),
    enter(t, board, { ...colleague, role: "admin" }), enter(t, board, host, true, false), enter(t, board, host, true, true, false)]) {
    assert.equal(refused.code, 4403);
    assert.deepEqual(refused.heard, []);
  }
  const guest = socket(t);
  attachMeetingGuest(board, portal, guest as never, host, welcome.you, true);
  guest.say({ name: "Friend" });
  assert.equal(guest.code, 4403);
  owner.say({ t: "recording", on: true });
  const viewer = enter(t, board, invited);
  assert.equal(viewer.heard[0]?.t, "welcome");
  const [session] = huddleArchive(host, board, portal);
  assert.ok(viewer.heard.some(m => m.t === "recording" && m.on && m.sessionId === session.id));
  viewer.say({ t: "line", text: "meeting secret" });
  assert.ok(!owner.heard.some(m => m.t === "line" && m.line.text === "meeting secret"));
  owner.say({ t: "line", text: "private update" });
  assert.ok(viewer.heard.some(m => m.t === "line" && m.line.text === "private update"));
  const lines = huddleArchive(invited, board, portal)[0].lines;
  assert.ok(lines.some(l => l.text === "private update"));
  assert.ok(!lines.some(l => l.text === "meeting secret"));
  const maps = boardMaps(getBoard(board).doc);
  assert.equal(maps.huddles.has(portal), false);
  assert.doesNotMatch(JSON.stringify(maps.activity.toArray()), /went live|started recording/);
});

test("private transcripts, history, replay, speech and recording bytes keep their audience after the card is gone", async t => {
  const board = grid();
  saveMeeting(board, portal, draft, host.id);
  const owner = enter(t, board, host);
  owner.say({ t: "recording", on: true });
  owner.say({ t: "line", source: "speech", text: "blueprintconfidential" });
  const [session] = huddleArchive(host, board, portal);
  const room = "/api/huddles/" + portal;
  assert.ok(owner.heard.some(m => m.t === "recording" && m.sessionId === session.id));
  // The recorder's clock is behind the server. The session ID still binds the recording to this call.
  const upload = room + "/media?board=" + board + "&kind=screen&startedAt=1000&endedAt=1010&sessionId=" + session.id;
  const raw = Buffer.from("recording bytes");
  await assert.rejects(request(colleague, room + "?board=" + board), { status: 403 });
  await assert.rejects(request(colleague, room + "/lines", { board, text: "intrusion" }), { status: 403 });
  await assert.rejects(request(colleague, room + "/agents", { board, name: "Sage" }), { status: 403 });
  await assert.rejects(request(colleague, room + "/recordings", { board, fileId: "f_unrelated" }), { status: 403 });
  await assert.rejects(request(colleague, upload, raw), { status: 403 });
  await assert.rejects(request(host, upload.replace(session.id, "hs_unknown"), raw), { status: 409 });
  await assert.rejects(runTool({ userId: colleague.id, actor: colleague.name, boardId: board }, "huddle_transcript", { huddle: portal }), { status: 403 });
  owner.close();
  assert.throws(() => saveMeeting(board, portal, { ...draft, private: false }, host.id), { status: 409 });
  await request(host, upload, raw);
  assert.equal(one("select 1 from files where board_id=?", board), undefined);
  run("insert into huddle_lines (id, session_id, huddle_id, at, speaker, text, source) values ('hl_voice', ?, ?, ?, 'Sage', 'answer', 'agent')", session.id, portal, Date.now());
  keepVoice("hl_voice", { mime: "audio/wav", bytes: raw }, true);
  editBoard(board, "system", doc => { boardMaps(doc).objects.delete(portal); });
  const meeting = replay(invited, session.id)!;
  assert.ok(meeting.lines.some(l => l.text === "blueprintconfidential"));
  assert.equal(meeting.media[0].kind, "screen");
  assert.equal(meeting.media[0].startedAt, session.started_at);
  const url = meeting.media[0].url;
  const ctx = { userId: colleague.id, actor: colleague.name, boardId: board };
  assert.equal(canSeeFile(colleague.id, meeting.media[0].fileId), false);
  await assert.rejects(runTool(ctx, "read_file", { file_id: meeting.media[0].fileId }), { status: 404 });
  assert.doesNotMatch(String(await runTool(ctx, "replay_timeline", { session: session.id })), /blueprintconfidential/);
  const take = "/api/replay/takes/" + meeting.takes[0].id;
  assert.match((await request(invited, take)).headers["cache-control"], /no-store/);
  for (const path of [url, take, "/api/replay/" + session.id, "/api/meeting-voice/hl_voice", "/api/huddles/sessions/" + session.id]) {
    await assert.rejects(request(colleague, path), { status: 404 });
    await assert.rejects(request(outsider, path), { status: 404 });
    await request(invited, path);
  }
  const transcript = `/api/boards/${board}/meetings/${portal}/transcript`;
  await assert.rejects(request(colleague, transcript), { status: 403 });
  assert.match(JSON.stringify((await request(invited, transcript)).result), /blueprintconfidential/);
  const partial = await request(invited, url, undefined, "bytes=0-3");
  assert.equal(partial.status, 206);
  assert.match(partial.headers["cache-control"], /no-store/);
  assert.equal(partial.bytes.toString(), "reco");
  const history = (reader: UserInfo) => timelineFor(reader, board, { from: 0, to: Date.now() + 1000 }).events.filter(e => e.kind === "huddle");
  assert.equal(history(invited).length, 1);
  assert.deepEqual(history(colleague), []);
  assert.equal(sessionFor(colleague, session.id), null);
  assert.equal(replay(colleague, session.id), null);
  assert.throws(() => addReplayCard(board, { userId: host.id, actor: host.name }, { session: session.id }), { status: 403 });
  const q = "blueprintconfidential";
  assert.deepEqual(searchLocal(q, board), []);
  assert.deepEqual(sessionsFor(colleague, { q }), []);
  assert.equal(sessionsFor(invited, { q })[0].id, session.id);
});

test("the side menu's Huddles list a live call only to people who can see its grid, a private one only to those invited", async t => {
  const listed = async (user: UserInfo) => ((await request(user, "/api/grids/active")).result as { grids: Array<{ board: string }> }).grids;
  const open = grid();
  assert.equal((await listed(host)).some(g => g.board === open), false, "nobody in it: not listed");
  const watching = enter(t, open, colleague, false);
  assert.equal((await listed(host)).some(g => g.board === open), false, "watching is not being in it");
  watching.close();
  const caller = enter(t, open, host);
  assert.deepEqual((await listed(colleague)).find(g => g.board === open), { board: open, name: "Review", portal, huddles: 1, devices: 1, agents: 0, people: ["Host"] });
  assert.equal((await listed(outsider)).some(g => g.board === open), false, "not a member of the grid");
  caller.close();
  assert.equal((await listed(colleague)).some(g => g.board === open), false, "it goes when the last person leaves");

  const hidden = grid();
  saveMeeting(hidden, portal, draft, host.id);
  enter(t, hidden, host);
  assert.equal((await listed(invited)).some(g => g.board === hidden), true);
  for (const user of [colleague, outsider, { ...colleague, role: "admin" as const }])
    assert.equal((await listed(user)).some(g => g.board === hidden), false, "a private meeting is not even named");
});
