/**
 * The grid's marks (timeline.ts marksFor, `GET /api/boards/:id/marks`): what agents read, changed and made, derived
 * from the timeline's agent.tool events for each reader. Reading never writes a board; a members-only grid is 404 to
 * anyone else and a viewer reads; a run that read beyond the grid leaves no mark for others, its earlier steps
 * included, in an open window too and after a restart, while its asker keeps them; no model words travel in a mark;
 * nothing posts one; a malformed row costs its own mark. leave_note: a viewer is refused, a request_id replays on its
 * board, and its author is the run's seat whatever the request says.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import type { NoteDoc, ObjectDoc, TrailMarks, TimelineSlice } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-trailmarks-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_CREW_TRAVEL_MS = "0";
process.env.FOUNDATION_TIMELINE_BURST_MS = "40";
process.env.FOUNDATION_TIMELINE_READ_MS = "200";
process.env.FOUNDATION_TIMELINE_NUDGE_MS = "20";

const { run, all } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { Router, HttpError, json } = await import("../src/http.ts");
const timeline = await import("../src/timeline.ts");
const { runTool, toolByName, goingBy } = await import("../src/tools.ts");
const { joinCrew, _resetCrew } = await import("../src/crew.ts");
const { setMember } = await import("../src/members.ts");
const { attachConnection, closeBoards, createBoardRow, editBoard, getBoard, onBoardUpdate } = await import("../src/boards.ts");
const { boardMaps, appendSection, uid } = await import("@foundation/protocol");

timeline.startTimeline();

const boss = auth.upsertUser("boss@formindustries.com", "Boss Person");
const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = auth.upsertUser("kai@formindustries.com", "Kai Moreno");
const vic = auth.upsertUser("vic@formindustries.com", "Vic Viewer");
for (const u of [ada, kai]) run("update users set role = 'member' where id = ?", u.id);
run("update users set role = 'viewer' where id = ?", vic.id);
const cookieOf = (userId: string) => `foundation_session=${auth.createSession(userId)}`;
const C = { boss: cookieOf(boss.id), ada: cookieOf(ada.id), kai: cookieOf(kai.id), vic: cookieOf(vic.id) };

let server: Server;
let base = "";
const r = new Router();
timeline.timelineRoutes(r);
before(async () => {
  server = createServer(async (rawReq, res) => {
    const req = rawReq as Parameters<Parameters<typeof r.get>[1]>[0];
    const url = new URL(req.url ?? "/", "http://local");
    req.query = url.searchParams;
    try {
      const m = r.match(req.method ?? "GET", url.pathname);
      if (!m) throw new HttpError(404, "not found");
      req.params = m.params;
      const out = await m.handler(req, res);
      if (!res.headersSent && out !== undefined) json(res, out);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) json(res, { error: (e as Error).message }, status);
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  _resetCrew();
  server?.closeAllConnections();
  server?.close();
  closeBoards();
});

async function api<T>(cookie: string, method: string, path: string) {
  const res = await fetch(`http://${base}${path}`, { method, headers: { cookie } });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* not json */
  }
  return { status: res.status, body: body as T, text };
}
const marks = async (cookie: string, board: string) => {
  const res = await api<TrailMarks>(cookie, "GET", `/api/boards/${board}/marks`);
  assert.equal(res.status, 200, res.text);
  return res.body;
};
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const note = (sectionId: string, name: string): ObjectDoc => ({ id: uid("note"), kind: "note", sectionId, name, x: 0, y: 0, float: false, bornAt: Date.now(), w: 320, h: 200 }) as ObjectDoc;

/** a grid with one section and two cards (members-only when `members` is given) */
function grid(name: string, members?: Array<{ id: string; role: "owner" | "editor" | "viewer" }>) {
  const id = createBoardRow(name);
  const sec = editBoard(id, "system", (doc) => appendSection(doc, "Plans"));
  const brief = note(sec.id, "Brief");
  const plan = note(sec.id, "Plan");
  editBoard(id, "system", (doc) => {
    boardMaps(doc).objects.set(brief.id, brief);
    boardMaps(doc).objects.set(plan.id, plan);
  });
  for (const m of members ?? []) setMember(id, m.id, m.role);
  return { id, section: sec.id, brief: brief.id, plan: plan.id };
}

