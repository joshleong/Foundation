/**
 * Checklist cards (2026-12-10; checklists.ts, protocol checklists.ts): rules and checks as a stack of cards.
 *  - add_checklist makes the card with its items and a `rows` port; a wire from it fills a table;
 *  - who added an item and who set its state is the session's, never the request's (a person by id, an agent by name);
 *  - a viewer reads, and is refused every write;
 *  - the same request_id makes nothing twice; taking an item off needs confirm;
 *  - a socket can't write the `checklists` map;
 *  - rules and tests on live rows: a rule's scope, a test that verifies it, a table wired into `parts`, and the run;
 *  - next steps the grid answers: done once the grid has what each waits for, open until then, said to whoever reads;
 *  - its parts in a CAD model: only a CAD card on the grid, the rows' column that names its bodies, what a pick lights.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-checklists-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_STARTER_DIR = "";

const { createBoardRow, getBoard, closeBoards, editBoard } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { runTool } = await import("../src/tools.ts");
const { tableRows } = await import("../src/machineio.ts");
const { stopFlows } = await import("../src/flows.ts");
const { appendSection, boardMaps, CHECKLIST_IN, CHECKLIST_PORT, TABLE_PORT, checkRowsFrom, runChecklist, testWords, scopeWords, hazardOf, whenMet, whenWords, tableFact, partsLit, bodyKeys, partKey, CHECKLIST_FLOW_W, CHECKLIST_MODEL_W } = await import("@foundation/protocol");
import type { CheckItem, PanelDoc, TableDoc } from "@foundation/protocol";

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
  assert.deepEqual(card.ports.map((p) => [p.id, p.dir]), [[CHECKLIST_IN, "in"], [CHECKLIST_PORT, "out"]]);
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

const PARTS = [
  ["Part", "Name", "Critical", "File no.", "Flame"],
  ["P-100", "Fan motor", "Yes", "E123456", "V-0"],
  ["P-101", "Terminal block", "Yes", "", "V-2"],
  ["P-102", "Grille", "No", "", "HB"],
  ["P-103", "Control board", "yes", "E654321", "V-1"],
];

test("rules and tests on live rows: a rule's scope, a test that verifies it, the parts wired in", async () => {
  const b = grid("Live rows");
  const t = (await runTool(person(b), "add_table", { name: "Parts", section: "Certification", columns: PARTS[0], rows: PARTS.slice(1) })) as { id: string };
  const made = (await runTool(agent(b), "add_checklist", {
    name: "UL certification",
    section: "Certification",
    rows_from: t.id,
    items: [
      { kind: "rule", key: "crit", group: "UL 60335-2-40", title: "Critical components are UL recognised.", scope: { column: "Critical", is: ["Yes"] } },
      { kind: "check", verifies: "crit", title: "Each critical part has a UL file number.", test: { column: "File no.", op: "present" } },
      { kind: "check", verifies: "crit", title: "Critical plastics are V-1 or better.", test: { column: "Flame", op: "one_of", value: "V-0, V-1" } },
      { kind: "check", title: "Not tied to a rule", test: { column: "Name", op: "present" } },
    ],
  })) as Answer;
  const [rule, t1, t2, loose] = made.items;
  assert.deepEqual(rule.scope, { column: "Critical", is: ["Yes"] });
  assert.equal(t1.verifies, rule.id, "a key in the call names the rule");
  assert.equal(t2.verifies, rule.id);
  assert.equal(loose.verifies, undefined);
  assert.deepEqual(t2.test, { column: "Flame", op: "one_of", value: "V-0, V-1" });
  // the table is wired into the card's parts port
  const m = boardMaps(getBoard(b).doc);
  const wires = [...m.links.values()].filter((l) => l.to.panel === made.card);
  assert.deepEqual(wires.map((l) => [l.from.panel, l.from.port, l.to.port]), [[t.id, TABLE_PORT, CHECKLIST_IN]]);
  // a test added later names its rule by title; a name that is no rule is refused
  const more = (await runTool(person(b), "add_checklist_items", { card: made.card, items: [{ kind: "check", verifies: "Critical components are UL recognised.", title: "Named", test: { column: "Part", op: "matches", value: "^P-" } }] })) as Answer;
  assert.equal(more.items[4].verifies, rule.id);
  await assert.rejects(() => runTool(person(b), "add_checklist_items", { card: made.card, items: [{ kind: "check", verifies: "no such rule", title: "x" }] }), /no rule/);
  // connect takes a table into a checklist too
  await runTool(person(b), "connect", { from_panel: t.id, from_port: "rows", to_panel: made.card, to_port: CHECKLIST_IN });
  assert.equal([...boardMaps(getBoard(b).doc).links.values()].filter((l) => l.to.panel === made.card).length, 2);

  // the run, as the card makes it from the table's rows
  const run = runChecklist(more.items, checkRowsFrom(tableRows(getBoard(b).doc, m.objects.get(t.id) as TableDoc)));
  assert.equal(run.total, 4);
  assert.equal(run.rules.get(rule.id)!.length, 3, "Yes and yes: case is ignored");
  assert.deepEqual({ ...run.tests.get(t1.id)!, failing: run.tests.get(t1.id)!.failing.map((f) => f.label) }, { checked: 3, pass: 2, fail: 1, failing: ["P-101 · Terminal block"] });
  assert.equal(run.tests.get(t2.id)!.pass, 2);
  assert.equal(run.tests.get(loose.id)!.checked, 4, "a test with no rule runs on every row");
  assert.equal(run.state.get(t1.id), "fail");
  assert.equal(run.state.get(rule.id), "fail", "a rule takes its tests' state");
  assert.ok(run.live.has(rule.id));
  // nothing wired: states are as pressed
  assert.equal(runChecklist(more.items, null).state.get(rule.id), "open");
  assert.equal(testWords(t2.test!), "Flame is one of V-0, V-1");
  assert.equal(scopeWords({ column: "Project", is: ["A7", "S1"] }), "Project is A7 or S1");
  // a connector's records arrive the same way
  assert.deepEqual(checkRowsFrom({ rows: [{ a: 1, b: null }] }), { columns: ["a", "b"], rows: [{ a: "1", b: "" }] });
});

test("a rule's hazard and clause: said, changed, or read off its words; a test wears its rule's", async () => {
  const b = grid("Hazards");
  const made = (await runTool(agent(b), "add_checklist", {
    name: "UL rules",
    section: "Certification",
    items: [
      { kind: "rule", key: "flame", title: "Enclosure plastics are rated UL 94 V-0.", clause: "UL 94 §8" },
      { kind: "check", verifies: "flame", title: "The UL file number is on record." },
      { kind: "rule", key: "hipot", title: "Wiring withstands the dielectric test.", hazard: "shock" },
      { kind: "rule", title: "Nameplate shows the rated voltage and refrigerant.", hazard: "marking" },
      { kind: "rule", title: "A change to a listed part reopens its programme." },
    ],
  })) as Answer;
  const [flame, fileNo, hipot, plate, plain] = made.items;
  assert.equal(flame.clause, "UL 94 §8");
  assert.equal(flame.hazard, undefined, "not said: read off its words where it is drawn, never stored as a guess");
  assert.equal(hazardOf(flame, made.items), "fire", "UL 94 V-0 is a flame rating before it is a plastic");
  assert.equal(hazardOf(fileNo, made.items), "fire", "a test wears its rule's hazard");
  assert.equal(hazardOf(hipot), "shock");
  assert.equal(hazardOf(plate), "marking", "said beats the words (voltage, refrigerant)");
  assert.equal(hazardOf(plain), null);
  const changed = (await runTool(person(b), "set_checklist_item", { card: made.card, item: plain.id, hazard: "documents", clause: "Programme rules §2" })) as Answer;
  assert.equal(changed.item!.hazard, "documents");
  assert.equal(changed.item!.clause, "Programme rules §2");
  assert.equal(changed.item!.by, undefined, "changing its words is not a check");
  await assert.rejects(() => runTool(agent(b), "set_checklist_item", { card: made.card, item: plain.id, hazard: "lava" }));
});

test("its parts in a CAD model: only a CAD card on this grid, named by a column; what a pick lights", async () => {
  const b = grid("Model");
  const t = (await runTool(person(b), "add_table", { name: "Parts", section: "Certification", columns: PARTS[0], rows: PARTS.slice(1) })) as { id: string };
  const sec = boardMaps(getBoard(b).doc).objects.get(t.id)!.sectionId;
  const cad: PanelDoc = { id: "cad_odu", kind: "panel", panel: "file", sectionId: sec, name: "ODU.glb", x: 0, y: 0, float: false, bornAt: 1, w: 400, h: 300, ports: [], fileId: "f1", mime: "model/gltf-binary" };
  editBoard(b, "system", (doc) => doc.getMap("objects").set(cad.id, cad));
  const items = [
    { kind: "rule", key: "crit", title: "Critical components are UL recognised.", scope: { column: "Critical", is: ["Yes"] } },
    { kind: "check", verifies: "crit", title: "Each has a UL file number.", test: { column: "File no.", op: "present" } },
    { kind: "rule", key: "fire", title: "Plastics are V-1 or better.", hazard: "fire", scope: { column: "Name", is: ["Grille", "Terminal block"] } },
    { kind: "check", verifies: "fire", title: "Flame rating V-0 or V-1.", test: { column: "Flame", op: "one_of", value: "V-0, V-1" } },
    { kind: "rule", title: "Read by hand.", scope: { column: "Part", is: ["P-102"] } },
  ];
  // a card that isn't a model, or isn't there, is refused
  await assert.rejects(() => runTool(agent(b), "add_checklist", { name: "x", section: "Certification", rows_from: t.id, items, model: { card: t.id, by: "Part" } }), /no CAD card/);
  await assert.rejects(() => runTool(agent(b), "add_checklist", { name: "x", section: "Certification", rows_from: t.id, items, model: { card: "nope", by: "Part" } }), /no CAD card/);
  const made = (await runTool(agent(b), "add_checklist", { name: "UL", section: "Certification", rows_from: t.id, items, model: { card: cad.id, by: "Part" } })) as Answer & { model?: unknown };
  assert.deepEqual(made.model, { card: cad.id, by: "Part" });
  const card = boardMaps(getBoard(b).doc).objects.get(made.card) as PanelDoc;
  assert.deepEqual(card.checks?.model, { card: cad.id, by: "Part" });
  assert.equal(card.w, CHECKLIST_FLOW_W + CHECKLIST_MODEL_W, "room for the model beside the rules and tests");

  // taken off, and named again on a card made without one; a viewer can't
  await runTool(person(b), "set_checklist_model", { card: made.card, model_card: null });
  assert.equal((boardMaps(getBoard(b).doc).objects.get(made.card) as PanelDoc).checks?.model, undefined);
  await assert.rejects(() => runTool(person(b), "set_checklist_model", { card: made.card, model_card: cad.id }), /which of the rows/);
  setBoardRole(boss, b, vic.id, "viewer");
  await assert.rejects(() => runTool(person(b, vic), "set_checklist_model", { card: made.card, model_card: cad.id, by: "Part" }));
  const again = (await runTool(person(b), "set_checklist_model", { card: made.card, model_card: cad.id, by: "Part" })) as { model?: unknown };
  assert.deepEqual(again.model, { card: cad.id, by: "Part" });

  // what a pick lights: by the rows' Part, each in the tone it stands in
  const m = boardMaps(getBoard(b).doc);
  const stored = m.checklists.get(made.card)!;
  const arrived = checkRowsFrom(tableRows(getBoard(b).doc, m.objects.get(t.id) as TableDoc));
  const run = runChecklist(stored, arrived);
  const [crit, fileNo, fire, flame, hand] = stored;
  const tones = (f: Parameters<typeof partsLit>[4]) => Object.fromEntries([...partsLit(stored, run, arrived, "Part", f)].map(([k, p]) => [k, p.tone]));
  assert.deepEqual(tones({ item: crit.id }), { p100: "pass", p101: "fail", p103: "pass" }, "a rule: its rows, failing where a test fails");
  assert.deepEqual(tones({ item: flame.id }), { p101: "fail", p102: "fail" }, "a test: its rule's rows, on it alone");
  assert.deepEqual(tones({ item: hand.id }), { p102: "open" }, "a rule no test reads: open");
  assert.deepEqual(tones({ hazard: "fire" }), { p101: "fail", p102: "fail" });
  assert.deepEqual(tones(null), { p100: "pass", p101: "fail", p102: "fail", p103: "pass" }, "nothing picked: every covered part at its worst");
  assert.deepEqual(tones({ part: "p 101" }), { p101: "fail" });
  const p101 = partsLit(stored, run, arrived, "Part", { part: "P-101" }).get("p101")!;
  assert.deepEqual(p101.fails.sort(), ["File no.: empty", "Flame: V-2"]);
  assert.equal(p101.label, "P-101 · Terminal block");
  assert.ok(fileNo && fire);
  // a body stands for its part by its name or a group's, the tail a writer adds for a repeat left off
  assert.ok(bodyKeys(["P-101_2", "Assembly"]).includes(partKey("P-101")));
  assert.ok(bodyKeys(["Mesh 3", "PF-1002.001"]).includes(partKey("PF-1002")));
  assert.ok(!bodyKeys(["P-1010"]).includes(partKey("P-101")), "another part's number is not a repeat");
});

test("next steps the grid answers: open until the grid has what each waits for, then done, for whoever reads", async () => {
  const b = grid("Steps");
  const steps = (await runTool(agent(b), "add_checklist", {
    name: "Next steps",
    section: "Certification",
    items: [
      { kind: "check", for: "person", title: "Drop the ODU's CAD model on this grid.", when: { has: "cad", name: "ODU" } },
      { kind: "check", for: "agent", title: "Add a Flame rating column to the parts table.", when: { has: "table", name: "parts", column: "Flame rating" } },
      { kind: "check", for: "agent", title: "Show the rules' parts in the model.", when: { has: "checklist", model: true } },
      { kind: "check", for: "anyone", title: "Read by hand." },
    ],
  })) as Answer;
  const [cad, col, model, hand] = steps.items;
  assert.equal(cad.for, "person");
  assert.deepEqual(cad.when, { has: "cad", name: "ODU" });
  assert.equal(hand.when, undefined);
  const read = async () => ((await runTool(person(b, vic), "read_checklist", { card: steps.card })) as Answer).items as Array<CheckItem & { live?: boolean; waits_for?: string }>;
  setBoardRole(boss, b, vic.id, "viewer");
  let now = await read();
  assert.deepEqual(now.map((i) => i.state), ["open", "open", "open", "open"], "nothing on the grid yet; a viewer reads it");
  assert.equal(now[0].waits_for, "a CAD model on this grid named “ODU”");
  assert.ok(now[0].live && !now[3].live);

  // a table with the column: that step is done, read off the grid; a table without it isn't enough
  await runTool(person(b), "add_table", { name: "Registered parts", section: "Certification", columns: ["Part", "Name"], rows: [["P-1", "Fan"]] });
  assert.equal((await read())[1].state, "open");
  const t = (await runTool(person(b), "add_table", { name: "Parts with ratings", section: "Certification", columns: ["Part", "Flame rating"], rows: [["P-1", "V-0"]] })) as { id: string };
  now = await read();
  assert.deepEqual(now.map((i) => i.state), ["open", "pass", "open", "open"]);
  assert.equal(now[1].by, undefined, "nobody is said to have done it: the grid says so");

  // a CAD card named ODU, and a checklist that shows its parts in it
  const sec = boardMaps(getBoard(b).doc).objects.get(t.id)!.sectionId;
  editBoard(b, "system", (doc) => doc.getMap("objects").set("cad_odu", { id: "cad_odu", kind: "panel", panel: "file", sectionId: sec, name: "ODU assembly.glb", x: 0, y: 0, float: false, bornAt: 1, w: 400, h: 300, ports: [], fileId: "f1", mime: "model/gltf-binary" } as PanelDoc));
  await runTool(agent(b), "add_checklist", { name: "UL", section: "Certification", rows_from: t.id, items: [], model: { card: "cad_odu", by: "Part" } });
  now = await read();
  assert.deepEqual(now.map((i) => i.state), ["pass", "pass", "pass", "open"]);
  // and back: the model taken off, its step opens again
  editBoard(b, "system", (doc) => doc.getMap("objects").delete("cad_odu"));
  assert.equal((await read())[0].state, "open");

  // a step's condition changes; one that isn't a step is refused its kind
  await runTool(person(b), "set_checklist_item", { card: steps.card, item: hand.id, when: { has: "card", name: "Registered" }, for: "agent" });
  now = await read();
  assert.equal(now[3].state, "pass");
  assert.equal(now[3].for, "agent");
  await assert.rejects(() => runTool(agent(b), "add_checklist", { name: "x", section: "Certification", items: [{ kind: "check", title: "x", when: { has: "lava" } }] }));
  assert.equal(col.when?.column, "Flame rating");
  assert.ok(model.when?.model);
});

test("a step can wait for a column filled in or cleared on every row, and for a model by its name", () => {
  const t = tableFact("Selected parts", [["Part", "Flame rating", "Open NC"], ["P-1", "V-0", ""], ["P-2", "", "NC-12"]]);
  assert.deepEqual([t.filled, t.empty], [["Part"], []]);
  const filled = { has: "table" as const, name: "selected", column: "Flame rating", filled: true };
  const cleared = { has: "table" as const, column: "Open NC", empty: true };
  assert.equal(whenMet({ has: "table", column: "flame rating" }, [t]), true, "the column is there");
  assert.equal(whenMet(filled, [t]), false, "one row has none");
  assert.equal(whenMet(cleared, [t]), false, "NC-12 is still open");
  const done = tableFact("Selected parts", [["Part", "Flame rating", "Open NC"], ["P-1", "V-0", ""], ["P-2", "V-1", "—"]]);
  assert.equal(whenMet(filled, [done]), true);
  assert.equal(whenMet(cleared, [done]), true, "a dash is blank");
  assert.equal(whenMet(filled, [tableFact("Selected parts", [["Part", "Flame rating"]])]), false, "no rows: nothing is filled in");
  const ck = { kind: "checklist" as const, name: "UL", model: true, modelName: "Airform S1 assembly.glb" };
  assert.equal(whenMet({ has: "checklist", model: true }, [ck]), true);
  assert.equal(whenMet({ has: "checklist", model: "ODU" }, [ck]), false, "a model, but not the ODU");
  assert.equal(whenMet({ has: "checklist", model: "ODU" }, [{ ...ck, modelName: "ODU assembly.glb" }]), true);
  assert.equal(whenWords(filled), "a table on this grid named “selected” with “Flame rating” filled in on every row");
  assert.equal(whenWords({ has: "checklist", model: "ODU" }), "a checklist on this grid that shows its parts in a model named “ODU”");
});
