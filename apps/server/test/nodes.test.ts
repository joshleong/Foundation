/**
 * Logic nodes (2026-12-05): the op table (packages/protocol/src/nodes.ts) and the server that runs it
 * (apps/server/src/nodes.ts, inside flows.ts `fill`).
 *
 *  - each op, held and fired; the pass order (a chain settles in one pass; merge joins in wire order);
 *  - a loop evaluates nothing and can't spin; a pass has a work cap; an out value has a budget;
 *  - a note → watch → filter → table, a note edit flowing through, the same words again moving nothing,
 *    disconnecting stopping it; a gate clears its other branch; a section collects, up to 50;
 *  - a timer on a fake clock: unwired it never ticks, under 10 s it's held to 10 s, after a restart it goes on
 *    from its stored next tick and fires no backlog; memory is kept off the board and forgotten with the card;
 *  - invariants: the state can't be forged over a socket; a viewer can't add or set a node; add_node and
 *    set_node replay on the same request_id; an idle board's flow pass writes nothing; nothing here reaches the
 *    network.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-nodes-"));
process.env.FOUNDATION_STARTER_DIR = "";

// nothing a node does reaches the network: any fetch during these tests is counted and refused
let fetched = 0;
globalThis.fetch = (async (u: unknown) => {
  fetched++;
  throw new Error("no network in nodes.test");
}) as typeof fetch;

const { closeBoards, editBoard, getBoard, createBoardRow, SERVER_MAPS } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { runTool } = await import("../src/tools.ts");
const { fill, pendingWakes, runWakes, setConnectorReader, setNodeClock, stopFlows } = await import("../src/flows.ts");
// the examples lay connector cards too: they are read by a stand-in here, never the systems on this computer
setConnectorReader(async (id) => ({ id, name: id, ok: false, url: "", summary: "offline — a stand-in", metrics: [], checkedAt: Date.now() }) as never);
const { dropNodeCache, nodeMemoryOf, NODE_PASS_MAX, setNodePassMs } = await import("../src/nodes.ts");
const { tableRows } = await import("../src/machineio.ts");
const { run: runSql } = await import("../src/db.ts");
const P = await import("@foundation/protocol");
const { appendSection, boardMaps, NODE_OPS, nodeParams, nodePorts, noteTextOf, putNote, setNoteText, setTableCells, uid, NOTE_PORT, TABLE_PORT, SECTION_COLLECT_PORT } = P;
type PanelDoc = import("@foundation/protocol").PanelDoc;
type TableDoc = import("@foundation/protocol").TableDoc;
type LinkDoc = import("@foundation/protocol").LinkDoc;
type NodeOp = import("@foundation/protocol").NodeOp;
type NodeCtx = import("@foundation/protocol").NodeCtx;
type NodeState = import("@foundation/protocol").NodeState;

let clock = Date.parse("2026-12-05T12:00:00");
setNodeClock(() => clock);
// a busy computer can pause for longer than a pass may take (250 ms): only the test of that limit meets it
setNodePassMs(60_000);

after(() => {
  stopFlows();
  setNodePassMs(null);
  setNodeClock(null);
  setConnectorReader(null);
  closeBoards();
});

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const ctx = { boardId: "", actor: "Ada Lovelace", userId: ada.id, person: true };

// ---------- the ops, pure ----------

const ctxOf = (op: NodeOp, over: Partial<NodeCtx> = {}): NodeCtx => ({ params: nodeParams(op, over.params), in: {}, wired: new Set(["in"]), arrived: new Set(), from: { in: "Shift notes" }, memory: {}, now: clock, ...over, ...(over.params ? { params: nodeParams(op, over.params) } : {}) });

test("watch: holds while its input is the same; a change passes as a record of it, saying what changed", () => {
  const w = NODE_OPS.watch;
  const now = { settle: 0 };
  const first = w.evaluate(ctxOf("watch", { params: now, in: { in: "a\nb\nc" }, arrived: new Set(["in"]) }));
  assert.deepEqual((first.out!.out as { value: string; n: number }).value, "a\nb\nc");
  assert.equal((first.out!.out as { n: number }).n, 1);
  assert.match(first.why, /“Shift notes” arrived: 3 lines/);
  const held = w.evaluate(ctxOf("watch", { params: now, in: { in: "a\nb\nc" }, memory: first.memory! }));
  assert.equal(held.out, undefined);
  assert.equal(held.why, "“Shift notes” arrived: 3 lines at 12:00; unchanged since");
  const next = w.evaluate(ctxOf("watch", { params: now, in: { in: "a\nb\nc\nd" }, arrived: new Set(["in"]), memory: first.memory! }));
  assert.match(next.why, /changed: 3 lines → 4/);
  assert.equal((next.out!.out as { n: number }).n, 2);
  // by default it waits for 2 s of quiet (typing a line is one change), then passes
  assert.equal(nodeParams("watch", {}).settle, 2);
  const settling = w.evaluate(ctxOf("watch", { in: { in: "x" }, arrived: new Set(["in"]) }));
  assert.equal(settling.out, undefined);
  assert.equal(settling.wake, clock + 2000);
  const typing = w.evaluate(ctxOf("watch", { in: { in: "xy" }, arrived: new Set(["in"]), memory: settling.memory!, now: clock + 1500 }));
  assert.equal(typing.out, undefined, "another keystroke starts the quiet again");
  const settled = w.evaluate(ctxOf("watch", { in: { in: "xy" }, memory: typing.memory!, now: clock + 3500 }));
  assert.equal((settled.out!.out as { value: string }).value, "xy");
});

test("split: a note's words as rows, one per line; blank lines dropped, list markers off, a task's box as done; or by a separator", () => {
  const r = NODE_OPS.split.evaluate(ctxOf("split", { in: { in: "Line 2 running normally.\n\n- URGENT: door seal\n- [x] checked the pump\n- [ ] order gaskets\n" } }));
  assert.deepEqual(r.out!.out, [
    { line: "Line 2 running normally.", n: 1 },
    { line: "URGENT: door seal", n: 2 },
    { line: "checked the pump", n: 3, done: true },
    { line: "order gaskets", n: 4, done: false },
  ]);
  assert.equal(r.why, "4 rows from “Shift notes”");
  const bySep = NODE_OPS.split.evaluate(ctxOf("split", { params: { by: "separator", separator: ";" }, in: { in: "a; b;; c" } }));
  assert.deepEqual((bySep.out!.out as Array<{ line: string }>).map((x) => x.line), ["a", "b", "c"]);
  assert.equal(NODE_OPS.split.evaluate(ctxOf("split", { in: { in: [1, 2] } })).status, "error");
});

test("filter: the table lens's own clauses; says how many pass, and an unreadable clause is an error", () => {
  const rows = [
    { name: "a", status: "open" },
    { name: "b", status: "done" },
    { name: "c", status: "open" },
  ];
  const r = NODE_OPS.filter.evaluate(ctxOf("filter", { params: { where: "status = open" }, in: { in: rows } }));
  assert.deepEqual((r.out!.out as Array<{ name: string }>).map((x) => x.name), ["a", "c"]);
  assert.equal(r.why, "2 of 3 rows pass `status = open`");
  assert.equal(NODE_OPS.filter.evaluate(ctxOf("filter", { params: { where: "status" }, in: { in: rows } })).status, "error");
  assert.equal(NODE_OPS.filter.evaluate(ctxOf("filter", {})).out, undefined, "nothing on its input: held");
});

test("gate: then while the condition holds, else while it doesn't, the other branch cleared; a second input can be the test", () => {
  const g = NODE_OPS.gate;
  const yes = g.evaluate(ctxOf("gate", { params: { if: "value > 3" }, in: { in: 5 } }));
  assert.deepEqual(yes.out, { then: 5, else: undefined });
  const no = g.evaluate(ctxOf("gate", { params: { if: "value > 3" }, in: { in: 2 } }));
  assert.deepEqual(no.out, { then: undefined, else: 2 });
  const byWhen = g.evaluate(ctxOf("gate", { params: { if: "" }, in: { in: "payload", when: "no" }, wired: new Set(["in", "when"]) }));
  assert.deepEqual(byWhen.out, { then: undefined, else: "payload" });
});

test("timer: a tick at once, held until the next, then from now (never a backlog); under 10 s is held to 10 s", () => {
  const t = NODE_OPS.timer;
  assert.equal(nodeParams("timer", { every: 1 }).every, 10);
  const a = t.evaluate(ctxOf("timer", { params: { every: 60 }, wired: new Set() }));
  assert.deepEqual((a.out!.tick as { n: number }).n, 1);
  assert.equal(a.wake, clock + 60_000);
  const held = t.evaluate(ctxOf("timer", { params: { every: 60 }, wired: new Set(), memory: a.memory!, now: clock + 30_000 }));
  assert.equal(held.out, undefined);
  assert.match(held.why, /next tick at 12:01:00/);
  const late = t.evaluate(ctxOf("timer", { params: { every: 60 }, wired: new Set(), memory: a.memory!, now: clock + 600_000 }));
  assert.equal((late.out!.tick as { n: number }).n, 2, "ten minutes late is one tick, not ten");
  assert.equal(late.wake, clock + 660_000);
  const passes = t.evaluate(ctxOf("timer", { params: { every: 60 }, in: { in: "again" } }));
  assert.equal(passes.out!.tick, "again", "with an input wired, each tick passes it on");
});

test("collect, count, merge, pick, template: held and fired", () => {
  const c1 = NODE_OPS.collect.evaluate(ctxOf("collect", { in: { in: "one" }, arrived: new Set(["in"]) }));
  const c2 = NODE_OPS.collect.evaluate(ctxOf("collect", { in: { in: "two" }, arrived: new Set(["in"]), memory: c1.memory! }));
  assert.deepEqual(c2.out!.out, ["one", "two"]);
  assert.equal(NODE_OPS.collect.evaluate(ctxOf("collect", { in: { in: "two" }, memory: c2.memory! })).out, undefined);
  let mem = {};
  for (let i = 0; i < 205; i++) mem = NODE_OPS.collect.evaluate(ctxOf("collect", { in: { in: i }, arrived: new Set(["in"]), memory: mem })).memory!;
  assert.equal((mem as { items: number[] }).items.length, 200);
  assert.equal((mem as { items: number[] }).items[0], 5, "newest last, the oldest went");

  assert.equal(NODE_OPS.count.evaluate(ctxOf("count", { in: { in: [1, 2, 3] } })).out!.out, 3);
  const n1 = NODE_OPS.count.evaluate(ctxOf("count", { params: { of: "arrivals" }, in: { in: "x" }, arrived: new Set(["in"]) }));
  assert.equal(n1.out!.out, 1);
  assert.equal(NODE_OPS.count.evaluate(ctxOf("count", { params: { of: "arrivals" }, in: { in: "x" }, memory: n1.memory! })).out, undefined);

  const ins = [
    { from: "A", value: [{ k: 1 }], arrived: false },
    { from: "B", value: [{ k: 2 }], arrived: true },
  ];
  assert.deepEqual(NODE_OPS.merge.evaluate(ctxOf("merge", { params: { mode: "join" }, in: { in: ins } })).out!.out, [{ k: 1 }, { k: 2 }], "joined in wire order");
  assert.deepEqual(NODE_OPS.merge.evaluate(ctxOf("merge", { in: { in: ins } })).out!.out, [{ k: 2 }], "latest: the one that changed");
  assert.equal(NODE_OPS.merge.evaluate(ctxOf("merge", { in: { in: ins.map((i) => ({ ...i, arrived: false })) } })).out, undefined);

  const order = { lines: [{ qty: 2 }, { qty: 5 }] };
  assert.deepEqual(NODE_OPS.pick.evaluate(ctxOf("pick", { params: { path: "lines.qty" }, in: { in: order } })).out!.out, [2, 5]);
  assert.match(NODE_OPS.pick.evaluate(ctxOf("pick", { params: { path: "nope" }, in: { in: order } })).why, /nothing at `nope`/);
  const t = NODE_OPS.template.evaluate(ctxOf("template", { params: { text: "{name} is {status}" }, in: { in: [{ name: "Pump", status: "ok" }, { name: "Fan", status: "down" }] } }));
  assert.equal(t.out!.out, "Pump is ok\nFan is down");
});

// ---------- on a board ----------

function freshBoard(name: string) {
  const id = createBoardRow(name);
  const sec = editBoard(id, "test", (doc) => appendSection(doc, "Section 1"));
  return { id, sec };
}
const mapsOf = (id: string) => boardMaps(getBoard(id).doc);
function addNode(board: string, sectionId: string, op: NodeOp, params: Record<string, string | number> = {}, name: string = op): PanelDoc {
  const p = { id: uid("pnl"), kind: "panel", panel: "node", sectionId, name, x: 0, y: 0, float: false, bornAt: Date.now(), w: 220, h: 112, ports: nodePorts(op), logic: { op, params: nodeParams(op, params) } } as PanelDoc;
  editBoard(board, "person", (doc) => boardMaps(doc).objects.set(p.id, p));
  return p;
}
function addTable(board: string, sectionId: string, name: string): TableDoc {
  const t: TableDoc = { id: uid("tbl"), kind: "table", sectionId, name, x: 0, y: 0, float: false, bornAt: Date.now(), cols: 4, rows: 6 };
  editBoard(board, "person", (doc) => {
    boardMaps(doc).objects.set(t.id, t);
    setTableCells(doc, t.id, {});
  });
  return t;
}
function addNoteCard(board: string, sectionId: string, text: string) {
  const id = uid("note");
  editBoard(board, "person", (doc) => putNote(doc, { id, kind: "note", sectionId, name: "Shift notes", x: 0, y: 0, float: false, bornAt: Date.now(), w: 300, h: 200, text }));
  return id;
}
let seq = 0;
function wire(board: string, from: string, fromPort: string, to: string, toPort: string): LinkDoc {
  // link ids carry the order they were made in
  const l: LinkDoc = { id: `lnk_${String(++seq).padStart(6, "0")}`, from: { panel: from, port: fromPort }, to: { panel: to, port: toPort } };
  editBoard(board, "person", (doc) => boardMaps(doc).links.set(l.id, l));
  return l;
}
const stateOf = (board: string, id: string) => mapsOf(board).flows.get(id) as NodeState | undefined;
const outOf = (board: string, id: string, port = "out") => (mapsOf(board).objects.get(id) as PanelDoc).outputs?.[port];

test("note → split → filter → table: only the urgent line arrives; an edit flows through, the same words again move nothing, disconnecting stops it", () => {
  const { id: b, sec } = freshBoard("Nodes e2e");
  const note = addNoteCard(b, sec.id, "all quiet");
  const split = addNode(b, sec.id, "split");
  const filter = addNode(b, sec.id, "filter", { where: "line ~ urgent" });
  const table = addTable(b, sec.id, "Urgent");
  editBoard(b, "test", (doc) => boardMaps(doc).objects.set(table.id, { ...(boardMaps(doc).objects.get(table.id) as TableDoc), feed: { columns: "n, line" } }));
  wire(b, note, NOTE_PORT, split.id, "in");
  wire(b, split.id, "out", filter.id, "in");
  const last = wire(b, filter.id, "out", table.id, TABLE_PORT);
  fill(b);
  assert.equal(stateOf(b, split.id)!.why, "1 row from “Shift notes”");
  assert.equal(stateOf(b, filter.id)!.why, "0 of 1 row pass `line ~ urgent`");
  editBoard(b, "person", (doc) => setNoteText(doc, note, "all quiet\n\nURGENT: door seal"));
  fill(b);
  assert.equal(stateOf(b, split.id)!.why, "2 rows from “Shift notes”");
  assert.equal(stateOf(b, filter.id)!.why, "1 of 2 rows pass `line ~ urgent`");
  const rows = tableRows(getBoard(b).doc, mapsOf(b).objects.get(table.id) as TableDoc);
  assert.deepEqual(rows, [["n", "line"], ["2", "URGENT: door seal"]]);
  assert.ok(!rows.flat().includes("all quiet"), "the line that doesn't say urgent isn't in the table");
  // the same words again: nothing moves
  const sv = Y.encodeStateVector(getBoard(b).doc);
  editBoard(b, "person", (doc) => setNoteText(doc, note, "all quiet\n\nURGENT: door seal"));
  fill(b);
  assert.deepEqual(Y.encodeStateVector(getBoard(b).doc), sv, "an unchanged edit writes nothing");
  assert.equal(stateOf(b, filter.id)!.fired, 2);
  // disconnected: an edit no longer arrives
  editBoard(b, "person", (doc) => boardMaps(doc).links.delete(last.id));
  editBoard(b, "person", (doc) => setNoteText(doc, note, "URGENT again"));
  fill(b);
  assert.deepEqual(tableRows(getBoard(b).doc, mapsOf(b).objects.get(table.id) as TableDoc), rows, "the table keeps what it had");
  assert.equal(mapsOf(b).flows.get(table.id)!.status, "unfed");
});

test("a note a node writes wakes the node that reads it in the same pass; a node that writes the note it reads is a loop", () => {
  const { id: b, sec } = freshBoard("Nodes through a note");
  const src = addNoteCard(b, sec.id, "a\nb\nc");
  const mid = addNoteCard(b, sec.id, "");
  // made last-first, so the order made isn't the order they flow in
  const count = addNode(b, sec.id, "count");
  const again = addNode(b, sec.id, "split");
  const split = addNode(b, sec.id, "split");
  const tpl = addNode(b, sec.id, "template", { text: "{line}" });
  wire(b, src, NOTE_PORT, split.id, "in");
  wire(b, split.id, "out", tpl.id, "in");
  wire(b, tpl.id, "out", mid, NOTE_PORT);
  wire(b, mid, NOTE_PORT, again.id, "in");
  wire(b, again.id, "out", count.id, "in");
  fill(b);
  assert.equal(noteTextOf(getBoard(b).doc, { id: mid }), "a\nb\nc");
  assert.equal(outOf(b, count.id), 3, "the count read the note's new words in the same pass: 3 lines");
  // a node writing the note it reads: an error on it, and nothing spins
  const echo = addNoteCard(b, sec.id, "x");
  const loop = addNode(b, sec.id, "pick", {}, "Echo");
  wire(b, echo, NOTE_PORT, loop.id, "in");
  wire(b, loop.id, "out", echo, NOTE_PORT);
  fill(b);
  assert.equal(stateOf(b, loop.id)!.status, "error");
  assert.match(stateOf(b, loop.id)!.why, /feed each other in a loop/);
});


test("the pass order: a long chain settles in one pass; a loop evaluates nothing and can't spin", () => {
  const { id: b, sec } = freshBoard("Nodes order");
  const note = addNoteCard(b, sec.id, "x");
  // made last-first, so made order isn't wire order
  const picks = Array.from({ length: 12 }, () => addNode(b, sec.id, "pick")).reverse();
  wire(b, note, NOTE_PORT, picks[0].id, "in");
  for (let i = 1; i < picks.length; i++) wire(b, picks[i - 1].id, "out", picks[i].id, "in");
  fill(b);
  assert.equal(outOf(b, picks[picks.length - 1].id), "x", "one pass carries it to the end of the chain");

  const a = addNode(b, sec.id, "pick", {}, "A");
  const c = addNode(b, sec.id, "pick", {}, "C");
  const after = addNode(b, sec.id, "pick", {}, "After");
  wire(b, note, NOTE_PORT, a.id, "in");
  wire(b, a.id, "out", c.id, "in");
  wire(b, c.id, "out", a.id, "in");
  wire(b, c.id, "out", after.id, "in");
  const t0 = performance.now();
  fill(b);
  assert.ok(performance.now() - t0 < 20_000);
  assert.equal(stateOf(b, a.id)!.status, "error");
  assert.match(stateOf(b, a.id)!.why, /feed each other in a loop/);
  assert.equal(stateOf(b, c.id)!.status, "error");
  assert.equal(stateOf(b, after.id)!.status, "held");
  assert.equal(outOf(b, a.id), undefined, "nothing in the loop was evaluated");
});

test("merge joins in the order its wires were made; a gate's other branch is cleared when it flips", () => {
  const { id: b, sec } = freshBoard("Nodes merge");
  const t1 = addTable(b, sec.id, "One");
  const t2 = addTable(b, sec.id, "Two");
  editBoard(b, "person", (doc) => {
    setTableCells(doc, t1.id, { "0,0": "k", "0,1": "one" });
    setTableCells(doc, t2.id, { "0,0": "k", "0,1": "two" });
  });
  const merge = addNode(b, sec.id, "merge", { mode: "join" });
  wire(b, t2.id, TABLE_PORT, merge.id, "in");
  wire(b, t1.id, TABLE_PORT, merge.id, "in");
  fill(b);
  assert.deepEqual(outOf(b, merge.id), [{ k: "two" }, { k: "one" }]);

  const note = addNoteCard(b, sec.id, "5");
  const gate = addNode(b, sec.id, "gate", { if: "value > 3" });
  wire(b, note, NOTE_PORT, gate.id, "in");
  fill(b);
  assert.equal(outOf(b, gate.id, "then"), "5");
  assert.equal(outOf(b, gate.id, "else"), undefined);
  editBoard(b, "person", (doc) => setNoteText(doc, note, "2"));
  fill(b);
  assert.equal(outOf(b, gate.id, "then"), undefined, "then is cleared, so what hangs off it stops being lit");
  assert.equal(outOf(b, gate.id, "else"), "2");
});

test("budgets: an out value over 200 records is an error and isn't written; a pass evaluates at most its cap", () => {
  const { id: b, sec } = freshBoard("Nodes budget");
  const big = addTable(b, sec.id, "Big");
  const cells: Record<string, string> = { "0,0": "n" };
  for (let i = 1; i <= 300; i++) cells[`0,${i}`] = String(i);
  editBoard(b, "person", (doc) => setTableCells(doc, big.id, cells));
  const f = addNode(b, sec.id, "filter");
  wire(b, big.id, TABLE_PORT, f.id, "in");
  fill(b);
  assert.equal(stateOf(b, f.id)!.status, "error");
  assert.match(stateOf(b, f.id)!.why, /300 records is more than a port carries \(200\)/);
  assert.equal(outOf(b, f.id), undefined);
  assert.equal(NODE_PASS_MAX, 500);
  // 501 nodes: the pass runs 500 and says so on the last, quickly
  const { id: big2, sec: s2 } = freshBoard("Nodes 501");
  const many: PanelDoc[] = [];
  editBoard(big2, "person", (doc) => {
    for (let i = 0; i < NODE_PASS_MAX + 1; i++) {
      const p = { id: `pnl_many_${String(i).padStart(4, "0")}`, kind: "panel", panel: "node", sectionId: s2.id, name: `n${i}`, x: 0, y: 0, float: false, bornAt: i, w: 220, h: 112, ports: nodePorts("pick"), logic: { op: "pick", params: nodeParams("pick", {}) } } as PanelDoc;
      boardMaps(doc).objects.set(p.id, p);
      many.push(p);
    }
  });
  const t0 = performance.now();
  fill(big2);
  assert.ok(performance.now() - t0 < 20_000, `a pass over 501 nodes took ${Math.round(performance.now() - t0)} ms`);
  assert.equal(stateOf(big2, many[NODE_PASS_MAX - 1].id)!.status, "idle", "the 500th ran");
  assert.equal(stateOf(big2, many[NODE_PASS_MAX].id)!.status, "error");
  assert.match(stateOf(big2, many[NODE_PASS_MAX].id)!.why, /more nodes than one pass runs \(500/);
});

test("a timer on the server: unwired it never ticks; wired it ticks, holds, ticks again; after a restart no backlog", () => {
  const { id: b, sec } = freshBoard("Nodes timer");
  const timer = addNode(b, sec.id, "timer", { every: 60 });
  fill(b);
  assert.equal(outOf(b, timer.id, "tick"), undefined);
  assert.equal(stateOf(b, timer.id)!.status, "idle");
  assert.match(stateOf(b, timer.id)!.why, /doesn't tick/);
  const count = addNode(b, sec.id, "count", { of: "arrivals" });
  const note = addNoteCard(b, sec.id, "");
  wire(b, timer.id, "tick", count.id, "in");
  wire(b, count.id, "out", note, NOTE_PORT);
  fill(b);
  assert.equal(noteTextOf(getBoard(b).doc, { id: note }), "1");
  clock += 30_000;
  fill(b);
  assert.equal(noteTextOf(getBoard(b).doc, { id: note }), "1", "not yet");
  clock += 30_000;
  fill(b);
  assert.equal(noteTextOf(getBoard(b).doc, { id: note }), "2");
  // a socket-written interval under 10 s is held to 10 s when it runs
  editBoard(b, "person", (doc) => {
    const o = boardMaps(doc).objects.get(timer.id) as PanelDoc;
    boardMaps(doc).objects.set(o.id, { ...o, logic: { ...o.logic!, params: { every: 1 } } });
  });
  clock += 5_000;
  fill(b);
  assert.equal(noteTextOf(getBoard(b).doc, { id: note }), "2", "5 s later is still under its 10 s floor");
  // a restart: memory is read back from the server's store; ten minutes later is one tick, not sixty
  dropNodeCache();
  assert.equal((nodeMemoryOf(b, timer.id) as { n: number }).n, 2);
  clock += 600_000;
  fill(b);
  assert.equal(noteTextOf(getBoard(b).doc, { id: note }), "3");
  assert.equal((nodeMemoryOf(b, timer.id) as { n: number }).n, 3);
});

test("a node's memory is off the board, kept by the server, and goes when the card is taken off", () => {
  const { id: b, sec } = freshBoard("Nodes memory");
  const note = addNoteCard(b, sec.id, "first");
  const collect = addNode(b, sec.id, "collect");
  wire(b, note, NOTE_PORT, collect.id, "in");
  fill(b);
  editBoard(b, "person", (doc) => setNoteText(doc, note, "second"));
  fill(b);
  assert.deepEqual((nodeMemoryOf(b, collect.id) as { items: string[] }).items, ["first", "second"]);
  for (const s of mapsOf(b).flows.values()) assert.deepEqual(Object.keys(s).sort(), ["at", "fired", "status", "why"], "the board's state map holds only status, why, fired, at");
  // after a restart, the same words don't arrive again
  dropNodeCache();
  fill(b);
  assert.deepEqual((nodeMemoryOf(b, collect.id) as { items: string[] }).items, ["first", "second"]);
  // Clear (set_node reset) empties it once
  editBoard(b, "person", (doc) => {
    const o = boardMaps(doc).objects.get(collect.id) as PanelDoc;
    boardMaps(doc).objects.set(o.id, { ...o, logic: { ...o.logic!, reset: 1 } });
  });
  editBoard(b, "person", (doc) => setNoteText(doc, note, "third"));
  fill(b);
  assert.deepEqual(outOf(b, collect.id), ["third"]);
  editBoard(b, "person", (doc) => boardMaps(doc).objects.delete(collect.id));
  assert.equal(nodeMemoryOf(b, collect.id), undefined);
});

test("a section collects: each change a note card there, up to 50; full, it says so and nothing is taken off", () => {
  const { id: b, sec } = freshBoard("Nodes section");
  const inbox = editBoard(b, "test", (doc) => appendSection(doc, "Inbox"));
  const note = addNoteCard(b, sec.id, "0");
  const watch = addNode(b, sec.id, "watch", { settle: 0 }, "Changes");
  const tpl = addNode(b, sec.id, "template", { text: "change {n}: {value}" });
  wire(b, note, NOTE_PORT, watch.id, "in");
  wire(b, watch.id, "out", tpl.id, "in");
  wire(b, tpl.id, "out", inbox.id, SECTION_COLLECT_PORT);
  fill(b);
  const inInbox = () => [...mapsOf(b).objects.values()].filter((o) => o.sectionId === inbox.id);
  assert.equal(inInbox().length, 1);
  assert.equal(noteTextOf(getBoard(b).doc, inInbox()[0] as { id: string }), "change 1: 0");
  for (let i = 1; i <= 55; i++) {
    editBoard(b, "person", (doc) => setNoteText(doc, note, String(i)));
    fill(b);
  }
  assert.equal(inInbox().length, 50);
  assert.match(stateOf(b, tpl.id)!.why, /Inbox is full: 50 of 50/);
});

test("the flow examples: the shift notes split and filtered into a table, only the urgent line; a timer counted into a note", async () => {
  const { id: b } = freshBoard("Nodes examples");
  const out = (await runTool({ ...ctx, boardId: b }, "lay_flow_examples", { request_id: "ex" })) as { cards: string[] };
  fill(b);
  const objs = out.cards.map((id) => mapsOf(b).objects.get(id)!);
  const urgent = objs.find((o) => o.name.startsWith("Urgent"))! as TableDoc;
  const rows = tableRows(getBoard(b).doc, urgent);
  assert.deepEqual(rows, [["n", "line"], ["2", "URGENT: chamber 3 door seal is leaking."]]);
  const ticks = objs.find((o) => o.name.startsWith("How many ticks"))!;
  assert.equal(noteTextOf(getBoard(b).doc, ticks as { id: string }), "1");
});

test("a timer's wake runs only for a board open on the server; a closed board's timer waits", async () => {
  const { id: b, sec } = freshBoard("Nodes closed");
  const timer = addNode(b, sec.id, "timer", { every: 10 });
  const note = addNoteCard(b, sec.id, "");
  wire(b, timer.id, "tick", note, NOTE_PORT);
  fill(b);
  assert.equal((nodeMemoryOf(b, timer.id) as { n: number }).n, 1);
  assert.ok(pendingWakes().has(b), "it asked to be woken at its next tick");
  // open: its wake runs it
  clock += 10_000;
  assert.ok(runWakes().includes(b));
  await new Promise((res) => setTimeout(res, 120));
  assert.equal((nodeMemoryOf(b, timer.id) as { n: number }).n, 2);
  // closed (no longer open on the server): its wake runs nothing
  getBoard(b).doc.destroy();
  clock += 10_000;
  assert.ok(!runWakes().includes(b));
  await new Promise((res) => setTimeout(res, 120));
  assert.equal((nodeMemoryOf(b, timer.id) as { n: number }).n, 2, "no tick for a board that isn't open");
});

// ---------- invariants ----------

test("a node's state can't be forged over a socket: `flows` is the server's map, put back", () => {
  assert.ok((SERVER_MAPS as readonly string[]).includes("flows"));
  const { id: b, sec } = freshBoard("Nodes forged");
  const note = addNoteCard(b, sec.id, "x");
  const n = addNode(b, sec.id, "pick");
  wire(b, note, NOTE_PORT, n.id, "in");
  fill(b);
  const real = stateOf(b, n.id)!;
  const board = getBoard(b);
  const fake = {} as never;
  board.conns.set(fake, { user: ada } as never);
  const peer = new Y.Doc();
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(board.doc));
  peer.getMap("flows").set(n.id, { status: "ok", why: "forged", fired: 999, at: 1 });
  Y.applyUpdate(board.doc, Y.encodeStateAsUpdate(peer), fake);
  board.conns.delete(fake);
  assert.deepEqual(stateOf(b, n.id), real);
});

test("a viewer can't add or set a node; add_node and set_node replay on the same request_id", async () => {
  const { id: b } = freshBoard("Nodes tools");
  const c = { ...ctx, boardId: b };
  const made = (await runTool(c, "add_node", { op: "timer", params: { every: 3 }, request_id: "n1" })) as { id: string; params: { every: number } };
  assert.equal(made.params.every, 10, "a timer under 10 s is held to 10 s");
  const again = (await runTool(c, "add_node", { op: "timer", request_id: "n1" })) as { id: string };
  assert.equal(again.id, made.id);
  assert.equal([...mapsOf(b).objects.values()].filter((o) => o.kind === "panel" && o.panel === "node").length, 1);
  const card = mapsOf(b).objects.get(made.id) as PanelDoc;
  assert.deepEqual(card.ports.map((p) => p.id), ["in", "tick"], "its ports are its op's, by name");
  await runTool(c, "set_node", { card: made.id, paused: true, request_id: "s1" });
  assert.equal((mapsOf(b).objects.get(made.id) as PanelDoc).logic!.paused, true);
  await runTool(c, "set_node", { card: made.id, paused: false, request_id: "s1" });
  assert.equal((mapsOf(b).objects.get(made.id) as PanelDoc).logic!.paused, true, "the same request_id is the first call's result");

  runSql("insert or ignore into users (id, email, name, color, role, created_at) values (?, ?, ?, ?, 'viewer', ?)", "vic", "vic@formindustries.com", "Vic", "#325bb4", Date.now());
  const v = { boardId: b, actor: "Vic", userId: "vic" };
  await assert.rejects(() => runTool(v, "add_node", { op: "watch" }), /View only/);
  await assert.rejects(() => runTool(v, "set_node", { card: made.id, paused: false }), /View only/);
  const read = (await runTool(v, "describe_nodes", {})) as { ops: Array<{ op: string }> };
  assert.deepEqual(read.ops.map((o) => o.op), ["split", "watch", "filter", "gate", "timer", "collect", "merge", "count", "pick", "template"], "a viewer reads the op table");
});

test("connect lets a note, a table or a section meet a node, and refuses a port a node doesn't have", async () => {
  const { id: b, sec } = freshBoard("Nodes connect");
  const c = { ...ctx, boardId: b };
  const note = addNoteCard(b, sec.id, "hello");
  const out = addNoteCard(b, sec.id, "");
  const w = (await runTool(c, "add_node", { op: "template", params: { text: "said: {value}" } })) as { id: string };
  await runTool(c, "connect", { from_panel: note, from_port: "text", to_panel: w.id, to_port: "in" });
  await runTool(c, "connect", { from_panel: w.id, from_port: "out", to_panel: out, to_port: "text" });
  await runTool(c, "connect", { from_panel: w.id, from_port: "out", to_panel: "Section 1", to_port: "collect" });
  await assert.rejects(() => runTool(c, "connect", { from_panel: w.id, from_port: "nope", to_panel: out, to_port: "text" }), /has no out port “nope”/);
  const links = [...mapsOf(b).links.values()];
  assert.ok(links.some((l) => l.to.panel === sec.id && l.to.port === SECTION_COLLECT_PORT));
  fill(b);
  assert.equal(noteTextOf(getBoard(b).doc, { id: out }), "said: hello");
});

test("an idle board: a flow pass writes nothing, with no node and with idle nodes; 50 nodes cost little", () => {
  const { id: b, sec } = freshBoard("Nodes idle");
  addTable(b, sec.id, "T");
  const doc = getBoard(b).doc;
  let sv = Y.encodeStateVector(doc);
  fill(b);
  assert.deepEqual(Y.encodeStateVector(doc), sv, "no node: nothing new");
  const note = addNoteCard(b, sec.id, "steady");
  const ops: NodeOp[] = ["watch", "filter", "gate", "collect", "merge", "count", "pick", "template", "timer"];
  let prev = note;
  let prevPort: string = NOTE_PORT;
  for (let i = 0; i < 50; i++) {
    const op = ops[i % ops.length] === "timer" ? "pick" : ops[i % ops.length];
    const n = addNode(b, sec.id, op, op === "watch" ? { settle: 0 } : {});
    wire(b, prev, prevPort, n.id, "in");
    prev = n.id;
    prevPort = op === "gate" ? "then" : "out";
  }
  fill(b);
  fill(b);
  sv = Y.encodeStateVector(doc);
  const runs = 20;
  let per = Infinity; // the quickest pass: the others may hold a pause of the computer's
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fill(b);
    per = Math.min(per, performance.now() - t0);
  }
  assert.deepEqual(Y.encodeStateVector(doc), sv, "idle nodes: a pass writes nothing");
  console.log(`  an idle pass over 50 wired nodes: ${per.toFixed(2)} ms (the quickest of ${runs} passes)`);
  assert.ok(per < 50, `an idle pass took ${per} ms`);
  assert.equal(fetched, 0, "nothing reached the network");
});

test("a pass out of time says so on the nodes it didn't reach, and the next one puts them right", () => {
  const { id: b, sec } = freshBoard("Nodes out of time");
  const note = addNoteCard(b, sec.id, "steady");
  const n = addNode(b, sec.id, "count");
  wire(b, note, NOTE_PORT, n.id, "in");
  fill(b);
  const was = stateOf(b, n.id)!;
  assert.equal(was.status, "ok");
  const out = (mapsOf(b).objects.get(n.id) as PanelDoc).outputs;
  setNodePassMs(-1);
  try {
    fill(b);
  } finally {
    setNodePassMs(60_000);
  }
  assert.equal(stateOf(b, n.id)!.status, "error");
  assert.match(stateOf(b, n.id)!.why, /or 250 ms\): it wasn't evaluated/);
  assert.deepEqual((mapsOf(b).objects.get(n.id) as PanelDoc).outputs, out, "what it gave stays");
  fill(b);
  assert.deepEqual({ ...stateOf(b, n.id)!, at: 0 }, { ...was, at: 0 }, "as it was");
});

// ---------- an op's output is bounded while it is built ----------

/**
 * A call and what it takes: done again while it is over `limit` (10 times at most), and the quickest counts. What is
 * slow is slow every time; a busy computer's pause isn't.
 */