/** an agent's run on a grid, as agent.ts starts one: a crew member and its span */
function runOn(board: string, user: { id: string; name: string }, runId: string) {
  const m = joinCrew({ boardId: board, userId: user.id, userName: user.name, runId, task: "look after the plan" });
  timeline.runStarted({ board, runId, agent: { id: m.id, name: m.name }, user });
  return { m, ctx: { boardId: board, actor: m.name, userId: user.id, crew: m.id } };
}

/** a window on the grid: counts the server's "something new" (message type 2) */
function windowOn(board: string, user: { id: string }) {
  let heard = 0;
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1,
    binaryType: "",
    send(data: Uint8Array) {
      if (data[0] === 2) heard++;
    },
    close() {},
  });
  attachConnection(board, ws as never, false, user.id);
  return { heard: () => heard, leave: () => ws.emit("close") };
}

test("a run's read, write and made: one mark each, in the agent's colour, for anyone who can see the grid; nothing of the model's words", async () => {
  const g = grid("Marks grid");
  const { m, ctx } = runOn(g.id, ada, "run_marks1");
  await runTool(ctx, "read_card", { id: g.brief });
  await runTool(ctx, "update_card", { id: g.plan, markdown: "A secret phrase the model wrote" });
  const made = (await runTool(ctx, "add_note", { section: g.section, title: "Follow-ups", markdown: "more words of the model" })) as { id: string };
  for (const who of [C.ada, C.kai, C.vic]) {
    const s = await marks(who, g.id);
    const byCard = Object.fromEntries(s.marks.map((x) => [`${x.card}:${x.act}`, x]));
    assert.ok(byCard[`${g.brief}:read`], "the card it read");
    assert.ok(byCard[`${g.plan}:write`], "the card it changed");
    assert.ok(byCard[`${made.id}:made`], "the card it made");
    for (const x of s.marks) {
      assert.equal(x.agent, m.name);
      assert.equal(x.crew, m.hue);
      assert.equal(x.run, m.id);
      assert.equal(x.section, g.section);
    }
    assert.equal(byCard[`${g.plan}:write`].what, "changed a card", "what changed, in the timeline's own words");
    assert.equal(Boolean(byCard[`${g.plan}:write`].mine), who === C.ada, "only its asker is told it's theirs");
    assert.doesNotMatch(JSON.stringify(s), /secret phrase|words of the model|Follow-ups/, "no words of the model's, nor a card's");
    for (const x of s.marks) for (const k of Object.keys(x)) assert.ok(["card", "section", "agent", "crew", "act", "at", "run", "mine", "what"].includes(k), `a mark carries no ${k}`);
  }
  // the newest per (card, agent, act): a second change of the plan is one mark, later
  const before = (await marks(C.kai, g.id)).marks.find((x) => x.card === g.plan && x.act === "write")!.at;
  await sleep(5);
  await runTool(ctx, "update_card", { id: g.plan, name: "Plan, checked" });
  const again = (await marks(C.kai, g.id)).marks.filter((x) => x.card === g.plan && x.act === "write");
  assert.equal(again.length, 1);
  assert.ok(again[0].at > before);
});

test("reads one agent makes in a stretch are one timeline event, and every card they named is marked at once", async () => {
  const g = grid("Many reads");
  const { ctx } = runOn(g.id, ada, "run_reads");
  await runTool(ctx, "read_card", { id: g.brief });
  await runTool(ctx, "read_card", { id: g.plan });
  const s = await marks(C.kai, g.id);
  assert.deepEqual(s.marks.filter((x) => x.act === "read").map((x) => x.card).sort(), [g.brief, g.plan].sort(), "both, before the stretch closes");
  timeline.flushTimeline();
  const tl = (await api<TimelineSlice>(C.kai, "GET", `/api/boards/${g.id}/timeline?from=0&to=${Date.now() + 1000}`)).body;
  const reads = tl.events.filter((e) => e.kind === "agent.tool" && e.data?.tool === "read_card");
  assert.equal(reads.length, 1);
  assert.equal(reads[0].data?.n, 2);
  assert.ok(!JSON.stringify(reads[0]).includes("_cards"), "the server's own keys never leave it");
});

