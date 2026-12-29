import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { appendSection, boardMaps, BOARD, GRID_PLACE, type HuddleWire, type PostedAgent, type SeatPresence } from "@foundation/protocol";
import { callsByName, workOptions } from "../src/meetingSeats.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-meeting-work-"));
process.env.FOUNDATION_AGENT_SCRIPT = "1";
process.env.FOUNDATION_SCRIPT_STEP_MS = "1";
const { upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards, editBoard, getBoard } = await import("../src/boards.ts");
const { attachHuddle, huddleForInvite, seatAgent } = await import("../src/huddles.ts");
const { all, run } = await import("../src/db.ts");
after(closeBoards);

const ada = upsertUser("ada@example.test", "Ada");
const kai = upsertUser("kai@example.test", "Kai");
const sage = { gridWork: true, helper: "Sage" };

function room(t: TestContext) {
  const board = createBoardRow("Team");
  const doc = getBoard(board).doc;
  const section = editBoard(board, "system", doc => appendSection(doc, "Live studio").id);
  const h = huddleForInvite(board, ada, { id: "pnl_" + section, name: "Weekly", sectionId: section, x: 0, y: 0, channel: "" });
  const connect = (user: typeof ada, send = true) => {
    const heard: HuddleWire[] = [];
    const socket = Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, send: (data: string) => heard.push(JSON.parse(data)) });
    attachHuddle(board, h.id, socket as never, user, send, true);
    const close = () => { socket.emit("close"); };
    t.after(close);
    return { heard, close, say: (text: string, source = "speech") => socket.emit("message", JSON.stringify({ t: "line", text, source })) };
  };
  const invite = (name: string, extra: Parameters<typeof seatAgent>[5], user = ada) =>
    seatAgent(user, board, h.id, name, false, extra).agents;
  const runs = () => all<{ crew_name: string; prompt: string; section_id: string; status: string }>(
    "select crew_name,prompt,section_id,status from agent_runs where board_id = ?", board);
  const post = (place: string, key = "claude") => editBoard(board, "system", d =>
    d.getMap<PostedAgent[]>(BOARD.agents).set(place, key ? [{ key, name: "Claude", alias: "Wren", id: "seat1",
      where: "cloud", by: ada.id, byName: ada.name, provider: "claude", service: "subscription", tools: true, at: Date.now() }] : []));
  return { board, section, connect, invite, runs, post, portal: h.id, ...boardMaps(doc) };
}

async function reply(heard: HuddleWire[]) {
  for (let n = 0; n < 500; n++) {
    const response = heard.find((msg) => msg.t === "agent-says");
    if (response?.t === "agent-says") return response;
    await wait(10);
  }
  assert.fail(JSON.stringify(heard.filter(m => m.t === "line")));
}

test("the invitation and direct address are distinct from mentions and ambient topics", () => {
  for (const name of ["@Sage, build it", "Hello, Sage add a note", "HEY SAGE! Hello"]) assert.ok(callsByName("Sage", name));
  for (const name of ["Sagebrush", "I said Sage, do it", "‘Sage, do it’", "we decided"]) assert.ok(!callsByName("Sage", name));
  for (const input of [{ gridWork: "true" }, { gridWork: true }, { gridWork: true, helper: "Piper" },
    { ...sage, topics: ["CAD"] }, { council: { place: "*", seatId: "fake" } }]) assert.throws(() => workOptions(input));
});

test("Sage changes the meeting section only on its inviting editor’s request, and leaves with them", async t => {
  const r = room(t);
  const host = r.connect(ada);
  const observer = r.connect(kai, false);
  assert.throws(() => r.invite("Sage", sage, kai), /Join/);
  const other = r.connect(kai);
  r.invite("Piper", { helper: "Piper" });
  assert.equal(r.invite("Sage", sage)[1].gridWork, true);
  const request = "Sage, make a note: Piper will confirm the dimensions.";
  other.say(request);
  observer.say(request);
  host.say("She said Sage, make a note: check volume.");
  host.say(request);
  assert.match((await reply(host.heard)).text, /added the note in .*Live studio/);
  assert.deepEqual([...r.objects.values()].filter(o => o.kind === "note").map(o => o.sectionId), [r.section]);
  assert.equal(r.runs().length, 0);
  host.close();
  const seats = other.heard.findLast(m => m.t === "agents");
  assert.deepEqual(seats?.t === "agents" && seats.agents.map(s => s.name), ["Piper"]);
});

