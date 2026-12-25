/**
 * Kept grids (protocol kept.ts, server keptgrids.ts; docs/grids/README.md): a grid kept as a file, and brought back.
 *
 * - Keeping reads only: it answers whoever can see the grid (a viewer may read), anyone else gets 404, and the board
 *   document is the same before and after.
 * - Opening makes a NEW grid (never over one there is), needs a request_id (the same one gives back the same grid),
 *   is refused for a view-only account, and reads the file as untrusted: a malformed card or wire costs itself.
 * - Who placed each card on the opened grid is the server's to say, from the session that opened it: a person's own
 *   session stamps that person; an agent's bearer stamps no one; a name in the file is never an entry.
 * - A kept grid carries no token, key, conversation, agent's reasoning, activity, seat, or server-kept map.
 * - Round trip: keep, open, keep again: equal apart from ids and stamps.
 * - An agent bearer's `?as=` name is a label its cards carry (createdBy), never a person's stamp.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import type { KeptGrid, NoteDoc, ObjectDoc } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-kept-"));

const { run, one: one_ } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { closeBoards, createBoardRow, editBoard, getBoard, listBoards } = await import("../src/boards.ts");
const { runTool, httpToolCtx, goingBy } = await import("../src/tools.ts");
const { setMember } = await import("../src/members.ts");
const { storeFile, canSeeFile } = await import("../src/files.ts");
const { startPlaced } = await import("../src/placed.ts");
const { keptGridRoute, openGridRoute } = await import("../src/keptgrids.ts");
const { boardMaps, logActivity, noteTextOf, placedMap, placedOf, tableCellsOf, KEPT_GRID_FORMAT } = await import("@foundation/protocol");

startPlaced();
after(() => closeBoards());

const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = auth.upsertUser("kai@formindustries.com", "Kai Moreno");
const vic = auth.upsertUser("vic@formindustries.com", "Vic Viewer");
const out = auth.upsertUser("out@formindustries.com", "Otto Outside");
for (const u of [ada, kai, out]) run("update users set role = 'member' where id = ?", u.id);
run("update users set role = 'viewer' where id = ?", vic.id);

const cookie = (userId: string) => ({ cookie: `foundation_session=${auth.createSession(userId)}` });
const bearer = (userId: string) => ({ authorization: `Bearer ${auth.createSession(userId, 3600_000, "agent")}` });
const req = (headers: Record<string, string>, query = "") => ({ headers, method: "GET", url: `/x${query}`, query: new URLSearchParams(query.replace(/^\?/, "")) }) as never;
const keep = (board: string, headers: Record<string, string>) => keptGridRoute(req(headers), board);
const open = (body: unknown, headers: Record<string, string>, query = "") => openGridRoute(req(headers, query), async () => body);

/** a small grid three agents built through the tools, each going by its own name */
async function built(name: string) {
  const board = createBoardRow(name);
  const as = (who: string) => goingBy(httpToolCtx(board, ada, false), who);
  await runTool(as("Ada"), "add_section", { name: "Brief" });
  await runTool(as("Babbage"), "add_section", { name: "Parts" });
  await runTool(as("Curie"), "add_section", { name: "Totals" });
  const brief = (await runTool(as("Ada"), "add_note", { section: "Brief", title: "Brief", markdown: "# A motor\n\nThree parts, **counted**." })) as { id: string };
  const list = (await runTool(as("Ada"), "add_note", { section: "Brief", title: "List", markdown: "rotor\nstator\nshaft" })) as { id: string };
  const table = (await runTool(as("Babbage"), "add_table", { section: "Parts", name: "Parts", columns: ["Part", "Qty"], rows: [["Rotor", 1], ["Stator", 1], ["Shaft", 2]] })) as { id: string };
  const split = (await runTool(as("Babbage"), "add_node", { section: "Parts", op: "split" })) as { id: string };
  const count = (await runTool(as("Curie"), "add_node", { section: "Totals", op: "count" })) as { id: string };
  const total = (await runTool(as("Curie"), "add_note", { section: "Totals", title: "Total", markdown: "3 parts" })) as { id: string };
  await runTool(as("Babbage"), "connect", { from_panel: list.id, from_port: "text", to_panel: split.id, to_port: "in" });
  await runTool(as("Curie"), "connect", { from_panel: table.id, from_port: "rows", to_panel: count.id, to_port: "in" });
  await runTool(as("Curie"), "connect", { from_panel: count.id, from_port: "out", to_panel: total.id, to_port: "text" });
  return { board, brief, list, table, split, count, total };
}

