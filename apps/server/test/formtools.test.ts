/**
 * Vision's tools as cards (2026-12-05; formtools.ts, formtooltools.ts, packages/protocol/src/formtools.ts), against
 * a stand-in runner (formtool-standin.mjs) that speaks Vision's contract, so nothing here needs Vision:
 *
 *  - the catalogue: none, with why, when the runner isn't there; the stand-in's when it is;
 *  - a run: tables on their ports (a wired table fills through its lens, a logic node takes them), files archived,
 *    a model shown on a wired CAD card, a small JSON on its port; a `params` wire sets the fields it names;
 *  - invariants: the child sees none of the server's secrets; a bad result (a wrong sha, a path out of its folder, an
 *    oversized table, a bad param, a failure) writes nothing and leaves the outputs the card had; a hang is killed at
 *    the deadline; one run per card and two across the server; the state can't be forged over a socket; stale is
 *    derived, never stored; files are archived and never deleted on a re-run; no agent tool starts a run; a viewer
 *    can't add or set one; add_form_tool replays on its request_id; the examples run nothing.
 *
 * The route's own gates (a person, an editor, request_id, this computer) are formtools-route.test.ts and
 * network.test.ts.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as Y from "yjs";

const DATA = mkdtempSync(join(tmpdir(), "foundation-formtools-"));
process.env.FOUNDATION_DATA_DIR = DATA;
process.env.FOUNDATION_STARTER_DIR = "";
process.env.FOUNDATION_FORM_TOOL_RUNNER = resolve(import.meta.dirname, "formtool-standin.mjs");
process.env.FOUNDATION_FORM_TOOL_DEADLINE_MS = "60000"; // the test of a hang sets its own
// secrets the server holds: none of these names may reach the runner
process.env.ANTHROPIC_API_KEY = "sk-ant-test";
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
process.env.SLACK_BOT_TOKEN = "xoxb-test";
process.env.MESHY_API_KEY = "meshy-test";
process.env.GITHUB_TOKEN = "ghp-test";

const { closeBoards, editBoard, getBoard, createBoardRow, SERVER_MAPS } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { runTool, TOOLS } = await import("../src/tools.ts");
const { fill, stopFlows } = await import("../src/flows.ts");
const { forgetCatalog, loadCatalog, noteWired, runFormTool, stopFormTools } = await import("../src/formtools.ts");
const { tableRows } = await import("../src/machineio.ts");
const { one, run: runSql } = await import("../src/db.ts");
const P = await import("@foundation/protocol");
const { appendSection, askedParams, boardMaps, nodeParams, nodePorts, setTableCells, TABLE_PORT, toolPorts, toolStatus, uid } = P;
type PanelDoc = import("@foundation/protocol").PanelDoc;
type TableDoc = import("@foundation/protocol").TableDoc;
type ToolRunState = import("@foundation/protocol").ToolRunState;
type ToolSpec = import("@foundation/protocol").ToolSpec;

after(() => {
  stopFlows();
  stopFormTools();
  closeBoards();
});

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const by = { id: ada.id, name: "Ada Lovelace" };
const ctx = { boardId: "", actor: "Ada Lovelace", userId: ada.id, person: true };

function freshBoard(name: string) {
  const id = createBoardRow(name);
  const sec = editBoard(id, "test", (doc) => appendSection(doc, "Section 1"));
  return { id, sec };
}
const mapsOf = (id: string) => boardMaps(getBoard(id).doc);
const stateOf = (b: string, id: string) => mapsOf(b).toolRuns.get(id) as ToolRunState | undefined;
const cardOf = (b: string, id: string) => mapsOf(b).objects.get(id) as PanelDoc;
async function spec(id = "standin.box"): Promise<ToolSpec> {
  return (await loadCatalog()).tools.find((t) => t.id === id)!;
}
async function addTool(b: string, sectionId: string, params: Record<string, string | number> = {}, id = "standin.box"): Promise<PanelDoc> {
  const s = await spec(id);
  const p = { id: uid("pnl"), kind: "panel", panel: "tool", sectionId, name: s.name, x: 0, y: 0, float: false, bornAt: Date.now(), w: 360, h: 420, ports: toolPorts(s), tool: { id: s.id, params } } as PanelDoc;
  editBoard(b, "person", (doc) => boardMaps(doc).objects.set(p.id, p));
  return p;
}
function addTable(b: string, sectionId: string, name: string, cells: Record<string, string> = {}): TableDoc {
  const t: TableDoc = { id: uid("tbl"), kind: "table", sectionId, name, x: 0, y: 0, float: false, bornAt: Date.now(), cols: 4, rows: 6 };
  editBoard(b, "person", (doc) => {
    boardMaps(doc).objects.set(t.id, t);
    setTableCells(doc, t.id, cells);
  });
  return t;
}
function wire(b: string, from: string, fromPort: string, to: string, toPort: string) {
  const l = { id: uid("lnk"), from: { panel: from, port: fromPort }, to: { panel: to, port: toPort } };
  editBoard(b, "person", (doc) => boardMaps(doc).links.set(l.id, l));
  return l;
}
const setParams = (b: string, id: string, params: Record<string, string | number>) => editBoard(b, "person", (doc) => {
  const o = boardMaps(doc).objects.get(id) as PanelDoc;
  boardMaps(doc).objects.set(id, { ...o, tool: { ...o.tool!, params } });
});

// ---------- the catalogue ----------

test("no runner here: no tools, and the reason says Vision isn't on this server's computer", async () => {
  const was = process.env.FOUNDATION_FORM_TOOL_RUNNER;
  process.env.FOUNDATION_FORM_TOOL_RUNNER = join(DATA, "no-such-runner.ts");
  forgetCatalog();
  const c = await loadCatalog();
  assert.deepEqual(c.tools, []);
  assert.match(c.reason ?? "", /Vision isn't on this server's computer/);
  process.env.FOUNDATION_FORM_TOOL_RUNNER = was;
  forgetCatalog();
  const s = await loadCatalog();
  assert.deepEqual(s.tools.map((t) => t.id), ["standin.box", "woodform.organiser", "shapeform.board", "system.day"]);
  assert.equal(s.reason, undefined);
});

// ---------- a run ----------

test("a run: its tables on their ports fill a wired table and a logic node, its files are archived, its model shows on a wired CAD card", async () => {
  const { id: b, sec } = freshBoard("Tools run");
  const card = await addTool(b, sec.id, { width: 520 });
  const cuts = addTable(b, sec.id, "Cut list");
  wire(b, card.id, "cutList", cuts.id, TABLE_PORT);
  const cad = { id: uid("pnl"), kind: "panel", panel: "file", sectionId: sec.id, name: "Box · 3D", x: 0, y: 0, float: false, bornAt: Date.now(), w: 420, h: 340, mime: "model/stl", ports: [{ id: "model", name: "model", dir: "in", type: "cad" }] } as PanelDoc;
  editBoard(b, "person", (doc) => boardMaps(doc).objects.set(cad.id, cad));
  wire(b, card.id, "board", cad.id, "model");
  const count = { id: uid("pnl"), kind: "panel", panel: "node", sectionId: sec.id, name: "Count", x: 0, y: 0, float: false, bornAt: Date.now(), w: 220, h: 112, ports: nodePorts("count"), logic: { op: "count", params: nodeParams("count", {}) } } as PanelDoc;
  editBoard(b, "person", (doc) => boardMaps(doc).objects.set(count.id, count));
  wire(b, card.id, "cutList", count.id, "in");

  const s = await runFormTool(b, card.id, by);
  assert.equal(s.status, "ok", s.error);
  assert.match(s.summary ?? "", /520 mm wide/);
  assert.equal(s.ranBy, "Ada Lovelace");
  assert.deepEqual(s.metrics?.[1], { label: "Width", value: 520, unit: "mm" });
  const outs = cardOf(b, card.id).outputs!;
  assert.deepEqual((outs.cutList as unknown[][])[0], ["No.", "Part", "Long (mm)", "Wide (mm)"]);
  assert.deepEqual(outs.design, { format: "standin/1", width: 520, name: "Box" }, "a small JSON is on its port");
  const files = outs.gcode as Array<{ name: string; fileId: string; kind: string }>;
  assert.equal(files[0].name, "gcode/box-sheet1.nc");
  // archived: a row in the grid's files, the bytes on disk, kept as text so it opens as text
  const row = one<{ name: string; mime: string; sha256: string; board_id: string; archived_at: number | null }>("select name, mime, sha256, board_id, archived_at from files where id = ?", files[0].fileId)!;
  assert.equal(row.mime, "text/plain");
  assert.equal(row.board_id, b);
  assert.match(readFileSync(join(DATA, "files", row.sha256), "utf8"), /G1 X520/);
  assert.deepEqual(s.files.map((f) => f.port).sort(), ["board", "design", "gcode"]);
  // the CAD card shows the model
  const model = outs.board as { fileId: string; mime: string };
  assert.equal(model.mime, "model/stl");
  assert.equal(cardOf(b, cad.id).fileId, model.fileId);
  // the wired table fills through its lens, and the node counts its rows
  fill(b);
  assert.deepEqual(tableRows(getBoard(b).doc, mapsOf(b).objects.get(cuts.id) as TableDoc)[1], ["1", "Base", "520", "300"]);
  assert.equal(cardOf(b, count.id).outputs?.out, 3);
});

test("the child sees none of the server's secrets: only the allow-listed environment", async () => {
  const { id: b, sec } = freshBoard("Tools env");
  const card = await addTool(b, sec.id);
  assert.equal((await runFormTool(b, card.id, by)).status, "ok");
  const names = (cardOf(b, card.id).outputs!.env as string[][]).slice(1).map((r) => r[0]);
  assert.ok(names.length > 0, "it got an environment (PATH, …)");
  const leaked = names.filter((k) => /^(FOUNDATION_|ANTHROPIC_|SLACK_|GITHUB_|GOOGLE_|MESHY_|GITEA_|T3_)|KEY|TOKEN|SECRET|PASSWORD/i.test(k));
  assert.deepEqual(leaked, []);
});

test("a `params` wire sets the fields it names (a one-row table), and the run asks for them", async () => {
  const { id: b, sec } = freshBoard("Tools wired");
  const card = await addTool(b, sec.id, { width: 300, name: "Mine" });
  const t = addTable(b, sec.id, "Sizes", { "0,0": "Width", "0,1": "650" });
  wire(b, t.id, TABLE_PORT, card.id, "params");
  noteWired(b);
  assert.deepEqual(stateOf(b, card.id)?.wired, { width: 650 });
  const s = await runFormTool(b, card.id, by);
  assert.match(s.summary ?? "", /^Mine: 650 mm wide/, "the wire's width, the card's name");
  assert.deepEqual(stateOf(b, card.id)?.wired, { width: 650 }, "the wired values stay on the state");
});

// ---------- a bad result writes nothing ----------

test("a bad result writes nothing and leaves the previous outputs: a wrong sha, a path out of its folder, an oversized table, a bad param, a failure", async () => {
  const { id: b, sec } = freshBoard("Tools bad");
  const card = await addTool(b, sec.id);
  const good = await runFormTool(b, card.id, by);
  assert.equal(good.status, "ok");
  const before = JSON.stringify(cardOf(b, card.id).outputs);
  const filesBefore = one<{ n: number }>("select count(*) as n from files where board_id = ?", b)!.n;
  const cases: Array<[string, RegExp]> = [
    ["badsha", /isn't the file it says/],
    ["escape", /outside its folder/],
    ["bigtable", /600 rows, over the 500/],
    ["exit2", /^Width must be at least 1 mm\.$/],
    ["fail", /failed: the engine fell over/],
  ];
  for (const [mode, why] of cases) {
    setParams(b, card.id, { mode });
    const s = await runFormTool(b, card.id, by);
    assert.equal(s.status, "error", mode);
    assert.match(s.error ?? "", why, mode);
    assert.equal(JSON.stringify(cardOf(b, card.id).outputs), before, `${mode}: the outputs are the ones it had`);
    assert.deepEqual(s.files, good.files, `${mode}: the files it lists are the last good run's`);
    assert.equal(s.paramsHash, good.paramsHash, mode);
  }
  assert.equal(one<{ n: number }>("select count(*) as n from files where board_id = ?", b)!.n, filesBefore, "nothing new was archived");
});

test("a hang is killed at the deadline; one run per card, and two across the server", async () => {
  const { id: b, sec } = freshBoard("Tools hang");
  const a = await addTool(b, sec.id, { mode: "hang" });
  const c = await addTool(b, sec.id, { mode: "hang" });
  const d = await addTool(b, sec.id);
  const usual = process.env.FOUNDATION_FORM_TOOL_DEADLINE_MS;
  process.env.FOUNDATION_FORM_TOOL_DEADLINE_MS = "2500";
  const t0 = Date.now();
  const first = runFormTool(b, a.id, by);
  await new Promise((r) => setTimeout(r, 50));
  await assert.rejects(() => runFormTool(b, a.id, by), /already running/);
  const second = runFormTool(b, c.id, by);
  await new Promise((r) => setTimeout(r, 50));
  await assert.rejects(() => runFormTool(b, d.id, by), /2 of Vision's tools are running/);
  assert.equal(stateOf(b, a.id)?.status, "running");
  const [s1, s2] = await Promise.all([first, second]);
  process.env.FOUNDATION_FORM_TOOL_DEADLINE_MS = usual;
  const took = Date.now() - t0;
  for (const s of [s1, s2]) {
    assert.equal(s.status, "error");
    assert.match(s.error ?? "", /took over 3 s and was stopped/);
  }
  assert.ok(took >= 2400 && took < 15_000, `stopped at the deadline (${took} ms)`);
  assert.equal((await runFormTool(b, d.id, by)).status, "ok", "and the next run goes");
});

// ---------- state, stale, the archive ----------

test("the state can't be forged over a socket: `toolRuns` is the server's map, put back", async () => {
  assert.ok((SERVER_MAPS as readonly string[]).includes("toolRuns"));
  const { id: b, sec } = freshBoard("Tools forged");
  const card = await addTool(b, sec.id);
  await runFormTool(b, card.id, by);
  const real = structuredClone(stateOf(b, card.id));
  const board = getBoard(b);
  const fake = {} as never;
  board.conns.set(fake, { user: ada } as never);
  const peer = new Y.Doc();
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(board.doc));
  peer.getMap("toolRuns").set(card.id, { status: "ok", summary: "forged", paramsHash: "x", files: [] });
  peer.getMap("toolRuns").set("pnl_other", { status: "ok", files: [] });
  Y.applyUpdate(board.doc, Y.encodeStateAsUpdate(peer), fake);
  board.conns.delete(fake);
  assert.deepEqual(stateOf(b, card.id), real);
  assert.equal(mapsOf(b).toolRuns.has("pnl_other"), false);
});

test("stale is derived from the card's values, never stored: the outputs keep the last run's until the next", async () => {
  const { id: b, sec } = freshBoard("Tools stale");
  const card = await addTool(b, sec.id, { width: 400 });
  const s = await spec();
  await runFormTool(b, card.id, by);
  const st = stateOf(b, card.id)!;
  assert.equal(toolStatus(st, askedParams(s, { width: 400 }, undefined)), "ok");
  setParams(b, card.id, { width: 410 });
  assert.equal(toolStatus(st, askedParams(s, cardOf(b, card.id).tool!.params, st.wired)), "stale");
  assert.equal(stateOf(b, card.id)!.status, "ok", "what the server stores is still ok");
  assert.match((cardOf(b, card.id).outputs!.cutList as unknown[][])[1].join(" "), /400/, "the outputs are the last run's");
  // a socket can't store `stale` either: it's put back like any write to the map
  const board = getBoard(b);
  const fake = {} as never;
  board.conns.set(fake, { user: ada } as never);
  const peer = new Y.Doc();
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(board.doc));
  peer.getMap("toolRuns").set(card.id, { ...st, status: "stale" });
  Y.applyUpdate(board.doc, Y.encodeStateAsUpdate(peer), fake);
  board.conns.delete(fake);
  assert.equal(stateOf(b, card.id)!.status, "ok");
});

test("files are archived and never deleted on a re-run: the first run's files stay, the card points at the new ones", async () => {
  const { id: b, sec } = freshBoard("Tools archive");
  const card = await addTool(b, sec.id, { width: 400 });
  const first = await runFormTool(b, card.id, by);
  setParams(b, card.id, { width: 800 });
  const second = await runFormTool(b, card.id, by);
  const old = first.files.find((f) => f.port === "gcode")!;
  const neu = second.files.find((f) => f.port === "gcode")!;
  assert.notEqual(old.fileId, neu.fileId);
  for (const f of first.files) {
    const row = one<{ sha256: string; archived_at: number | null }>("select sha256, archived_at from files where id = ?", f.fileId)!;
    assert.equal(row.archived_at, null);
    assert.ok(existsSync(join(DATA, "files", row.sha256)));
  }
  // the same values again keep the same files (content-addressed), not copies
  const again = await runFormTool(b, card.id, by);
  assert.deepEqual(again.files.map((f) => f.fileId), second.files.map((f) => f.fileId));
});

// ---------- agents ----------

test("no agent tool starts a run: an agent sets a card up and a person presses Run", async () => {
  const names = TOOLS.map((t) => t.name).filter((n) => /form_tool/.test(n));
  assert.deepEqual(names.sort(), ["add_form_tool", "describe_form_tools", "lay_form_tool_examples", "set_form_tool"]);
  for (const f of ["../src/tools.ts", "../src/formtooltools.ts", "../src/codemode.ts"]) assert.doesNotMatch(readFileSync(resolve(import.meta.dirname, f), "utf8"), /runFormTool/, `${f} reaches no run`);
  const { id: b } = freshBoard("Tools agent");
  const agent = { boardId: b, actor: "Wren", userId: ada.id };
  const read = (await runTool(agent, "describe_form_tools", {})) as { tools: Array<{ tool: string }>; how: string };
  assert.ok(read.tools.some((t) => t.tool === "standin.box"));
  assert.match(read.how, /a person presses Run/);
  const made = (await runTool(agent, "add_form_tool", { tool: "standin.box", params: { width: 2000, mode: "nope" }, request_id: "a1" })) as { id: string; params: Record<string, unknown>; note: string };
  assert.deepEqual(made.params, { width: 1000 }, "held to its bounds; a choice it doesn't have is left to the tool");
  assert.match(made.note, /Nothing has run/);
  const again = (await runTool(agent, "add_form_tool", { tool: "standin.box", request_id: "a1" })) as { id: string };
  assert.equal(again.id, made.id, "the same request_id is the first call's result");
  const card = cardOf(b, made.id);
  assert.equal(card.tool?.setUpBy, "Wren");
  assert.deepEqual(card.ports.map((p) => `${p.dir} ${p.id}`), ["in params", "out cutList", "out gcode", "out board", "out design", "out env"]);
  await runTool(agent, "set_form_tool", { card: made.id, params: { width: 250, name: "" }, request_id: "s1" });
  assert.deepEqual(cardOf(b, made.id).tool?.params, { width: 250 });
  assert.equal(stateOf(b, made.id), undefined, "nothing ran");
  // a person's own add carries no agent's name
  const mine = (await runTool({ ...ctx, boardId: b }, "add_form_tool", { tool: "standin.box" })) as { id: string };
  assert.equal(cardOf(b, mine.id).tool?.setUpBy, undefined);
});

test("a viewer can't add or set a tool card, but reads the catalogue", async () => {
  const { id: b, sec } = freshBoard("Tools viewer");
  const card = await addTool(b, sec.id);
  runSql("insert or ignore into users (id, email, name, color, role, created_at) values (?, ?, ?, ?, 'viewer', ?)", "vic", "vic@formindustries.com", "Vic", "#325bb4", Date.now());
  const v = { boardId: b, actor: "Vic", userId: "vic" };
  await assert.rejects(() => runTool(v, "add_form_tool", { tool: "standin.box" }), /View only/);
  await assert.rejects(() => runTool(v, "set_form_tool", { card: card.id, params: { width: 5 } }), /View only/);
  await assert.rejects(() => runTool(v, "lay_form_tool_examples", {}), /View only/);
  const read = (await runTool(v, "describe_form_tools", {})) as { tools: unknown[] };
  assert.equal(read.tools.length, 4);
});

test("the examples: a Workshop of three tools wired into tables, a CAD card and a logic filter; laying runs nothing", async () => {
  const { id: b } = freshBoard("Tools examples");
  const out = (await runTool({ ...ctx, boardId: b }, "lay_form_tool_examples", { request_id: "ex" })) as { cards: string[]; links: string[] };
  const m = mapsOf(b);
  const kinds = out.cards.map((id) => { const o = m.objects.get(id) as PanelDoc & { kind: string }; return o.kind === "panel" ? `${o.panel}${o.tool ? `:${o.tool.id}` : ""}` : o.kind; });
  assert.deepEqual(kinds, ["tool:woodform.organiser", "table", "tool:shapeform.board", "file", "table", "tool:system.day", "node", "table", "note"]);
  assert.equal(out.links.length, 5);
  assert.equal(m.toolRuns.size, 0, "nothing ran");
  const again = (await runTool({ ...ctx, boardId: b }, "lay_form_tool_examples", {})) as { already?: boolean };
  assert.equal(again.already, true);
  // a person's Run fills them: SystemForm's day through the filter into its table
  const day = out.cards[5];
  assert.equal((await runFormTool(b, day, by)).status, "ok");
  fill(b);
  const rows = tableRows(getBoard(b).doc, m.objects.get(out.cards[7]) as TableDoc);
  assert.deepEqual(rows.map((r) => r[0]), ["Hour", "12:00", "12:15"], "only the quarter-hours the sun carried the house");
  const shape = out.cards[2];
  assert.equal((await runFormTool(b, shape, by)).status, "ok");
  assert.equal((m.objects.get(out.cards[3]) as PanelDoc).fileId, (cardOf(b, shape).outputs!.board as { fileId: string }).fileId, "the surfboard is on the CAD card");
});

// ---------- a result's files by their real path ----------

test("a file listed through a folder that is a link out of its folder (a junction on Windows) refuses the whole result: nothing is archived, the outputs stay", async () => {
  const { id: b, sec } = freshBoard("Tools junction");
  const card = await addTool(b, sec.id);
  const good = await runFormTool(b, card.id, by);
  assert.equal(good.status, "ok");
  const before = JSON.stringify(cardOf(b, card.id).outputs);
  const filesBefore = one<{ n: number }>("select count(*) as n from files where board_id = ?", b)!.n;
  setParams(b, card.id, { mode: "junction" });
  const s = await runFormTool(b, card.id, by);
  assert.equal(s.status, "error");
  assert.match(s.error ?? "", /linked\/secret\.txt is outside its folder; nothing was kept/);
  assert.equal(JSON.stringify(cardOf(b, card.id).outputs), before, "the outputs are the ones it had");
  assert.deepEqual(s.files, good.files);
  assert.equal(one<{ n: number }>("select count(*) as n from files where board_id = ?", b)!.n, filesBefore, "nothing new was archived");
});

// ---------- starting the runner for the catalogue is a person's act ----------

test("the catalogue: an agent's describe, a council reading turn and following a board with a tool card start nothing; a person's read starts the runner once and is kept", async () => {
  const { copyFileSync, writeFileSync } = await import("node:fs");
  const { joinCrew, leaveCrew } = await import("../src/crew.ts");
  const { keptCatalog, NOT_READ_YET } = await import("../src/formtools.ts");
  const box = await spec();
  // a stand-in that counts its launches, and nothing kept
  const dir = mkdtempSync(join(tmpdir(), "foundation-formtools-runner-"));
  copyFileSync(resolve(import.meta.dirname, "formtool-standin.mjs"), join(dir, "runner.mjs"));
  const log = join(dir, "launches.log");
  writeFileSync(log, "");
  const launches = () => readFileSync(log, "utf8").split("\n").filter(Boolean);
  const was = process.env.FOUNDATION_FORM_TOOL_RUNNER;
  process.env.FOUNDATION_FORM_TOOL_RUNNER = join(dir, "runner.mjs");
  forgetCatalog();
  try {
    const { id: b, sec } = freshBoard("Tools nobody read");
    const agent = { boardId: b, actor: "Wren", userId: ada.id };
    const read = (await runTool(agent, "describe_form_tools", {})) as { tools: unknown[]; reason?: string };
    assert.deepEqual(read.tools, []);
    assert.equal(read.reason, NOT_READ_YET);
    await assert.rejects(() => runTool(agent, "add_form_tool", { tool: "standin.box" }), /Nobody has read Vision's tools on this server yet/);
    // a council session's reading turn
    const turn = joinCrew({ boardId: b, userId: ada.id, userName: ada.name, runId: "run_catalogue", task: "t" });
    turn.councilTurn = "reads";
    assert.deepEqual(((await runTool({ ...agent, actor: turn.name, crew: turn.id }, "describe_form_tools", {})) as { tools: unknown[] }).tools, []);
    leaveCrew(turn, "done", 0);
    // a board holding a tool card, opened and followed, its params wire changed
    const p = { id: uid("pnl"), kind: "panel", panel: "tool", sectionId: sec.id, name: box.name, x: 0, y: 0, float: false, bornAt: Date.now(), w: 360, h: 420, ports: toolPorts(box), tool: { id: box.id, params: {} } } as PanelDoc;
    editBoard(b, "person", (doc) => boardMaps(doc).objects.set(p.id, p));
    const t = addTable(b, sec.id, "Sizes", { "0,0": "Width", "0,1": "650" });
    wire(b, t.id, TABLE_PORT, p.id, "params");
    assert.equal(noteWired(b), 0);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(launches(), [], "nothing started the runner");
    assert.equal(stateOf(b, p.id), undefined);

    // a person's read starts it once; every later read is the kept one
    const c = await loadCatalog(by);
    assert.ok(c.tools.some((x) => x.id === "standin.box"));
    assert.deepEqual(launches(), ["--list"]);
    await loadCatalog(by);
    assert.ok(((await runTool(agent, "describe_form_tools", {})) as { tools: unknown[] }).tools.length);
    assert.deepEqual(keptCatalog(), c);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(stateOf(b, p.id)?.wired, { width: 650 }, "the open board's card took the read");
    assert.deepEqual(launches(), ["--list"], "later reads start nothing");
    // kept in SQLite, with the runner's file and who read it
    const row = one<{ read_by_name: string; runner_size: number }>("select read_by_name, runner_size from form_tool_catalog")!;
    assert.equal(row.read_by_name, "Ada Lovelace");
    assert.ok(row.runner_size > 0);
  } finally {
    process.env.FOUNDATION_FORM_TOOL_RUNNER = was;
    forgetCatalog();
  }
});