test("reading marks writes nothing to any board; a members-only grid is 404 to anyone else; a viewer reads; nobody can post one", async () => {
  const g = grid("Members only", [{ id: ada.id, role: "owner" }]);
  const { ctx } = runOn(g.id, ada, "run_members");
  await runTool(ctx, "update_card", { id: g.plan, name: "Plan 2" });
  timeline.flushTimeline();
  const sv = Y.encodeStateVector(getBoard(g.id).doc);
  let writes = 0;
  const off = onBoardUpdate(() => writes++);
  assert.equal((await marks(C.ada, g.id)).marks.length, 1);
  assert.equal((await api(C.kai, "GET", `/api/boards/${g.id}/marks`)).status, 404, "a non-member");
  assert.equal((await api(C.kai, "GET", `/api/boards/no-such-grid/marks`)).status, 404);
  off();
  assert.equal(writes, 0);
  assert.deepEqual(Y.encodeStateVector(getBoard(g.id).doc), sv, "the board's state vector is unchanged");
  const open = grid("Open grid");
  assert.equal((await api(C.vic, "GET", `/api/boards/${open.id}/marks`)).status, 200, "a viewer reads");
  // derived only: no route takes one, and no tool makes one
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal((await api(C.ada, method, `/api/boards/${g.id}/marks`)).status, 404, method);
  for (const name of ["add_mark", "mark_card", "set_mark", "trail_mark"]) assert.equal(toolByName(name), undefined);
});

test("a run that reads beyond the grid: its marks, earlier ones included, leave everyone but its asker, in an open window too, and stay gone after a restart", async () => {
  const g = grid("Private run");
  const { m, ctx } = runOn(g.id, ada, "run_private");
  await runTool(ctx, "update_card", { id: g.plan, name: "Plan, before" });
  assert.equal((await marks(C.kai, g.id)).marks.filter((x) => x.run === m.id).length, 1, "Kai sees the mark");
  const kaiWindow = windowOn(g.id, kai);
  await sleep(60);
  const heardBefore = kaiWindow.heard();
  // the run reads Ada's own conversations: it has read beyond the grid
  await runTool(ctx, "chat_channels", { limit: 5 });
  assert.ok(m.private);
  await runTool(ctx, "update_card", { id: g.brief, name: "Brief, after" });
  await sleep(80);
  assert.ok(kaiWindow.heard() > heardBefore, "Kai's open window is told to read again");
  assert.equal((await marks(C.kai, g.id)).marks.filter((x) => x.run === m.id).length, 0, "Kai's next read has no mark of that run, the earlier one included");
  assert.deepEqual((await marks(C.ada, g.id)).marks.filter((x) => x.run === m.id).map((x) => x.card).sort(), [g.brief, g.plan].sort(), "Ada keeps both");
  // the timeline's line names no card for Kai either
  timeline.flushTimeline();
  const tl = (await api<TimelineSlice>(C.kai, "GET", `/api/boards/${g.id}/timeline?from=0&to=${Date.now() + 1000}`)).body;
  assert.ok(tl.events.filter((e) => e.kind === "agent.tool" && e.actor.id === m.id).every((e) => !e.object));
  // a restart: the crew and the board leave memory; the run's own fact is kept with its span
  kaiWindow.leave();
  _resetCrew();
  closeBoards();
  assert.equal((await marks(C.kai, g.id)).marks.filter((x) => x.run === m.id).length, 0, "still none for Kai");
  assert.equal((await marks(C.ada, g.id)).marks.filter((x) => x.run === m.id).length, 2, "still Ada's");
});