/** a kept grid with its ids and stamps taken out, so two of them compare by what they hold */
function shape(g: KeptGrid) {
  const sec = new Map(g.sections.map((s) => [s.id, s.name]));
  const card = new Map(g.cards.map((c) => [c.id, `${c.kind}:${c.name}`]));
  const strip = (o: Record<string, unknown>) => {
    const { id: _id, bornAt: _b, sectionId, about, sourceTableId, host, parent, ...rest } = o;
    return { ...rest, ...(sectionId ? { section: sec.get(String(sectionId)) } : {}), ...(about ? { about: card.get(String(about)) } : {}), ...(sourceTableId ? { source: card.get(String(sourceTableId)) } : {}), ...(host ? { host: card.get(String(host)) } : {}), ...(parent ? { parent: sec.get(String(parent)) } : {}) };
  };
  const byJson = (a: unknown, b: unknown) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
  return {
    name: g.name,
    builtBy: g.builtBy,
    tracks: g.tracks,
    sections: g.sections.map((s) => strip(s as never)).sort(byJson),
    cards: g.cards.map((c) => strip(c as never)).sort(byJson),
    wires: g.wires.map((w) => ({ from: `${card.get(w.from.panel)}.${w.from.port}`, to: `${card.get(w.to.panel)}.${w.to.port}`, label: w.label, createdBy: w.createdBy })).sort(byJson),
    files: g.files,
    left: g.left,
  };
}

test("keeping a grid reads it as it is, answers whoever can see it (a viewer too), and writes nothing", async () => {
  const g = await built("Keep reads");
  const doc = getBoard(g.board).doc;
  const before = Y.encodeStateVector(doc);
  const { grid } = await keep(g.board, cookie(kai.id));
  assert.deepEqual(Y.encodeStateVector(doc), before, "the board document is untouched");
  assert.equal(grid.format, KEPT_GRID_FORMAT);
  assert.equal(grid.name, "Keep reads");
  assert.deepEqual(grid.sections.map((s) => s.name).sort(), ["Brief", "Parts", "Totals"]);
  assert.equal(grid.cards.length, 6);
  assert.equal(grid.wires.length, 3);
  assert.deepEqual(grid.builtBy, ["Ada", "Babbage", "Curie"], "the agents, by the names they went by");
  const brief = grid.cards.find((c) => c.id === g.brief.id);
  assert.ok(brief && brief.kind === "note");
  assert.equal(brief.text, "# A motor\n\nThree parts, **counted**.");
  assert.equal(brief.createdBy, "Ada");
  const table = grid.cards.find((c) => c.id === g.table.id);
  assert.ok(table && table.kind === "table");
  assert.equal(table.cells["0,1"], "Rotor");
  assert.equal(table.createdBy, "Babbage");

  // a viewer of the grid reads it, by cookie or by an agent's bearer; nothing changed
  setMember(g.board, vic.id, "viewer");
  setMember(g.board, kai.id, "editor");
  assert.equal((await keep(g.board, cookie(vic.id))).grid.cards.length, 6);
  assert.equal((await keep(g.board, bearer(vic.id))).grid.cards.length, 6);
  assert.deepEqual(Y.encodeStateVector(doc), before);
  // someone the members-only grid doesn't have gets what a missing grid gets
  await assert.rejects(() => keep(g.board, cookie(out.id)), (e: Error & { status?: number }) => e.status === 404);
  await assert.rejects(() => keep("no-such-grid", cookie(kai.id)), (e: Error & { status?: number }) => e.status === 404);
  await assert.rejects(() => keep(g.board, {}), /sign in/);
});

