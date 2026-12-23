/**
 * An outside agent's own seat (guestseats.ts), and the grid laid as columns (columntools.ts).
 * - Two agents on one person's token are two presences, told apart; without a seat they are neither.
 * - Who did a thing stays the session's: "<person>'s agent", the name it goes by a claim beside it, on the cards it
 *   makes and everything it does; the audit log knows it as the token it came on.
 * - A seat grants nothing: no paid helper, no person's camera, no writing as a viewer.
 * - It can't pass for a person or for an agent already here, and it leaves by itself when its agent goes quiet.
 * - What it says aloud is kept where it stood, and stops being anyone else's once it has read beyond the grid.
 * - size_card and set_cells change what they name and nothing else, within a person's own bounds.
 * - A file placed in a section by name goes there, or nowhere: never to the first section instead.
 * - lay_columns names every section or changes nothing, and loses no card.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));
process.env.FOUNDATION_CREW_TRAVEL_MS = "0";

const { all, run } = await import("../src/db.ts");
const { upsertUser } = await import("../src/auth.ts");
const { userById } = await import("../src/replay.ts");
const { runTool, httpToolCtx, goingBy } = await import("../src/tools.ts");
const { _emptySeats } = await import("../src/guestseats.ts");
const { crewOn, markPrivate, _resetCrew } = await import("../src/crew.ts");
const { flushTimeline, marksFor, startTimeline, timelineFor } = await import("../src/timeline.ts");
const { storeFile } = await import("../src/files.ts");
const { closeBoards, createBoardRow, getBoard } = await import("../src/boards.ts");
const { boardMaps, placedOf, readTracks, tableCellsOf } = await import("@foundation/protocol");

after(() => {
  _emptySeats();
  _resetCrew();
  closeBoards();
});

startTimeline();
const mira = upsertUser("mira@formindustries.com", "Mira Sol");
const kai = upsertUser("kai@formindustries.com", "Kai");
const vic = upsertUser("vic@formindustries.com", "Vic");
run("update users set role = 'viewer' where id = ?", vic.id);

const as = (board: string, name: string, user = mira) => goingBy(httpToolCtx(board, user, false), name);
const slice = (board: string, reader = mira) => {
  flushTimeline();
  return timelineFor(userById(reader.id)!, board, { from: Date.now() - 60_000, to: Date.now() + 1000 }).events;
};

test("two agents on one token are two seats, and everything each does says which", async () => {
  const b = createBoardRow("Seats");
  await runTool(as(b, "Ada"), "take_seat", { task: "lay the brief", steps: [{ text: "write it", status: "active" }] });
  await runTool(as(b, "Euler"), "take_seat", { task: "make the table" });
  assert.deepEqual(crewOn(b).map((m) => m.name).sort(), ["Ada", "Euler"]);
  assert.notEqual(crewOn(b)[0].hue, crewOn(b)[1].hue);
  const note = (await runTool(as(b, "Ada"), "add_note", { section: "Brief", title: "Why", markdown: "Because." })) as { id: string };
  const table = (await runTool(as(b, "Euler"), "add_table", { section: "Parts", name: "Parts", columns: ["Part"], rows: [["Rotor"]] })) as { id: string };
  const objects = boardMaps(getBoard(b).doc).objects;
  assert.equal(objects.get(note.id)!.createdBy, "Ada");
  assert.equal(objects.get(table.id)!.createdBy, "Euler");
  assert.equal(placedOf(getBoard(b).doc, note.id) ?? null, null, "never stamped as a person");

  const events = slice(b);
  const added = events.filter((e) => e.kind === "card.add");
  assert.deepEqual(added.map((e) => [e.object, e.data?.as, e.data?.claimed]), [[note.id, "Ada", true], [table.id, "Euler", true]]);
  for (const e of events.filter((e) => e.actor.kind === "agent")) {
    assert.equal(e.actor.name, "Mira Sol's agent", "the name is the session's");
    assert.equal(e.actor.for, "Mira Sol");
  }
  const stays = events.filter((e) => e.kind === "agent.run");
  assert.deepEqual(stays.map((e) => e.data?.as).sort(), ["Ada", "Euler"]);
  assert.equal(new Set(stays.map((e) => e.actor.id)).size, 2);
  // the audit log knows the token, not the seat
  const rows = all<{ actor_id: string }>("select actor_id from audit_log where board_id = ? and action = 'add_note'", b);
  assert.deepEqual([...new Set(rows.map((r) => r.actor_id))], [`agent:${mira.id}`]);
  await runTool(as(b, "Ada"), "leave_seat", {});
  assert.ok(slice(b).find((e) => e.kind === "agent.run" && e.data?.as === "Ada")!.end, "its stay is closed");
});

test("a seat grants nothing: no paid helper, no person's view; a viewer's agent and a person take none", async () => {
  const b = createBoardRow("Gates");
  await runTool(as(b, "Ada"), "take_seat", { task: "try things" });
  await assert.rejects(() => runTool(as(b, "Ada"), "call_in_help", { task: "do half of this for me" }), /paid run/);
  await runTool(as(b, "Ada"), "add_note", { section: "S", title: "n", markdown: "n" });
  assert.match(String(await runTool(as(b, "Ada"), "bring_view", { target: "S" })), /only Foundation's own agents/);
  assert.equal(crewOn(b)[0].state.crew.guide, null);
  await assert.rejects(() => runTool(as(b, "Vera", vic), "take_seat", { task: "look around" }), /View only/);
  await assert.rejects(() => runTool(httpToolCtx(b, mira, true), "take_seat", { task: "sit down" }), /already on the grid/);
  await assert.rejects(() => runTool(httpToolCtx(b, mira, false), "take_seat", { task: "sit down" }), /as=<name>/);
});

test("a seat can't pass for a person, or for an agent already here; another person's token has no use of it", async () => {
  const b = createBoardRow("Names");
  await assert.rejects(() => runTool(as(b, "Kai"), "take_seat", { task: "be Kai" }), /is a person here/);
  await runTool(as(b, "Ada"), "take_seat", { task: "work" });
  await assert.rejects(() => runTool(as(b, "ada", kai), "take_seat", { task: "work too" }), /already on this grid/);
  assert.equal(((await runTool(as(b, "Ada"), "take_seat", { task: "again" })) as { already?: boolean }).already, true);
  await assert.rejects(() => runTool(as(b, "Ada", kai), "say", { text: "I am Mira's agent" }), /Take a seat first/);
});

test("a quiet seat empties itself", async () => {
  process.env.FOUNDATION_GUEST_IDLE_MS = "40";
  try {
    const b = createBoardRow("Quiet");
    await runTool(as(b, "Ada"), "take_seat", { task: "doze off" });
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(slice(b).find((e) => e.kind === "agent.run")!.end);
    await assert.rejects(() => runTool(as(b, "Ada"), "say", { text: "still here?" }), /Take a seat first/);
  } finally {
    delete process.env.FOUNDATION_GUEST_IDLE_MS;
  }
});

test("what it says is kept where it stood, until it has read beyond the grid", async () => {
  const b = createBoardRow("Said");
  await runTool(as(b, "Ada"), "take_seat", { task: "explain" });
  const n = (await runTool(as(b, "Ada"), "add_note", { section: "Brief", title: "Totals", markdown: "3" })) as { id: string };
  assert.equal(await runTool(as(b, "Ada"), "say", { text: "Totals count signed orders only.", about: n.id }), "said");
  assert.equal(crewOn(b)[0].state.crew.thought, "Totals count signed orders only.");
  assert.equal(crewOn(b)[0].state.crew.doing, "Totals count signed orders only.", "the words are under its cursor");
  const said = slice(b, kai).find((e) => e.kind === "agent.say")!;
  assert.deepEqual([said.text, said.object, said.data?.as], ["Totals count signed orders only.", n.id, "Ada"]);
  assert.equal(said.section, boardMaps(getBoard(b).doc).objects.get(n.id)!.sectionId);
  markPrivate(crewOn(b)[0]);
  assert.match(String(await runTool(as(b, "Ada"), "say", { text: "a thing from a private channel" })), /not said/);
  const others = slice(b, kai).filter((e) => e.kind === "agent.say");
  assert.deepEqual(others.map((e) => [e.text, e.object]), [["said something about its work", undefined]]);
  assert.equal(slice(b).find((e) => e.kind === "agent.say")!.text, "Totals count signed orders only.", "its person still reads it");
});

test("lay_columns lays, makes, spans and lays again without losing a card", async () => {
  const b = createBoardRow("Columns");
  const n = (await runTool(as(b, "Ada"), "add_note", { section: "Revenue", title: "n", markdown: "n" })) as { id: string };
  const doc = getBoard(b).doc;
  const rev = boardMaps(doc).objects.get(n.id)!.sectionId;
  const before = JSON.stringify([...boardMaps(doc).sections.entries()]);
  await assert.rejects(() => runTool(as(b, "Ada"), "lay_columns", { columns: [{ sections: [{ name: "Costs" }] }] }), /“Revenue”/);
  assert.equal(JSON.stringify([...boardMaps(doc).sections.entries()]), before, "refused whole");
  await assert.rejects(() => runTool(as(b, "Ada"), "lay_columns", { columns: [{ sections: [{ name: "Revenue" }, { name: "revenue" }] }] }), /twice/);
  const others = [...boardMaps(doc).sections.values()].filter((s) => s.id !== rev).map((s) => ({ name: s.id }));
  await runTool(as(b, "Ada"), "lay_columns", { columns: [{ width: 1800, sections: [...others, { name: "Costs" }, { name: "Revenue", rows: 2 }] }, { sections: [{ name: "Plants" }] }], row_heights: [600] });
  const s = Object.fromEntries([...boardMaps(doc).sections.values()].map((x) => [x.name, x]));
  const at = others.length;
  assert.deepEqual([s.Costs.r0, s.Revenue.r0, s.Revenue.r1, s.Plants.c0, s.Plants.r0], [at, at + 1, at + 2, 1, 0]);
  assert.equal(s.Revenue.id, rev);
  assert.equal(boardMaps(doc).objects.get(n.id)!.sectionId, rev);
  assert.deepEqual(readTracks(doc).cols, [1800, 1560]);
  assert.deepEqual(readTracks(doc).rows, [600, ...Array(at + 2).fill(1160)]);
});

test("size_card and set_cells change what they name and nothing else", async () => {
  const b = createBoardRow("Shapes");
  const me = as(b, "Ada");
  const t = (await runTool(me, "add_table", { section: "S", name: "Costs", columns: ["Part", "Cost"], rows: [["Rotor", 4], ["Shaft", 2]] })) as { id: string };
  const n = (await runTool(me, "add_note", { section: "S", title: "n", markdown: "n" })) as { id: string };
  const doc = getBoard(b).doc;
  await runTool(me, "set_cells", { table: t.id, cells: { B2: 5, B9: "=SUM(B2:B3)", A3: null } });
  const cells = tableCellsOf(doc, t.id);
  assert.deepEqual([cells["0,0"], cells["1,1"], cells["1,2"], cells["0,2"], cells["1,8"]], ["Part", "5", "2", undefined, "=SUM(B2:B3)"]);
  assert.equal((boardMaps(doc).objects.get(t.id) as { rows: number }).rows, 9);
  await assert.rejects(() => runTool(me, "set_cells", { table: t.id, cells: { "3B": 1 } }), /isn't a cell/);
  await assert.rejects(() => runTool(me, "set_cells", { table: n.id, cells: { A1: 1 } }), /isn't a table/);
  await runTool(me, "size_card", { id: t.id, column_widths: [260, null] });
  await runTool(me, "size_card", { id: n.id, w: 800, h: 420 });
  assert.deepEqual((boardMaps(doc).objects.get(t.id) as { colWidths: unknown }).colWidths, [260, null]);
  assert.deepEqual([(boardMaps(doc).objects.get(n.id) as { w: number }).w, (boardMaps(doc).objects.get(n.id) as { h: number }).h], [800, 420]);
  await runTool(me, "size_card", { id: n.id, cell: { c: 4, r: 2 } });
  assert.deepEqual((boardMaps(doc).objects.get(n.id) as { cell: unknown }).cell, { c: 4, r: 2 });
  await assert.rejects(() => runTool(me, "size_card", { id: t.id, w: 900 }), /as large as its cells/);
  await assert.rejects(() => runTool(as(b, "Vera", vic), "set_cells", { table: t.id, cells: { A1: "x" } }), /View only/);
});

test("a file placed in a section by its name goes there, or nowhere", async () => {
  const b = createBoardRow("Files");
  const me = as(b, "Ada");
  await runTool(me, "add_section", { name: "First" });
  const want = (await runTool(me, "add_section", { name: "Pictures" })) as { id: string };
  await runTool(me, "take_seat", { task: "Put the drawings up", section: "Pictures", steps: ["Find them", { text: "Place them", status: "active" }] });
  const f = await storeFile(Buffer.from("solid s\nendsolid s\n"), { name: "s.stl", mime: "model/stl", boardId: b, userId: mira.id });
  const out = (await runTool(me, "place_file", { file: f.id, section: "pictures" })) as { id: string; section: string };
  assert.equal(out.section, want.id);
  assert.equal(boardMaps(getBoard(b).doc).objects.get(out.id)?.createdBy, "Ada");
  flushTimeline();
  assert.deepEqual([...new Set(marksFor(userById(mira.id)!, b).marks.map((m) => m.agent))], ["Ada (Mira Sol's agent)"], "its mark says its name and whose agent it is");
  const before = boardMaps(getBoard(b).doc).objects.size;
  await assert.rejects(() => runTool(me, "place_file", { file: f.id, section: "Drawings" }), (e: Error & { status?: number }) => e.status === 404);
  assert.equal(boardMaps(getBoard(b).doc).objects.size, before);
  await assert.rejects(() => runTool(me, "say", {}), (e: Error & { status?: number }) => e.status === 400);
});