function quickest<T>(limit: number, f: () => T): { r: T; ms: number } {
  let r!: T;
  let ms = Infinity;
  for (let i = 0; i < 10 && ms >= limit; i++) {
    const t0 = performance.now();
    r = f();
    ms = Math.min(ms, performance.now() - t0);
  }
  return { r, ms };
}

/** an op's evaluation, timed */
const timed = (op: NodeOp, limit: number, over: Partial<NodeCtx>) => quickest(limit, () => NODE_OPS[op].evaluate(ctxOf(op, over)));

test("budgets while built: a template naming a large field many times, a split of a very long text and a merge of large lists end in the error quickly, with no huge output", () => {
  // 50 records, each with a 64 KB field the template names 64 times
  const big = "x".repeat(64 * 1024);
  const recs = Array.from({ length: 50 }, (_, i) => ({ n: i, big }));
  const tpl = timed("template", 100, { params: { text: "{big}".repeat(64) }, in: { in: recs } });
  assert.equal(tpl.r.status, "error");
  assert.equal(tpl.r.out, undefined, "the result is the error, not a huge string");
  assert.match(tpl.r.why, /too much to pass on: its text of over 256 KB is more than a port carries/);
  assert.ok(tpl.ms < 100, `the template stopped in ${tpl.ms.toFixed(1)} ms`);
  // a field's words are cut to their stated length, so one line with a long field still fits
  const one = NODE_OPS.template.evaluate(ctxOf("template", { params: { text: "{big}" }, in: { in: [{ big: "y".repeat(100_000) }] } }));
  assert.equal((one.out!.out as string).length, P.NODE_FIELD_MAX);

  // 2,000,000 lines, and one line of 5 MB
  for (const text of ["a\n".repeat(2_000_000), "x".repeat(5_000_000)]) {
    const s = timed("split", 100, { in: { in: text } });
    assert.equal(s.r.status, "error");
    assert.equal(s.r.out, undefined);
    assert.match(s.r.why, /too much to pass on: over (200 rows|256 KB of words) is more than a port carries/);
    assert.ok(s.ms < 100, `the split stopped in ${s.ms.toFixed(1)} ms`);
  }

  // three lists of 100,000 records, joined
  const list = Array.from({ length: 100_000 }, (_, i) => ({ i }));
  const ins = [0, 1, 2].map((k) => ({ from: `List ${k}`, value: list, arrived: true }));
  const mg = timed("merge", 50, { params: { mode: "join" }, in: { in: ins } });
  assert.equal(mg.r.status, "error");
  assert.equal(mg.r.out, undefined);
  assert.match(mg.r.why, /over 200 records is more than a port carries/);
  assert.ok(mg.ms < 50, `the merge stopped in ${mg.ms.toFixed(1)} ms`);

  // a pick through a list, a collect of one huge arrival, a filter of more than an op reads
  const pk = timed("pick", 50, { params: { path: "i" }, in: { in: list } });
  assert.equal(pk.r.status, "error");
  assert.ok(pk.ms < 50, `the pick stopped in ${pk.ms.toFixed(1)} ms`);
  const col = NODE_OPS.collect.evaluate(ctxOf("collect", { in: { in: "z".repeat(1_000_000) }, arrived: new Set(["in"]) }));
  assert.equal(col.status, "error");
  assert.equal(col.memory, undefined, "nothing of it is kept");
  const ft = NODE_OPS.filter.evaluate(ctxOf("filter", { params: { where: "i < 3" }, in: { in: list } }));
  assert.deepEqual((ft.out!.out as Array<{ i: number }>).map((r) => r.i), [0, 1, 2]);
  assert.match(ft.why, /reads the first 5000 of 100000/);
  // and the port's own check measures a huge value only as far as its cap
  const huge = quickest(50, () => P.overBudget({ big: "q".repeat(50_000_000) }));
  assert.match(huge.r ?? "", /over 1024 KB is more than a port carries \(256 KB\)/);
  assert.ok(huge.ms < 50, `a huge value was measured in ${huge.ms.toFixed(1)} ms`);
});

