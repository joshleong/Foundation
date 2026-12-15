import { after, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendSection, boardMaps, type PanelDoc } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-meeting-history-"));
process.env.FOUNDATION_HUDDLE_END_GRACE_MS = "0";
const { upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards, editBoard } = await import("../src/boards.ts");
const { attachHuddle, huddleArchive, addLine } = await import("../src/huddles.ts");
const { setMember } = await import("../src/members.ts");
const { run } = await import("../src/db.ts");
const { timelineFor } = await import("../src/timeline.ts");
after(closeBoards);

test("a meeting follows its portal across sections while live and keeps each interval after it ends", async () => {
  const ada = upsertUser("ada@formindustries.com", "Ada");
  const viewer = upsertUser("viewer@formindustries.com", "Viewer");
  const outside = upsertUser("outside@formindustries.com", "Outside");
  const board = createBoardRow("Meeting history");
  setMember(board, ada.id, "owner");
  setMember(board, viewer.id, "viewer");
  const [a, b, c] = editBoard(board, "system", (doc) => ["Sketches", "Prototype", "Review"].map((name) => appendSection(doc, name).id));
  const id = "pnl_review";
  const move = (sectionId: string, x = 0) => editBoard(board, "system", (doc) => {
    boardMaps(doc).objects.set(id, { id, kind: "panel", panel: "huddle", sectionId, name: "Design review", x, y: 0, float: false, bornAt: 1, w: 560, h: 420, ports: [] } as PanelDoc);
  });
  const spans = (section?: string, from = 0, to = Date.now() + 1, who = viewer) =>
    timelineFor(who, board, { section, from, to }).events.filter((event) => event.kind === "huddle");
  // Only the transport is a stand-in. The room, board transactions and archive are real.
  const join = () => {
    const ws = Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, send() {} });
    attachHuddle(board, id, ws as never, ada, true);
    return () => ws.emit("close");
  };
  move(a);
  const leave = join();
  addLine(board, id, ada, "[BLANK_AUDIO]", "speech");
  addLine(board, id, ada, "Private design detail", "speech");
  move(a, 100);
  await new Promise((done) => setTimeout(done, 8));
  move(b);
  assert.equal(spans(b)[0]?.end, null);
  addLine(board, id, ada, "Second detail", "typed");
  await new Promise((done) => setTimeout(done, 8));
  leave();
  move(c);
  const [s] = huddleArchive(ada, board, id);
  assert.ok(!s.lines.some(l => l.text === "[BLANK_AUDIO]"));
  const events = spans();
  assert.deepEqual(events.map((e) => e.section), [a, b]);
  assert.deepEqual(events.map((e) => e.ref?.id), [s.id, s.id]);
  assert.equal(events[0].at, s.started_at);
  assert.equal(events[0].end, events[1].at);
  assert.equal(events[1].end, s.ended_at);
  assert.equal(events[0].object, id);
  assert.equal(events[1].data?.transcriptLines, 2);
  assert.equal(events[1].data?.name, "Design review");
  assert.equal(events[1].data?.startedAt, s.started_at);
  assert.equal(events[0].data?.endedAt, s.ended_at);
  assert.doesNotMatch(JSON.stringify(events), /detail/);
  assert.deepEqual(spans(a, events[1].at + 1), []);
  assert.deepEqual(spans(b, 0, events[1].at - 1), []);
  assert.deepEqual(spans(c), []);
  assert.deepEqual(spans(undefined, 0, Date.now(), outside), []);
  const finish = join();
  finish();
  assert.equal(spans(c).length, 1);
  assert.deepEqual(spans(a), [events[0]]);
  assert.deepEqual(spans(b), [events[1]]);
});

test("a transcript card never becomes a second camera room", () => {
  const ada = upsertUser("ada@formindustries.com", "Ada");
  const board = createBoardRow("Transcript");
  const id = "pnl_notes";
  editBoard(board, "system", (doc) => {
    const sectionId = appendSection(doc, "Review").id;
    boardMaps(doc).objects.set(id, { id, kind: "panel", panel: "huddle", transcriptOf: "pnl_review", sectionId, name: "Meeting notes", x: 0, y: 0, float: false, bornAt: 1, w: 560, h: 420, ports: [] } as PanelDoc);
  });
  let closed = 0;
  const ws = Object.assign(new EventEmitter(), { close(code: number) { closed = code; } });
  attachHuddle(board, id, ws as never, ada, true);
  assert.equal(closed, 4404);
  assert.equal(huddleArchive(ada, board, id).length, 0);
});

test("even a private meeting's line count stays off a non-member admin's timeline", async () => {
  const { createChannel, personParty } = await import("../src/chat.ts");
  const { startChannelHuddle, placeChannelHuddle } = await import("../src/huddles.ts");
  const ada = upsertUser("ada@formindustries.com", "Ada");
  const admin = { ...upsertUser("admin@formindustries.com", "Admin"), role: "admin" as const };
  const board = createBoardRow("Review");
  const section = editBoard(board, "system", (doc) => appendSection(doc, "Sketches").id);
  const privateRoom = createChannel(personParty(ada), { kind: "private", name: "review" });
  const { huddle } = startChannelHuddle(ada, privateRoom.id, "start-review");
  const ws = Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, send() {}, close() {} });
  attachHuddle("chat", huddle.id, ws as never, ada, true);
  placeChannelHuddle(ada, huddle.id, { board, section, requestId: "take-review" });
  addLine("chat", huddle.id, ada, "Confidential", "typed");
  ws.emit("close");
  await new Promise((done) => setTimeout(done, 5)); // let the channel close before the boards shut down
  const events = (reader: typeof ada) => timelineFor(reader, board, { section, from: 0, to: Date.now() + 1 }).events.filter((e) => e.kind === "huddle");
  assert.equal(events(ada)[0]?.data?.transcriptLines, 1);
  assert.deepEqual(events(admin), []);
});

test("private huddle transcripts reach members only through tools and archive", async () => {
  const { runTool } = await import("../src/tools.ts");
  const { createChannel, personParty } = await import("../src/chat.ts");
  const { startChannelHuddle } = await import("../src/huddles.ts");
  const ada = upsertUser("transcript-member@example.test", "Member");
  const outsider = upsertUser("transcript-other@example.test", "Other");
  const admin = { ...upsertUser("transcript-admin@example.test", "Admin"), role: "admin" as const };
  run("update users set role='admin' where id=?", admin.id);
  const channel = createChannel(personParty(ada), { kind: "private", name: "transcript-review" });
  const { huddle } = startChannelHuddle(ada, channel.id, "transcript-start");
  const ws = Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, send() {}, close() {} });
  attachHuddle("chat", huddle.id, ws as never, ada, true);
  addLine("chat", huddle.id, ada, "Private transcript phrase", "typed");
  for (const reader of [ada, outsider, admin]) {
    const text = await runTool({ boardId: "chat", userId: reader.id, actor: reader.name }, "huddle_transcript", { huddle: huddle.id });
    assert.equal(String(text).includes("Private transcript phrase"), reader.id === ada.id);
    assert.equal(huddleArchive(reader, "chat", huddle.id).length, reader.id === ada.id ? 1 : 0);
  }
  ws.emit("close");
  await new Promise((done) => setTimeout(done, 5));
});
