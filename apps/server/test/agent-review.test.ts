import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { after, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { appendSection, boardMaps, huddleStateOf, type HuddleWire, type PanelDoc } from "@foundation/protocol";
import type { Req } from "../src/http.ts";

const root = mkdtempSync(join(tmpdir(), "foundation-agent-review-"));
process.env.FOUNDATION_ROOT = root;
process.env.FOUNDATION_DATA_DIR = join(root, "data");
process.env.FOUNDATION_KOKORO = "1";
// Stand-in for local synthesis only. Piper's audio lasts 120 ms and Sage's 240 ms.
for (const [path, text] of [
  ["scripts/meeting-voice/node_modules/kokoro-js/package.json", "{}"],
  [".tools/meeting-voice/onnx/model.onnx", ""],
  ["scripts/meeting-voice/kokoro.mjs", `export function speak(text, voice) {
    const size = voice === "af_heart" ? 5760 : 11520;
    const bytes = Buffer.alloc(44 + size);
    bytes.write("RIFF"); bytes.writeUInt32LE(size+36, 4);
    bytes.write("WAVEfmt ", 8); bytes.writeUInt32LE(16, 16);
    bytes.writeUInt32LE(48000, 28); bytes.write("data", 36); bytes.writeUInt32LE(size, 40);
    return bytes;
  }`],
]) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

const { Router } = await import("../src/http.ts");
const { createSession, upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards, editBoard, getBoard } = await import("../src/boards.ts");
const { setMember } = await import("../src/members.ts");
const { run } = await import("../src/db.ts");
const { registerAgentReview } = await import("../src/agentReview.ts");
const { attachHuddle, addLine, readSession, seatAgent, huddleArchive, huddleRoutes } = await import("../src/huddles.ts");
const { timelineFor, readTake } = await import("../src/replay.ts");
const { readVoice } = await import("../src/meetingVoice.ts");
const router = new Router();
registerAgentReview(router);
huddleRoutes(router);
after(closeBoards);
const ada = upsertUser("ada@example.test", "Ada");
const other = upsertUser("ben@example.test", "Ben");
const viewer = upsertUser("viewer@example.test", "Viewer");
const person = createSession(ada.id, 60000, "app");
const builder = createSession(other.id, 60000, "app");
const board = createBoardRow("Review");
setMember(board, ada.id, "owner");
setMember(board, other.id, "editor");
setMember(board, viewer.id, "viewer");
run("update users set role='viewer' where id=?", viewer.id);
const portal = "pnl_review";
const sectionId = editBoard(board, "system", (doc) => {
  const sectionId = appendSection(doc, "Review").id;
  boardMaps(doc).objects.set(portal, { id: portal, kind: "panel", panel: "huddle", sectionId, name: "Review", x: 0, y: 0, float: false, bornAt: 1, w: 560, h: 420, ports: [] } as PanelDoc);
  return sectionId;
});
const turns = [{ speaker: "Piper", text: "What changed?" }, { speaker: "Sage", text: "The fixture." }];
const input = { request_id: "spoken", confirm: true, turns };

async function post(body: object, token = person, suffix = "") {
  const url = "/api/boards/" + board + "/meetings/" + portal + "/review" + suffix;
  const route = router.match("POST", url)!;
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    params: route.params, headers: { authorization: "Bearer " + token }, url, query: new URLSearchParams(),
  }) as unknown as Req;
  return await route.handler(req, {} as never) as { sessionId: string };
}

function connect(sending = false, user = ada) {
  const messages: HuddleWire[] = [];
  let closed = 0;
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1, OPEN: 1, send(text: string) { messages.push(JSON.parse(text)); }, close(code: number) { closed = code; },
  });
  attachHuddle(board, portal, ws as never, user, sending);
  return { ws, messages, closed };
}

test("only a person with write access can confirm bounded turns in an empty meeting", async () => {
  await assert.rejects(post(input, createSession(ada.id, 60000, "agent")), { status: 403 });
  await assert.rejects(post(input, createSession(viewer.id, 60000, "app")), { status: 403 });
  for (const bad of [{ confirm: false }, { request_id: "" }, { turns: [] }, { turns: Array(13).fill(turns[0]) },
    { turns: [{ speaker: "Piper", text: "x".repeat(501) }] }, { turns: [{ speaker: "Ada", text: "Hello" }] }])
    await assert.rejects(post({ ...input, ...bad }), { status: 400 });
  process.env.FOUNDATION_KOKORO = "0";
  await assert.rejects(post(input), { status: 503 });
  process.env.FOUNDATION_KOKORO = "1";
  assert.deepEqual(huddleArchive(ada, board, portal), []);
  const human = connect(true);
  await assert.rejects(post(input), { status: 409 });
  human.ws.emit("close");
});