test("a kept grid carries no token, key, conversation, reasoning, activity, seat or server-kept map", async () => {
  const g = await built("Keep leaves out");
  const token = auth.createSession(ada.id, 3600_000, "agent");
  editBoard(g.board, "system", (doc) => {
    const m = boardMaps(doc);
    const sec = [...m.sections.values()][0].id;
    logActivity(doc, { who: "Ada", role: "agent", text: "SECRET-ACTIVITY thinking about the parts" });
    m.agents.set("*", [{ key: "claude", name: "SECRET-SEAT", provider: "claude", where: "cloud", service: "x", tools: true, by: ada.id, byName: "Ada", at: 1 }]);
    m.huddles.set("h1", { SECRET: "SECRET-HUDDLE" } as never);
    m.machineAsks.set("p1", [{ token } as never]);
    m.flows.set("f1", { key: "sk-ant-SECRET-KEY" } as never);
    m.legacy.set("old", { words: "SECRET-LEGACY" });
    m.meta.set("secret", "SECRET-META");
    const base = { sectionId: sec, x: 0, y: 0, float: false, bornAt: 1, w: 400, h: 300 };
    m.objects.set("pnl_chat", { ...base, id: "pnl_chat", kind: "panel", panel: "chat", name: "SECRET-CHAT", channel: "ch_1", text: "SECRET-CHAT-WORDS", ports: [] } as ObjectDoc);
    m.objects.set("pnl_machine", { ...base, id: "pnl_machine", kind: "panel", panel: "machine", name: "Box", url: `http://x/?t=${token}`, ports: [] } as ObjectDoc);
    m.objects.set("pnl_app", { ...base, id: "pnl_app", kind: "panel", panel: "app", name: "App", url: "https://app.example", ports: [], outputs: { out: "SECRET-OUTPUT" }, settings: { key: "SECRET-SETTING" }, feed: { app: "x", appName: "x", tool: "t", args: {}, state: "ok", by: ada.id } } as unknown as ObjectDoc);
    m.objects.set("media_voice", { ...base, id: "media_voice", kind: "media", name: "Voice", src: "/files/file_voice", media: "audio", autoplay: false, muted: false, note: { by: ada.id, byName: "Ada", at: 1, ms: 1000, fileId: "file_voice", mime: "audio/webm" } } as ObjectDoc);
  });
  const { grid } = await keep(g.board, cookie(ada.id));
  const text = JSON.stringify(grid);
  for (const secret of ["SECRET-", token, token.slice(-12), "sk-ant", ada.id]) assert.ok(!text.includes(secret), `the file never holds ${secret.slice(0, 16)}`);
  assert.deepEqual(Object.keys(grid).sort(), ["builtBy", "cards", "files", "format", "keptAt", "left", "name", "schema", "sections", "tracks", "version", "wires"]);
  assert.equal(grid.left.chat, 1);
  assert.equal(grid.left.machine, 1);
  const app = grid.cards.find((c) => c.id === "pnl_app");
  assert.ok(app && app.kind === "panel");
  assert.deepEqual(Object.keys(app).sort(), ["bornAt", "float", "h", "id", "kind", "name", "panel", "ports", "sectionId", "url", "w", "x", "y"], "a page card keeps its address and nothing the server keeps for it");
  const voice = grid.cards.find((c) => c.id === "media_voice");
  assert.ok(voice && voice.kind === "media" && !("note" in voice), "a voice note keeps its clip, not who recorded it");
  assert.deepEqual(grid.files, ["file_voice"], "files by id only");
});

test("opening a kept grid makes a new grid with fresh ids, stamped from the session that opened it, and keeping it again gives the same grid", async () => {
  const g = await built("Round trip");
  const { grid: first } = await keep(g.board, cookie(ada.id));
  const boardsBefore = listBoards().length;
  const opened = await open({ grid: JSON.parse(JSON.stringify(first)), request_id: "open-1" }, cookie(kai.id));
  assert.notEqual(opened.board, g.board, "a new grid, never the one it was kept from");
  assert.equal(listBoards().length, boardsBefore + 1);
  assert.deepEqual([opened.sections, opened.cards, opened.wires, opened.dropped], [3, 6, 3, 0]);
  const doc = getBoard(opened.board).doc;
  const m = boardMaps(doc);
  assert.equal(m.objects.size, 6);
  for (const id of m.objects.keys()) assert.ok(!first.cards.some((c) => c.id === id), "every card has a fresh id");
  // the person whose own session opened it placed every card, whatever the file says built it
  for (const id of m.objects.keys()) {
    const p = placedOf(doc, id);
    assert.ok(p, `${id} is stamped`);
    assert.equal(p.by, kai.id);
    assert.equal(p.name, "Kai Moreno");
  }
  const note = [...m.objects.values()].find((o) => o.kind === "note" && o.name === "Brief")!;
  assert.equal(noteTextOf(doc, note), "# A motor\n\nThree parts, **counted**.");
  const table = [...m.objects.values()].find((o) => o.kind === "table")!;
  assert.equal(tableCellsOf(doc, table.id)["0,3"], "Shaft");
  for (const l of m.links.values()) assert.ok(m.objects.has(l.from.panel) && m.objects.has(l.to.panel), "wires join the new cards");
  // the original is untouched
  assert.equal(boardMaps(getBoard(g.board).doc).objects.size, 6);

  // keep it again: the same grid, apart from ids and stamps
  const { grid: second } = await keep(opened.board, cookie(kai.id));
  assert.deepEqual(shape(second), shape(first));
});