test("a run that read beyond the grid, on another's timeline: each step is only reading or changing the grid, in its section; no tool, no card, no step words; its asker keeps them", async () => {
  const g = grid("Private steps");
  const { m, ctx } = runOn(g.id, ada, "run_private_steps");
  await runTool(ctx, "update_card", { id: g.plan, name: "Plan, renamed" });
  await runTool(ctx, "chat_channels", { limit: 5 });
  await runTool(ctx, "read_card", { id: g.brief });
  timeline.flushTimeline();
  const steps = async (c: string) => (await api<TimelineSlice>(c, "GET", `/api/boards/${g.id}/timeline?from=0&to=${Date.now() + 1000}`)).body.events.filter((e) => (e.kind === "agent.tool" || e.kind === "agent.code") && e.actor.id === m.id);
  const adas = await steps(C.ada);
  const kais = await steps(C.kai);
  assert.equal(kais.length, adas.length, "the steps are there for Kai too, as many");
  assert.ok(adas.some((e) => e.data?.tool === "update_card" && e.object === g.plan), "Ada keeps the step, its tool and its card");
  for (const e of kais) {
    assert.ok(e.text === "reading" || e.text === "changing the grid", e.text);
    assert.equal(e.object, undefined);
    assert.equal(e.data?.tool, undefined);
    for (const word of ["update_card", "chat_channels", "read_card", ...adas.map((a) => a.text)]) assert.ok(!JSON.stringify(e).includes(word), `${word} isn't in Kai's step`);
  }
  assert.ok(kais.some((e) => e.text === "changing the grid" && e.section === g.section), "the section it stood in stays");
  assert.ok(kais.some((e) => e.text === "reading"));
});

test("a malformed row costs its own mark, never the list", async () => {
  const g = grid("Bad rows");
  const { ctx } = runOn(g.id, ada, "run_bad");
  await runTool(ctx, "update_card", { id: g.plan, name: "Plan 3" });
  const ins = (data: string | null, object: string | null) =>
    run(
      "insert into timeline_events (id, board_id, section_id, at, kind, actor_kind, actor_id, actor_name, object_id, text, data_json) values (?, ?, ?, ?, 'agent.tool', 'agent', 'crew_bad', 'Bad', ?, 'x', ?)",
      uid("tle"),
      g.id,
      g.section,
      Date.now(),
      object,
      data,
    );
  ins("{not json", g.brief);
  ins(JSON.stringify({ _act: "read", _cards: [[42, "x"], null, "str"] }), null);
  ins(JSON.stringify({ _act: "erase" }), g.brief);
  ins(JSON.stringify({ _act: "write", _hue: "red" }), g.brief);
  const s = await marks(C.kai, g.id);
  assert.ok(s.marks.some((x) => x.card === g.plan && x.act === "write"), "the good mark is there");
  const bad = s.marks.filter((x) => x.agent === "Bad");
  assert.deepEqual(bad.map((x) => x.act), ["write"], "only the row that could be read");
  assert.ok(bad[0].crew >= 0 && bad[0].crew < 6);
});