test("listeners have no devices or control, submitted turns and voices stay together on replay", async () => {
  const owner = connect();
  assert.ok(owner.messages.some((m) => m.t === "review" && m.sessionId === null));
  getBoard(board).awareness.setLocalState({ user: { name: "Bystander" }, cursor: { x: 1, y: 2 } });
  const result = await post(input);
  const { sessionId } = result;
  assert.deepEqual(await post(input), result);
  assert.ok(huddleStateOf(getBoard(board).doc, portal)?.liveSince);
  assert.ok(owner.messages.some((m) => m.t === "review" && m.canStop));
  owner.ws.emit("close");
  assert.equal(connect(true).closed, 4409);
  const listener = connect(false, viewer);
  assert.ok(listener.messages.some((m) => m.t === "review" && !m.canStop));
  listener.ws.emit("message", JSON.stringify({ t: "line", text: "Sneaking in" }));
  assert.throws(() => seatAgent(ada, board, portal, "Piper", true), /already has/);
  assert.throws(() => addLine(board, portal, ada, "Sneaking in", "typed"), /submitted/);
  await assert.rejects(post({ ...input, turns: turns.slice(1) }), { status: 409 });
  await assert.rejects(post({ ...input, request_id: "other" }), { status: 409 });
  await assert.rejects(post({ sessionId }, builder, "/stop"), { status: 403 });
  for (let i = 0; i < 100 && !readSession(sessionId)?.ended_at; i++) await wait(50);
  const replay = timelineFor(viewer, sessionId)!;
  assert.deepEqual(replay.people, []);
  assert.deepEqual(replay.agents, ["Piper", "Sage"]);
  assert.deepEqual(replay.media, []);
  assert.equal(replay.takes[0]?.section, sectionId);
  assert.deepEqual(readTake(replay.takes[0].id)?.cursors, []);
  assert.deepEqual(readTake(replay.takes[0].id)?.updates, []);
  getBoard(board).awareness.setLocalState(null);
  assert.ok(replay.recordings[0].stoppedAt);
  const upload = router.match("POST", "/api/huddles/" + portal + "/media")!;
  const request = Object.assign(Readable.from([]), {
    params: upload.params,
    headers: { authorization: "Bearer " + person, "content-type": "video/webm" },
    query: new URLSearchParams({ board, sessionId, startedAt: "1", endedAt: "50" }),
  }) as unknown as Req;
  await assert.rejects(async () => upload.handler(request, {} as never), { status: 409 });
  const lines = replay.lines.filter((l) => l.source !== "system");
  assert.deepEqual(lines.map(({ speaker, text }) => ({ speaker, text })), turns);
  assert.ok(lines.every((l) => l.audio && l.source === "agent" && readVoice(l.id)?.mime === "audio/wav"));
  assert.ok(lines[1].at - lines[0].at >= 120);
  assert.ok(replay.session.endedAt! - lines[1].at >= 240);
  assert.equal(listener.messages.filter((m) => m.t === "agent-says").length, 2);
  assert.ok(listener.messages.some((m) => m.t === "review" && m.sessionId === null));
  assert.deepEqual(await post(input), result);
  assert.equal(huddleStateOf(getBoard(board).doc, portal)?.liveSince, undefined);
  listener.ws.emit("close");
});

test("private access, cancellation and late retries cannot expose or restart the review", async () => {
  run("insert into grid_meetings (board,portal,draft) values (?,?,?)", board, portal, JSON.stringify({ private: true, organizerId: ada.id, attendees: [] }));
  await assert.rejects(post(input, builder), { status: 403 });
  const { sessionId } = await post({ ...input, request_id: "cancel" });
  assert.equal(huddleStateOf(getBoard(board).doc, portal)?.liveSince, undefined);
  await post({ sessionId }, person, "/stop");
  await post({ sessionId }, person, "/stop");
  assert.equal(timelineFor(other, sessionId), null);
  const session = readSession(sessionId)!;
  assert.ok(session.ended_at);
  assert.equal(session.lines.filter((l) => l.source === "agent").length, 0);
  // A crash before cleanup must never let the next participant inherit this session.
  run("update huddle_sessions set ended_at=null where id=?", sessionId);
  registerAgentReview(new Router());
  assert.ok(readSession(sessionId)?.ended_at);
  const human = connect(true);
  assert.equal(human.closed, 0);
  human.ws.emit("close");
});