test("opening needs a request_id, gives the same grid for the same one, and is refused for a view-only account", async () => {
  const g = await built("Idempotent");
  const { grid } = await keep(g.board, cookie(ada.id));
  await assert.rejects(() => open({ grid }, cookie(ada.id)), /request_id/);
  const a = await open({ grid, request_id: "same" }, cookie(ada.id));
  const b = await open({ grid, request_id: "same" }, cookie(ada.id));
  assert.equal(b.board, a.board, "the same request_id gives back the same grid");
  const n = listBoards().length;
  await assert.rejects(() => open({ grid, request_id: "viewer-1" }, cookie(vic.id)), /View only/);
  await assert.rejects(() => open({ grid, request_id: "viewer-2" }, bearer(vic.id)), /View only/);
  assert.equal(listBoards().length, n, "a viewer made no grid");
  await assert.rejects(() => open({ grid, request_id: "anon" }, {}), /sign in/);
});

test("an agent's bearer opens a grid that names no person as having placed it; the file's names stay labels", async () => {
  const g = await built("By an agent");
  const { grid } = await keep(g.board, cookie(ada.id));
  // a file that claims a person built it, and carries a `placed` map of its own
  const forged = { ...grid, builtBy: ["Kai Moreno", "Ada"], placed: Object.fromEntries(grid.cards.map((c) => [c.id, { by: kai.id, name: "Kai Moreno", at: 1 }])) };
  const opened = await open({ grid: forged, request_id: "agent-open" }, bearer(ada.id), "?as=Builder");
  const doc = getBoard(opened.board).doc;
  assert.equal(placedMap(doc).size, 0, "an agent's opening stamps no one, and the file's own map is never read");
  // opened by a person: the person, never a name the file carries
  const byKai = await open({ grid: forged, request_id: "kai-open" }, cookie(ada.id));
  const kdoc = getBoard(byKai.board).doc;
  for (const p of placedMap(kdoc).values()) assert.equal(p.by, ada.id);
  // what the file said built it is kept as a label, and comes back when it's kept again
  assert.deepEqual((await keep(byKai.board, cookie(ada.id))).grid.builtBy, ["Ada", "Kai Moreno"]);
});

test("a malformed card or wire costs itself, never the grid; a file that isn't a kept grid is refused whole", async () => {
  const g = await built("Untrusted");
  const { grid } = await keep(g.board, cookie(ada.id));
  const sec = grid.sections[0].id;
  const bad = {
    ...grid,
    cards: [
      ...grid.cards,
      { id: "note_bad", kind: "note", sectionId: sec, name: "No words", x: 0, y: 0, w: 100, h: 100 }, // no text
      { id: "x", kind: "panel", panel: "machine", sectionId: sec, name: "Box", x: 0, y: 0, w: 100, h: 100, ports: [] }, // not a kind kept
      { id: "note_lost", kind: "note", sectionId: "sec_gone", name: "Lost", x: 0, y: 0, w: 100, h: 100, text: "hi" }, // no such section
      { id: "media_js", kind: "media", sectionId: sec, name: "Pic", x: 0, y: 0, w: 100, h: 100, src: "javascript:alert(1)", media: "image" },
      { id: "table_bad", kind: "table", sectionId: sec, name: "T", x: 0, y: 0, cols: 2, rows: 2, cells: { "0,0": 5 } },
      "not a card",
      { id: "note_extra", kind: "note", sectionId: sec, name: "Extra", x: 0, y: 0, w: 100, h: 100, text: "kept", machine: { id: "m" }, placed: { by: kai.id } },
    ],
    wires: [...grid.wires, { id: "lnk_bad", from: { panel: "nowhere", port: "out" }, to: { panel: grid.cards[0].id, port: "in" } }],
  };
  const opened = await open({ grid: bad, request_id: "bad-1" }, cookie(ada.id));
  assert.equal(opened.cards, 7, "the six good cards and the extra one");
  assert.equal(opened.wires, 3);
  assert.equal(opened.dropped, 7, "six malformed cards and one wire, each counted");
  const extra = [...boardMaps(getBoard(opened.board).doc).objects.values()].find((o) => o.name === "Extra")!;
  assert.ok(!("machine" in extra) && !("placed" in extra), "a card is rebuilt from the fields a kept grid has");

  for (const [body, why] of [
    [{ request_id: "r1" }, /JSON object/],
    [{ grid: { ...grid, format: "something-else" }, request_id: "r2" }, /format/],
    [{ grid: { ...grid, version: 9 }, request_id: "r3" }, /version/],
    [{ grid: { ...grid, tracks: { cols: [] } }, request_id: "r4" }, /tracks/],
    [{ grid: { ...grid, cards: "x" }, request_id: "r5" }, /cards/],
  ] as const)
    await assert.rejects(() => open(body, cookie(ada.id)), why);
});

