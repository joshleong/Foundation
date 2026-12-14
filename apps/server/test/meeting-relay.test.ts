import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendSection, boardMaps, type HuddleWire, type PanelDoc } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-meeting-relay-"));
process.env.FOUNDATION_HUDDLE_END_GRACE_MS = "0";
const { upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards, editBoard } = await import("../src/boards.ts");
const { attachHuddle, startChannelHuddle, placeChannelHuddle } = await import("../src/huddles.ts");
after(closeBoards);

const ada = upsertUser("ada@formindustries.com", "Ada");
const ben = upsertUser("ben@formindustries.com", "Ben");
const id = "pnl_review";
const video = { kind: "video", key: true, time: 12345, data: "AQI=" };
const audio = { ...video, kind: "audio", key: false };
const enable = { t: "relay", on: true };

function grid() {
  const board = createBoardRow("Meeting");
  editBoard(board, "system", (doc) => {
    const sectionId = appendSection(doc, "Review").id;
    boardMaps(doc).objects.set(id, { id, kind: "panel", panel: "huddle", sectionId, name: "Review", x: 0, y: 0, float: false, bornAt: 1, w: 560, h: 420, ports: [] } as PanelDoc);
  });
  return board;
}

// Only the WebSocket transport is a stand-in.
function connect(t: TestContext, board: string, user = ada, sending = true, person = true, room = id) {
  const messages: HuddleWire[] = [];
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1, OPEN: 1, bufferedAmount: 0,
    send(raw: string) { messages.push(JSON.parse(raw)); },
    close() {
      if (ws.readyState !== 1) return;
      ws.readyState = 3;
      ws.emit("close");
    },
  });
  attachHuddle(board, room, ws as never, user, sending, person);
  t.after(() => { ws.close(); });
  assert.ok(messages[0]?.t === "welcome");
  return {
    ws, messages, id: messages[0].you,
    media: () => messages.filter((m) => m.t === "media"),
    relays: () => messages.filter((m) => m.t === "relay"),
    send: (msg: unknown) => ws.emit("message", JSON.stringify(msg)),
  };
}

test("grid relay requires both people to opt in, advertises peers after welcome, and never echoes or crosses rooms", (t) => {
  const board = grid();
  const a = connect(t, board);
  a.send(enable);
  a.send(enable);
  const announced = { ...enable, id: a.id };
  assert.deepEqual(a.relays(), [announced]);
  const b = connect(t, board, ben);
  assert.deepEqual(b.messages[1], announced);
  const other = connect(t, grid());
  other.send(enable);
  a.send({ t: "media", packet: video });
  b.send({ t: "media", packet: audio });
  assert.equal(b.media().length, 0);
  assert.equal(a.media().length, 0);
  b.send(enable);
  a.send({ t: "media", from: b.id, packet: { ...video, extra: "discard" }, extra: true });
  assert.deepEqual(b.media(), [{ t: "media", from: a.id, packet: video }]);
  assert.equal(a.media().length, 0);
  assert.equal(other.media().length, 0);
  b.send({ t: "relay", on: false });
  a.send({ t: "media", packet: audio });
  b.send({ t: "media", packet: video });
  assert.equal(b.media().length, 1);
  assert.equal(a.media().length, 0);
  b.send(enable);
  a.send({ t: "state", sending: false });
  a.send({ t: "state", sending: true });
  a.send({ t: "media", packet: audio });
  assert.equal(b.media().length, 1);
  assert.deepEqual(b.relays().at(-1), { ...announced, on: false });
  a.send(enable);
  a.ws.close();
  assert.deepEqual(b.relays().at(-1), { ...announced, on: false });
  assert.deepEqual(connect(t, board).relays(), [{ ...enable, id: b.id }]);
});

test("watchers, agent credentials and the agent identity cannot send or receive relayed media", (t) => {
  const board = grid();
  const a = connect(t, board);
  a.send(enable);
  for (const denied of [connect(t, board, ben, false), connect(t, board, ben, true, false), connect(t, board, { ...ben, id: "agent" })]) {
    denied.send({ t: "state", sending: true });
    denied.send(enable);
    denied.send({ t: "media", packet: video });
    a.send({ t: "media", packet: audio });
    assert.equal(denied.media().length, 0);
  }
  assert.equal(a.relays().length, 1);
  assert.equal(a.media().length, 0);
});

test("mute and camera flags gate the corresponding packets and malformed frames are dropped", (t) => {
  const board = grid();
  const a = connect(t, board);
  const b = connect(t, board, ben);
  a.send({ t: "relay", on: "yes" });
  assert.equal(b.relays().length, 0);
  a.send(enable);
  b.send(enable);
  a.send({ t: "media", packet: null });
  for (const bad of [{ kind: "text" }, { key: 1 }, { time: -1 }, { time: 0.1 }, { time: 2 ** 53 }, { data: 1 }, { data: "" }, { data: "a" }, { data: "a!!!" }, { data: "A".repeat(180004) }]) {
    a.send({ t: "media", packet: { ...video, ...bad } });
  }
  for (const muted of [true, false]) {
    a.send({ t: "state", sending: true, muted, camOff: !muted });
    a.send({ t: "media", packet: audio });
    a.send({ t: "media", packet: video });
  }
  assert.deepEqual(b.media().map((m) => m.packet), [video, audio]);
});

test("congested receivers miss frames independently and toggling cannot refill a sender's budget", (t) => {
  const board = grid();
  const a = connect(t, board);
  const b = connect(t, board, ben);
  const slow = connect(t, board);
  for (const peer of [a, b, slow]) peer.send(enable);
  slow.ws.bufferedAmount = 400_000;
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const big = { t: "media", packet: { ...video, data: "A".repeat(180000) } };
  a.send(big);
  a.send(big);
  a.send({ t: "relay", on: false });
  a.send(enable);
  a.send(big);
  assert.equal(b.media().length, 2);
  assert.equal(slow.media().length, 0);
  slow.ws.bufferedAmount = 0;
  t.mock.timers.tick(1001);
  for (let i = 0; i < 155; i++) a.send({ t: "media", packet: audio });
  assert.equal(slow.media().length, 150);
  assert.equal(b.media().length, 152);
});

test("a ChatForm room stays outside the relay even when placed on a grid", async (t) => {
  const { createChannel, personParty } = await import("../src/chat.ts");
  const board = createBoardRow("Review");
  const section = editBoard(board, "system", (doc) => appendSection(doc, "Sketches").id);
  const channel = createChannel(personParty(ada), { kind: "private", name: "review" });
  const { huddle } = startChannelHuddle(ada, channel.id, "start-review");
  const chat = connect(t, "chat", ada, true, true, huddle.id);
  placeChannelHuddle(ada, huddle.id, { board, section, requestId: "take-review" });
  const panel = connect(t, board, ada, true, true, huddle.id);
  chat.send(enable);
  panel.send(enable);
  panel.send({ t: "media", packet: video });
  assert.equal(chat.relays().length, 0);
  assert.equal(chat.media().length, 0);
  chat.ws.close();
  panel.ws.close();
  await new Promise((done) => setTimeout(done, 5));
});
