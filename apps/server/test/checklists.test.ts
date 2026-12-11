/**
 * Checklist cards (2026-12-10; checklists.ts, protocol checklists.ts): rules and checks as a stack of cards.
 *  - add_checklist makes the card with its items and a `rows` port; a wire from it fills a table;
 *  - who added an item and who set its state is the session's, never the request's (a person by id, an agent by name);
 *  - a viewer reads, and is refused every write;
 *  - the same request_id makes nothing twice; taking an item off needs confirm;
 *  - a socket can't write the `checklists` map.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-checklists-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_STARTER_DIR = "";

const { createBoardRow, getBoard, closeBoards } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { runTool } = await import("../src/tools.ts");
const { tableRows } = await import("../src/machineio.ts");
const { stopFlows } = await import("../src/flows.ts");
const { appendSection, boardMaps, CHECKLIST_PORT, TABLE_PORT } = await import("@foundation/protocol");
import type { CheckItem, TableDoc } from "@foundation/protocol";

after(() => {
  stopFlows();
  closeBoards();
});

const boss = upsertUser("boss@formindustries.com", "Boss");
const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const vic = upsertUser("vic@formindustries.com", "Vic");
const person = (boardId: string, u = ada) => ({ boardId, actor: u.name, userId: u.id, person: true });
const agent = (boardId: string) => ({ boardId, actor: "Tern", userId: ada.id });

function grid(name: string) {
  const id = createBoardRow(name);
  const doc = getBoard(id).doc;
  doc.transact(() => appendSection(doc, "Certification"));
  return id;
}

const ITEMS = [
  { kind: "rule", group: "Critical parts", title: "Every critical part has a datasheet before submission.", applies_to: "critical parts", source: { label: "Standards", url: "https://partform.example/standards" } },
  { kind: "check", group: "UL 60335-2-40", title: "Refrigerant charge is stated on the nameplate.", applies_to: "A7 outdoor unit" },
  { kind: "rule", title: "A change to a listed part reopens its programme." },
];
type Answer = { card: string; items: CheckItem[]; counts: Record<string, number>; item?: CheckItem };

test("add_checklist makes the card, its items and a rows port; a wire from it fills a table", async () => {
  const b = grid("Make");
  const made = (await runTool(agent(b), "add_checklist", { name: "Certification rules", section: "Certification", items: ITEMS, from: { label: "PartForm · Standards", url: "https://partform.example/standards" } })) as Answer;
  assert.equal(made.items.length, 3);
  assert.deepEqual(made.counts.open, 3);
  const m = boardMaps(getBoard(b).doc);
  const card = m.objects.get(made.card) as { panel: string; ports: Array<{ id: string; dir: string }>; checks?: { from?: { label: string } } };
  assert.equal(card.panel, "checklist");
  assert.deepEqual(card.ports.map((p) => [p.id, p.dir]), [[CHECKLIST_PORT, "out"]]);
  assert.equal(card.checks?.from?.label, "PartForm · Standards");
  assert.equal(m.checklists.get(made.card)!.length, 3);
  assert.deepEqual(made.items[0].addedBy, { name: "Ada Lovelace's agent", id: null, kind: "agent" }, "the session's name, not the request's");

  const t = (await runTool(person(b), "add_table", { name: "As rows", section: "Certification", columns: ["a"], rows: [] })) as { id: string };
  await runTool(person(b), "connect", { from_panel: made.card, from_port: CHECKLIST_PORT, to_panel: t.id, to_port: TABLE_PORT });
  const rows = () => tableRows(getBoard(b).doc, boardMaps(getBoard(b).doc).objects.get(t.id) as TableDoc);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(rows()[0][0], "Kind");
  assert.equal(rows().length, 4, "a header and three items");
  // a state set later follows down the wire
  await runTool(person(b), "set_checklist_item", { card: made.card, item: made.items[0].id, state: "pass" });
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(rows().some((r) => r.includes("Passes")));
});

test("who set a state is the session's, never the request's", async () => {
  const b = grid("Who");
  const made = (await runTool(agent(b), "add_checklist", { name: "Rules", items: ITEMS })) as Answer;
  const set = (await runTool(person(b), "set_checklist_item", { card: made.card, item: made.items[1].id, state: "fail", note: "no nameplate yet", by: { name: "Someone else", id: "u_x" } })) as Answer;
  assert.deepEqual(set.item!.by, { name: ada.name, id: ada.id, kind: "person" });
  assert.equal(set.item!.note, "no nameplate yet");
  assert.ok(set.item!.at);
  assert.equal(set.counts.fail, 1);
  const byAgent = (await runTool(agent(b), "set_checklist_item", { card: made.card, item: made.items[2].id, state: "na" })) as Answer;
  assert.deepEqual(byAgent.item!.by, { name: "Ada Lovelace's agent", id: null, kind: "agent" });
});

test("a viewer reads a checklist and is refused every write", async () => {
  const b = grid("Viewer");
  const made = (await runTool(person(b, boss), "add_checklist", { name: "Rules", items: ITEMS })) as Answer;
  setBoardRole(boss, b, vic.id, "viewer");
  const read = (await runTool(person(b, vic), "read_checklist", { card: made.card })) as Answer;
  assert.equal(read.items.length, 3);
  await assert.rejects(() => runTool(person(b, vic), "set_checklist_item", { card: made.card, item: made.items[0].id, state: "pass" }), /View only/);
  await assert.rejects(() => runTool(person(b, vic), "add_checklist_items", { card: made.card, items: [{ title: "x" }] }), /View only/);
  await assert.rejects(() => runTool(person(b, vic), "remove_checklist_item", { card: made.card, item: made.items[0].id, confirm: true }), /View only/);
  await assert.rejects(() => runTool(person(b, vic), "add_checklist", { name: "Mine" }), /View only/);
  assert.equal(boardMaps(getBoard(b).doc).checklists.get(made.card)![0].state, "open");
});

test("the same request_id makes nothing twice; taking an item off needs confirm", async () => {
  const b = grid("Replay");
  const a = (await runTool(person(b), "add_checklist", { name: "Rules", items: ITEMS, request_id: "chk-1" })) as Answer;
  const again = (await runTool(person(b), "add_checklist", { name: "Rules", items: ITEMS, request_id: "chk-1" })) as Answer;
  assert.equal(again.card, a.card);
  assert.equal([...boardMaps(getBoard(b).doc).objects.values()].filter((o) => o.kind === "panel" && o.panel === "checklist").length, 1);
  await runTool(person(b), "add_checklist_items", { card: a.card, items: [{ kind: "check", title: "Wiring diagram attached" }], request_id: "add-1" });
  await runTool(person(b), "add_checklist_items", { card: a.card, items: [{ kind: "check", title: "Wiring diagram attached" }], request_id: "add-1" });
  assert.equal(boardMaps(getBoard(b).doc).checklists.get(a.card)!.length, 4);
  await assert.rejects(() => runTool(person(b), "remove_checklist_item", { card: a.card, item: a.items[0].id }), /confirm/);
  const off = (await runTool(person(b), "remove_checklist_item", { card: a.card, item: a.items[0].id, confirm: true })) as Answer;
  assert.equal(off.items.length, 3);
});

test("a socket can't write a checklist's items", async () => {
  const b = grid("Socket");
  const made = (await runTool(person(b), "add_checklist", { name: "Rules", items: ITEMS })) as Answer;
  const board = getBoard(b);
  const ws = { readyState: 1, send: () => {}, close() {} } as never;
  board.conns.set(ws, new Set());
  const maps = boardMaps(board.doc);
  const forged = maps.checklists.get(made.card)!.map((i) => ({ ...i, state: "pass" as const, by: { name: "Ada Lovelace", id: ada.id, kind: "person" as const } }));
  board.doc.transact(() => maps.checklists.set(made.card, forged), ws);
  assert.ok(maps.checklists.get(made.card)!.every((i) => i.state === "open"));
  board.conns.delete(ws);
});