test("a margin note keeps the side it stands on and the place it points at; a file's own are read safely", async () => {
  const g = await built("Notes beside");
  await runTool({ boardId: g.board, actor: "Ada", userId: ada.id }, "leave_note", { card: g.table.id, text: "Two shafts, not one.", side: "left", at: { x: 0.5, y: 0.75 }, request_id: "kept-beside" } as never);
  const { grid } = await keep(g.board, cookie(ada.id));
  const said = grid.cards.find((c) => c.kind === "note" && c.about) as NoteDoc;
  assert.deepEqual([said.about, said.beside, said.at], [g.table.id, "left", { x: 0.5, y: 0.75 }]);
  const base = { ...said, sectionId: grid.sections[0].id };
  const cards = [...grid.cards, { ...base, id: "note_far", name: "Far", at: { x: 40, y: -3 } }, { ...base, id: "note_odd", name: "Odd", beside: "<b>", at: "0,0" }, { ...base, id: "note_lone", name: "Lone", about: "note_gone" }];
  const opened = await open({ grid: { ...grid, cards }, request_id: "beside-1" }, cookie(kai.id));
  const notes = [...boardMaps(getBoard(opened.board).doc).objects.values()].filter((o) => o.kind === "note") as NoteDoc[];
  const by = (name: string) => notes.find((n) => n.name === name)!;
  const own = notes.find((n) => n.name === said.name && n.about)!;
  assert.deepEqual([own.beside, own.at], ["left", { x: 0.5, y: 0.75 }]);
  assert.equal(boardMaps(getBoard(opened.board).doc).objects.get(own.about!)?.kind, "table", "about the new grid's table");
  assert.deepEqual(by("Far").at, { x: 1, y: 0 });
  assert.deepEqual([by("Odd").beside, by("Odd").at], [undefined, undefined]);
  assert.deepEqual([by("Lone").about, by("Lone").beside, by("Lone").at], [undefined, undefined, undefined]);
});

test("an agent's `?as=` name is a label on the cards it makes, never a person's stamp", async () => {
  const board = createBoardRow("Labels");
  const r = (await runTool(goingBy(httpToolCtx(board, ada, false), "Zephyr"), "add_note", { title: "Hi", markdown: "x" })) as { id: string };
  const doc = getBoard(board).doc;
  assert.equal(boardMaps(doc).objects.get(r.id)?.createdBy, "Zephyr");
  assert.equal(placedMap(doc).has(r.id), false);
  // a person's own call carries no such label, even if it asks for one
  const p = (await runTool(goingBy(httpToolCtx(board, ada, true), "Zephyr"), "add_note", { title: "Mine", markdown: "y" })) as { id: string };
  assert.equal(boardMaps(doc).objects.get(p.id)?.createdBy, undefined);
});

test("a file its opener just uploaded becomes the new grid's own; anyone else's, or another grid's, is left as it was", async () => {
  const bytes = (t: string) => Buffer.from(`solid ${t}\nendsolid ${t}\n`);
  const put = (t: string, boardId: string | null, userId: string) => storeFile(bytes(t), { name: `${t}.stl`, mime: "model/stl", boardId, userId });
  const other = createBoardRow("Kai's own");
  const [mine, theirs, elsewhere] = [await put("mine", null, ada.id), await put("theirs", null, kai.id), await put("elsewhere", other, kai.id)];
  const src = createBoardRow("With files");
  const me = httpToolCtx(src, ada, false);
  await runTool(me, "add_section", { name: "Files" });
  const card = (await runTool(me, "place_file", { file: mine.id, section: "Files" })) as { id: string };
  const { grid } = (await keep(src, cookie(ada.id))) as unknown as { grid: { cards: Array<Record<string, unknown>>; files: string[] } };
  const one = grid.cards.find((c) => c.id === card.id)!;
  // the file as its opener's script writes it: the ids are the uploads' (scripts/grid.mjs)
  grid.cards = [mine, theirs, elsewhere].map((f, i) => ({ ...one, id: `pnl_f${i}`, fileId: f.id }));
  grid.files = [mine.id, theirs.id, elsewhere.id];
  const made = (await open({ grid, request_id: "with-files" }, cookie(ada.id))) as { board: string };
  const boardOf = (id: string) => (one_("select board_id from files where id = ?", id) as { board_id: string | null }).board_id;
  assert.equal(boardOf(mine.id), made.board);
  assert.equal(boardOf(theirs.id), null);
  assert.equal(boardOf(elsewhere.id), other);
  assert.equal(canSeeFile(ada.id, mine.id), true);
});