test("the lens's clauses are read in one pass: long words with no operator, and long spaces before a word, read quickly", () => {
  const rows = [{ a: "1" }];
  for (const filter of [`a${" ".repeat(20_000)}b`, `a = 1${" ".repeat(20_000)}andx`, `${"a ".repeat(10_000)}`]) {
    const { r: lens, ms } = quickest(100, () => P.applyLens(rows, { filter }));
    assert.ok(ms < 100, `a lens of ${filter.length} characters read in ${ms.toFixed(1)} ms`);
    assert.ok(lens.error || lens.records, "it says what it read");
  }
  // the same reading as before: clauses at ; or " and ", the first operator after the column, quotes off the value
  assert.deepEqual(P.parseFilter(`status = open; qty>=3 AND\tname ~ "motor"`).clauses, [
    { key: "status", op: "=", value: "open" },
    { key: "qty", op: ">=", value: "3" },
    { key: "name", op: "~", value: "motor" },
  ]);
  assert.deepEqual(P.parseFilter("a != b").clauses, [{ key: "a", op: "!=", value: "b" }]);
  assert.match(P.parseFilter("=5").error ?? "", /isn't a filter/);
  assert.match(P.parseFilter("status").error ?? "", /isn't a filter/);
});

// ---------- a pass over very many nodes ----------

test("a pass over 5,000 node cards in one chain, or in a ring, ends without recursion, with the cap's reason on the nodes past it", () => {
  for (const ring of [false, true]) {
    const { id: b, sec } = freshBoard(ring ? "Nodes ring" : "Nodes chain");
    const ids: string[] = [];
    editBoard(b, "person", (doc) => {
      const bm = boardMaps(doc);
      for (let i = 0; i < 5000; i++) {
        const id = `pnl_long_${String(i).padStart(5, "0")}`;
        bm.objects.set(id, { id, kind: "panel", panel: "node", sectionId: sec.id, name: `n${i}`, x: 0, y: 0, float: false, bornAt: i, w: 220, h: 112, ports: nodePorts("pick"), logic: { op: "pick", params: nodeParams("pick", {}) } } as PanelDoc);
        ids.push(id);
      }
      for (let i = 1; i < 5000 + (ring ? 1 : 0); i++) {
        const id = `lnk_long_${String(i).padStart(5, "0")}`;
        bm.links.set(id, { id, from: { panel: ids[i - 1], port: "out" }, to: { panel: ids[i % 5000], port: "in" } });
      }
    });
    const t0 = performance.now();
    fill(b);
    const ms = performance.now() - t0;
    console.log(`  a pass over 5,000 nodes in a ${ring ? "ring" : "chain"}: ${Math.round(ms)} ms`);
    // a loose bound: the whole suite runs in parallel and this pass has taken 5.7 s on a crowded core (0.2 s alone); what it pins is that the pass ends, without recursion, at the cap
    assert.ok(ms < 20_000, `a pass over 5,000 nodes in a ${ring ? "ring" : "chain"} took ${Math.round(ms)} ms`);
    for (const id of [ids[NODE_PASS_MAX], ids[4999]]) {
      assert.equal(stateOf(b, id)!.status, "error");
      assert.match(stateOf(b, id)!.why, /more nodes than one pass runs \(500/);
    }
    assert.notEqual(stateOf(b, ids[0])!.status, "error", "the first ones ran");
  }
});

test("an agent's table → count → note through the tools alone: the note says the count, with no pass run by hand (the swarms of 2026-12-09)", async () => {
  const { id: b } = freshBoard("Nodes by tools");
  const agent = { boardId: b, actor: "Wren", userId: ada.id, person: false };
  const table = (await runTool(agent, "add_table", { section: "Section 1", name: "Orders", columns: ["Item", "Qty"], rows: [["Bolt", "4"], ["Nut", "9"], ["Washer", "2"]] })) as { id: string };
  const node = (await runTool(agent, "add_node", { section: "Section 1", op: "count" })) as { id: string };
  const note = (await runTool(agent, "add_note", { section: "Section 1", title: "How many", markdown: "" })) as { id: string };
  await runTool(agent, "connect", { from_panel: table.id, from_port: TABLE_PORT, to_panel: node.id, to_port: "in" });
  await runTool(agent, "connect", { from_panel: node.id, from_port: "out", to_panel: note.id, to_port: NOTE_PORT });
  for (let i = 0; i < 400 && noteTextOf(getBoard(b).doc, { id: note.id }) !== "3"; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal((mapsOf(b).objects.get(node.id) as PanelDoc).outputs?.out, 3, "the node counted the rows");
  assert.equal(noteTextOf(getBoard(b).doc, { id: note.id }), "3", "and the note wired from it says so");
});
