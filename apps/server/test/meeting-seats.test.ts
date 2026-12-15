import { after, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendSection, type HuddleLine, type HuddleWire, type MeetingSeat } from "@foundation/protocol";
import { helperReply, meetingTarget, seatOptions } from "../src/meetingSeats.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-meeting-seats-"));
const { upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards, editBoard } = await import("../src/boards.ts");
const { attachHuddle, huddleForInvite, seatAgent, huddleArchive, setHuddleAgentVoice } = await import("../src/huddles.ts");
const { voiceForInvite, voiceOptions, readVoice } = await import("../src/meetingVoice.ts");
after(closeBoards);

test("API speech needs explicit consent per seat and plays its recorded bytes without another generation", async (t) => {
  const before = process.env;
  process.env = { ...before, ELEVENLABS_VOICE_ID: "test-voice", ELEVENLABS_API_KEY: "stand-in" };
  t.after(() => { process.env = before; });
  assert.ok(voiceOptions().elevenlabs);
  assert.throws(() => voiceForInvite("elevenlabs", "true"));
  assert.throws(() => voiceForInvite("other", true));
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(Uint8Array.of(1,2,3), { headers: { "content-type": "audio/mpeg" } });
  });
  const user = upsertUser("organizer@normal.dev", "Organizer");
  const board = createBoardRow("Voice room");
  const section = editBoard(board, "system", (doc) => appendSection(doc, "Voice"));
  const h = huddleForInvite(board, user, { id: "pnl_voice", sectionId: section.id, name: "Voice", channel: "", x: 0, y: 0 });
  const heard: HuddleWire[] = [];
  const ws = Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, send: (msg: string) => heard.push(JSON.parse(msg)) });
  attachHuddle(board, h.id, ws as never, user, true, true);
  t.after(() => { ws.emit("close"); });
  const invite = (confirmVoice: boolean) => seatAgent(user, board, h.id, "Sage", false, { helper: "Sage", voice: "elevenlabs", confirmVoice });
  assert.throws(() => invite(false));
  invite(true);
  assert.equal(calls.length, 0);
  ws.emit("message", JSON.stringify({ t: "recording", on: true }));
  ws.emit("message", JSON.stringify({ t: "line", text: "We decided to review on Thursday." }));
  await new Promise((done) => setImmediate(done));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.elevenlabs.io/v1/text-to-speech/test-voice?output_format=mp3_44100_128");
  assert.equal(calls[0].init?.redirect, "error");
  assert.equal(new Headers(calls[0].init?.headers).get("xi-api-key"), "stand-in");
  const line = huddleArchive(user, board, h.id)[0].lines.at(-1)!;
  assert.equal(line.audio, true);
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { text: line.text, model_id: "eleven_multilingual_v2" });
  assert.ok(heard.some((m) => m.t === "agent-says" && m.voice === "elevenlabs" && m.id === line.id));
  assert.deepEqual([...readVoice(line.id)!.bytes], [1,2,3]);
  assert.equal(readVoice(line.id)?.mime, "audio/mpeg");
  assert.equal(calls.length, 1);
  delete process.env.ELEVENLABS_API_KEY;
  assert.throws(() => voiceForInvite("elevenlabs", true));
});

const line = (text: string, source: HuddleLine["source"] = "typed"): HuddleLine => ({ text, source, id: text, speaker: "Ada", at: Date.now() });
const seat = (name: string, topics: string[]): MeetingSeat => ({ name, topics, by: "Ada", state: "listening" });

test("explicit names win, otherwise match one whole topic on a person's final words", () => {
  const seats = [seat("Piper", ["action item"]), seat("Wren", ["CAD", "fit + finish"])];
  assert.equal(meetingTarget(seats, 2, line("Wren, take the action item.")), "Wren");
  assert.equal(meetingTarget(seats, 2, line("Our ACTION ITEM is next.", "speech")), "Piper");
  assert.equal(meetingTarget(seats, 2, line("Cadence")), null);
  assert.equal(meetingTarget(seats, 2, line("Fit + finish?")), "Wren");
  assert.equal(meetingTarget(seats, 2, line("Wren: CAD", "agent")), null);
  assert.equal(meetingTarget(seats, 2, line("CAD", "system")), null);
  assert.equal(meetingTarget(seats.slice(1), 1, line("unrelated")), null);
  assert.throws(() => seatOptions("Wren", { topics: [""] }));
  assert.throws(() => seatOptions("Wren", { topics: ["a".repeat(46)] }));
  assert.throws(() => seatOptions("Codex", { helper: "Piper" }));
  assert.throws(() => seatOptions("constructor", { helper: "constructor" }));
});

test("local helpers quote commitments and decisions, ignoring questions and earlier agent replies", () => {
  const ask = line("Sage, what did we decide?");
  const lines = [line("We decided on walnut."), line("We agreed on steel?", "speech"), line("We chose brass.", "agent"), line("I’ll check cost today."), ask];
  assert.equal(helperReply("Sage", lines, ask), "Ada said “We decided on walnut.”");
  assert.equal(helperReply("Piper", lines, ask), "Ada said “I’ll check cost today.”");
});

test("a joined person enables a topic for one session only, with no agent or observer triggers", async (t) => {
  const ada = upsertUser("ada@normal.dev", "Ada");
  const kai = upsertUser("kai@normal.dev", "Kai");
  const board = createBoardRow("Meeting");
  const sec = editBoard(board, "system", (doc) => appendSection(doc, "Studio"));
  const h = huddleForInvite(board, ada, { id: "pnl_review", sectionId: sec.id, name: "Review", channel: "", x: 0, y: 0 });
  const connect = (user: typeof ada, send: boolean, person: boolean) => {
    const heard: HuddleWire[] = [];
    const socket = Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, send: (msg: string) => heard.push(JSON.parse(msg)) });
    attachHuddle(board, h.id, socket as never, user, send, person);
    const close = () => { socket.emit("close"); };
    t.after(close);
    return { heard, close, say: () => socket.emit("message", JSON.stringify({ t: "line", text: "Can we review the CAD?" })) };
  };
  const human = connect(ada, true, true);
  const watcher = connect(kai, false, true);
  const bot = connect(ada, true, false);
  let turns = 0;
  t.after(setHuddleAgentVoice(async ({ agent }) => { turns++; return agent + " reviewed the CAD."; }));
  const invite = (u: typeof ada) => seatAgent(u, board, h.id, "Wren", false, { topics: ["CAD"] });
  assert.throws(() => invite(kai), /Join/);
  invite(ada);
  watcher.say();
  bot.say();
  assert.equal(turns, 0);
  human.say();
  await new Promise((done) => setImmediate(done));
  assert.equal(turns, 1);
  assert.ok(watcher.heard.some((m) => m.t === "agent-says" && m.name === "Wren"));
  assert.equal(huddleArchive(ada, board, h.id)[0].lines.at(-1)?.source, "agent");
  bot.close();
  human.close();
  const next = connect(ada, true, true);
  assert.ok(!next.heard.some((m) => m.t === "agents" && m.agents.length));
  next.say();
  assert.equal(turns, 1);
});