test("a public Council seat is resolved on this section and checked again before dispatch", async t => {
  const r = room(t);
  const host = r.connect(ada);
  const opts = (place: string) => ({ gridWork: true, council: { place, seatId: "seat1" } });
  r.post("elsewhere");
  assert.throws(() => r.invite("Wren", opts("elsewhere")), /Council/);
  assert.throws(() => r.invite("Wren", opts(GRID_PLACE)), /Council/);
  r.post(r.section, "t3:test");
  assert.throws(() => r.invite("Wren", opts(r.section)), /thread/);
  r.post(r.section);
  assert.throws(() => r.invite("Impostor", opts(r.section)), /Council/);
  assert.deepEqual(r.invite("Wren", opts(r.section))[0].council, opts(r.section).council);
  r.post(r.section, "");
  host.say("Wren, build a parts table.");
  await wait(25);
  assert.equal(r.runs().length, 0);
  assert.deepEqual(host.heard.findLast(m => m.t === "agents"), { t: "agents", agents: [] });
  run("insert into grid_meetings(board,portal,draft) values(?,?,?)", r.board, r.portal, JSON.stringify({ private: true, organizerId: ada.id }));
  assert.throws(() => r.invite("Sage", sage), /open Grid/);
});

for (const name of ["Sage", "Wren"]) test(name + " can run the actual board tools, with an attributed cursor and a spoken update", async t => {
  const r = room(t);
  const host = r.connect(ada);
  r.post(GRID_PLACE);
  r.invite(name, name === "Sage" ? sage : { gridWork: true, council: { place: GRID_PLACE, seatId: "seat1" } });
  host.say("An unrelated conversation.");
  host.say(name + ', make a section called "Parts review" with a table of parts.', "typed");
  const result = await reply(host.heard);
  assert.equal(result.name, name);
  assert.match(result.text, /Parts review/);
  assert.ok([...r.sections.values()].some(s => s.name === "Parts review"));
  const [task] = r.runs();
  assert.equal(task.section_id, r.section);
  assert.equal(task.crew_name, name);
  assert.doesNotMatch(task.prompt, /unrelated/);
});

type Aw = { user?: { name: string }; seat?: SeatPresence; crew?: { huddleSeat?: string; hue: number } };
const presences = (board: string) => [...getBoard(board).awareness.getStates().values()] as Aw[];
const seatsOn = (board: string) => presences(board).flatMap((s) => (s.seat ? [s.seat] : []));

test("a seated agent is on the grid while it sits, a run it starts carries its seat, and it leaves with the huddle", async t => {
  const r = room(t);
  const host = r.connect(ada);
  r.post(GRID_PLACE);
  r.invite("Wren", { gridWork: true, council: { place: GRID_PLACE, seatId: "seat1" } });
  const [seat] = seatsOn(r.board);
  assert.deepEqual({ huddle: seat.huddle, look: seat.look, by: seat.by }, { huddle: r.portal, look: "listening", by: "Ada" });
  const looks = new Set<string>();
  const runs = new Set<string>();
  getBoard(r.board).awareness.on("change", () => {
    for (const s of seatsOn(r.board)) looks.add(s.look);
    for (const s of presences(r.board)) if (s.crew) runs.add(`${s.crew.huddleSeat} ${s.crew.hue}`);
  });
  host.say('Wren, make a section called "Parts" with a table of parts.', "typed");
  await reply(host.heard);
  assert.ok(looks.has("thinking") && looks.has("answering"));
  assert.deepEqual([...runs], [`${seat.id} ${seat.hue}`], "the run and the seat are one agent, in one colour");
  seatAgent(ada, r.board, r.portal, "Wren", true);
  assert.equal(seatsOn(r.board).length, 0, "let go");
  r.invite("Sage", sage);
  assert.equal(seatsOn(r.board).length, 1);
  host.close();
  assert.equal(seatsOn(r.board).length, 0, "the huddle ended");
});

test("a private or team-only meeting's seats are never on the grid", t => {
  const r = room(t);
  r.connect(ada);
  run("insert into grid_meetings(board,portal,draft) values(?,?,?)", r.board, r.portal, JSON.stringify({ private: true, organizerId: ada.id }));
  r.invite("Piper", { helper: "Piper" });
  assert.equal(seatsOn(r.board).length, 0);
  const team = room(t);
  team.connect(ada);
  const panel = team.objects.get(team.portal)!;
  team.objects.set(team.portal, { ...panel, meeting: { startsAt: 1, durationMinutes: 30, teamSection: true } } as typeof panel);
  team.invite("Piper", { helper: "Piper" });
  assert.equal(seatsOn(team.board).length, 0);
});