test("leave_note: a margin note on the card, its author the run's seat whatever the request says; a viewer is refused; a request_id replays on its board", async () => {
  const g = grid("Margin");
  const { m, ctx } = runOn(g.id, ada, "run_note");
  const a = (await runTool({ ...ctx, actor: "Mallory" }, "leave_note", { card: g.plan, text: "Changed the dates to match the brief.", request_id: "n1", by: "Mallory", createdBy: "Mallory" } as never)) as { id: string };
  const b = (await runTool(ctx, "leave_note", { card: g.plan, text: "Changed the dates to match the brief.", request_id: "n1" })) as { id: string };
  assert.equal(a.id, b.id, "the same request_id: the first call's note");
  const notes = [...boardMaps(getBoard(g.id).doc).objects.values()].filter((o) => o.kind === "note" && (o as NoteDoc).about === g.plan) as NoteDoc[];
  assert.equal(notes.length, 1);
  assert.equal(notes[0].createdBy, m.name, "the run's seat, never a name in the request");
  // an agent's own session that goes by a name (`?as=`) signs with it, as its cards do; a run's seat still wins over it
  const gw = grid("Margin as");
  const runW = runOn(gw.id, ada, "run_note_as");
  const asWren = (await runTool(goingBy({ boardId: gw.id, actor: "Ada's agent", userId: ada.id }, "Wren"), "leave_note", { card: gw.plan, text: "Signed.", request_id: "n9" })) as { id: string };
  assert.equal((boardMaps(getBoard(gw.id).doc).objects.get(asWren.id) as NoteDoc).createdBy, "Wren");
  const seat = (await runTool(goingBy(runW.ctx, "Wren"), "leave_note", { card: gw.plan, text: "Seat.", request_id: "n10" })) as { id: string };
  assert.equal((boardMaps(getBoard(gw.id).doc).objects.get(seat.id) as NoteDoc).createdBy, runW.m.name);
  assert.equal(notes[0].sectionId, g.section);
  // the same request_id on another grid is another call
  const g2 = grid("Margin two");
  const run2 = runOn(g2.id, ada, "run_note2");
  const c = (await runTool(run2.ctx, "leave_note", { card: g2.plan, text: "Another grid.", request_id: "n1" })) as { id: string };
  assert.notEqual(c.id, a.id);
  assert.ok(boardMaps(getBoard(g2.id).doc).objects.has(c.id));
  // standing open beside the card (marginnotes.ts): the side and the place it points at are kept, and said to a reader
  const gb = grid("Margin beside");
  const runB = runOn(gb.id, ada, "run_note_beside");
  const leave = async (id: string, more: object) => (await runTool(runB.ctx, "leave_note", { card: gb.plan, text: "Beside.", request_id: id, ...more } as never)) as { id: string; beside?: string };
  const doc = (id: string) => boardMaps(getBoard(gb.id).doc).objects.get(id) as NoteDoc;
  const left = await leave("b1", { side: "left", at: { x: 0.25, y: 0.5 } });
  assert.deepEqual([left.beside, doc(left.id).beside, doc(left.id).at], ["left", "left", { x: 0.25, y: 0.5 }]);
  assert.equal(doc((await leave("b2", { beside: true })).id).beside, "auto");
  assert.equal(doc((await leave("b3", {})).id).beside, undefined, "in the pill unless it is asked");
  assert.equal(doc((await leave("b4", { beside: false, side: "left" })).id).beside, undefined);
  assert.equal(doc(left.id).createdBy, runB.m.name);
  await assert.rejects(leave("b5", { side: "middle" }), /invalid input/);
  await assert.rejects(leave("b6", { at: { x: 3, y: 0 } }), /invalid input/);
  const read = JSON.stringify(await runTool(runB.ctx, "read_board", {} as never));
  assert.match(read, /standing open beside it \(left\), pointing at 0\.25, 0\.5/);
  await assert.rejects(runTool({ boardId: gb.id, actor: "Vic's agent", userId: vic.id }, "leave_note", { card: gb.plan, text: "hi", side: "left", request_id: "b7" }), /View only/);
  // too long, or about no card
  await assert.rejects(runTool(ctx, "leave_note", { card: g.plan, text: "x".repeat(281), request_id: "n2" }), /invalid input/);
  await assert.rejects(runTool(ctx, "leave_note", { card: "note_nope", text: "x", request_id: "n3" }), /No card/);
  // a viewer
  await assert.rejects(runTool({ boardId: g.id, actor: "Vic's agent", userId: vic.id }, "leave_note", { card: g.plan, text: "hi", request_id: "n4" }), /View only/);
  // on the timeline, as the agent's step
  timeline.flushTimeline();
  const tl = (await api<TimelineSlice>(C.kai, "GET", `/api/boards/${g.id}/timeline?from=0&to=${Date.now() + 1000}`)).body;
  assert.equal(tl.events.filter((e) => e.kind === "agent.tool" && e.data?.tool === "leave_note" && e.data?.ok).length, 1, "once, the replay recording nothing new");
  assert.ok(all("select 1 from audit_log where action = 'leave_note'").length >= 2, "audited");
});
