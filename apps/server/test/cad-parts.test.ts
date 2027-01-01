/**
 * A CAD card's parts (2026-12-31; protocol cadparts.ts, cad.ts, checklists.ts `rulesOnModel`): what an agent reading the
 * card is told.
 *  - its title and the line under it: set by add_cad and update_card, on a file's card only;
 *  - the names its file gives its parts, read without drawing it, and only from a file this person may open;
 *  - how each part stands on the checklists that name the model, now, following the table; nothing is written;
 *  - a picture made of it: its parts and the same rules on them; a malformed one names nothing;
 *  - kept in a grid's file and read back as untrusted.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-cad-parts-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_STARTER_DIR = "";

const { createBoardRow, getBoard, closeBoards, editBoard } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { runTool } = await import("../src/tools.ts");
const { storeFile } = await import("../src/files.ts");
const storeBytes = async (body: Buffer, name: string, userId: string, boardId: string | null) => (await storeFile(body, { name, mime: "model/gltf-binary", boardId, userId })).id;
const { glbNames } = await import("../src/cad.ts");
const { stopFlows } = await import("../src/flows.ts");
const { appendSection, boardMaps, keptCardFrom, modelRules, partsPictureFrom, PICTURE_PARTS } = await import("@foundation/protocol");
import type { PanelDoc } from "@foundation/protocol";

after(() => {
  stopFlows();
  closeBoards();
});
const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const kit = upsertUser("kit@formindustries.com", "Kit");
const as = (boardId: string, u = ada) => ({ boardId, actor: u.name, userId: u.id, person: true });
function grid(name: string) {
  const id = createBoardRow(name);
  const doc = getBoard(id).doc;
  doc.transact(() => appendSection(doc, "Parts"));
  return id;
}
/** a GLB with nothing but its index: what its nodes are called is all that is read */
function glb(nodes: object[]): Buffer {
  let json = JSON.stringify({ asset: { version: "2.0" }, nodes });
  json += " ".repeat((4 - (json.length % 4)) % 4);
  const head = Buffer.alloc(20);
  head.write("glTF", 0, "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + json.length, 8);
  head.writeUInt32LE(json.length, 12);
  head.write("JSON", 16, "latin1");
  return Buffer.concat([head, Buffer.from(json)]);
}
type Read = PanelDoc & { parts?: string[]; rules?: Array<{ name: string; parts: Array<{ part: string; stands: string; fails?: string[] }> }> };

test("a GLB's index names its parts, and a broken one names none", () => {
  assert.deepEqual(glbNames(glb([{ name: "Unit" }, { name: "P-100", mesh: 0 }, { mesh: 1 }])), ["P-100"]);
  assert.deepEqual(glbNames(Buffer.from("not a model at all, just words")), []);
  const cut = glb([{ name: "P-100", mesh: 0 }]);
  assert.deepEqual(glbNames(cut.subarray(0, cut.length - 8)), []);
});

test("a CAD card says its parts and how each stands, and follows the table", async () => {
  const b = grid("Unit");
  const file = await storeBytes(glb([{ name: "P-100", mesh: 0 }, { name: "P-101", mesh: 1 }]), "unit.glb", ada.id, b);
  const cad = (await runTool(as(b), "add_cad", { name: "Outdoor unit", subtitle: "Two-tonne inverter", file_id: file })) as { id: string };
  const t = (await runTool(as(b), "add_table", { name: "Parts", section: "Parts", columns: ["Part", "Flame"], rows: [["P-100", "V-0"], ["P-101", "HB"]] })) as { id: string };
  await runTool(as(b), "add_checklist", {
    name: "UL rules", rows_from: t.id, model: { card: cad.id, by: "Part" },
    items: [{ key: "r", kind: "rule", title: "Plastics are V-0." }, { kind: "check", verifies: "r", title: "It is V-0.", test: { column: "Flame", op: "is", value: "V-0" } }],
  });
  const before = JSON.stringify(boardMaps(getBoard(b).doc).objects.get(cad.id));
  const got = (await runTool(as(b), "read_card", { id: cad.id })) as Read;
  assert.equal(got.subtitle, "Two-tonne inverter");
  assert.deepEqual(got.parts, ["P-100", "P-101"]);
  assert.equal(got.rules![0].name, "UL rules");
  assert.deepEqual(got.rules![0].parts.map((p) => [p.part, p.stands, p.fails]), [["P-100", "passes", undefined], ["P-101", "fails", ["Flame: HB"]]]);
  assert.equal(JSON.stringify(boardMaps(getBoard(b).doc).objects.get(cad.id)), before, "reading writes nothing on the card");

  // a picture of it: only the parts in it, each found by its own name or its bodies'
  const pic = "pnl_picture";
  editBoard(b, "agent", (doc) => {
    const m = boardMaps(doc);
    const o = m.objects.get(cad.id) as PanelDoc;
    m.objects.set(pic, { ...o, id: pic, name: "Outdoor unit picture", mime: "image/png", picture: { model: cad.id, aspect: 1.5, parts: [{ name: "Cover", also: ["P-101_2"], box: [0.1, 0.1, 0.5, 0.5], spot: [0.3, 0.3] }] } });
  });
  const seen = (await runTool(as(b), "read_card", { id: pic })) as Read;
  assert.deepEqual(seen.rules![0].parts.map((p) => [p.part, p.stands]), [["P-101", "fails"]]);

  // the line under the title is changed and taken off, on a file's card only
  await runTool(as(b), "update_card", { id: cad.id, subtitle: "Three-tonne" });
  assert.equal((boardMaps(getBoard(b).doc).objects.get(cad.id) as PanelDoc).subtitle, "Three-tonne");
  await runTool(as(b), "update_card", { id: cad.id, subtitle: "" });
  assert.equal("subtitle" in boardMaps(getBoard(b).doc).objects.get(cad.id)!, false);
  await assert.rejects(() => runTool(as(b), "update_card", { id: t.id, subtitle: "no" }), /only a file/);
});

test("a card naming a file this person may not open tells nothing of it", async () => {
  // a file in somebody else's conversation
  const file = await storeBytes(glb([{ name: "Secret bracket", mesh: 0 }]), "secret.glb", ada.id, "chat");
  const theirs = grid("Kit's");
  editBoard(theirs, "agent", (doc) => {
    const m = boardMaps(doc);
    const sec = [...m.sections.keys()][0];
    m.objects.set("pnl_x", { id: "pnl_x", kind: "panel", panel: "file", sectionId: sec, name: "x.glb", fileId: file, x: 0, y: 0, w: 1, h: 1, float: false, bornAt: 0, ports: [] } as unknown as PanelDoc);
  });
  const got = (await runTool(as(theirs, kit), "read_card", { id: "pnl_x" })) as Read;
  assert.equal(got.parts, undefined);
});

test("a picture's parts are read as untrusted, and kept with a grid", () => {
  const part = { name: " Lid ", box: [0, 0, 0.5, 0.5], spot: [0.2, 0.2] };
  assert.equal(partsPictureFrom({ model: "x/../y", parts: [part] }), null);
  assert.equal(partsPictureFrom("nope"), null);
  const got = partsPictureFrom({ model: "pnl_1", aspect: -4, parts: [part, { ...part, box: [0, 0, 9, 1] }, { ...part, spot: [Number.NaN, 0] }, null, ...Array.from({ length: 300 }, () => part)] })!;
  assert.equal(got.parts[0].name, "Lid");
  assert.ok(got.parts.length <= PICTURE_PARTS && got.aspect === 4 / 3);
  const kept = keptCardFrom({ kind: "panel", panel: "file", id: "pnl_1", sectionId: "s", name: "a.glb", x: 0, y: 0, w: 10, h: 10, ports: [], subtitle: "What it is", picture: { model: "pnl_2", aspect: 1, parts: [part] } }) as PanelDoc | null;
  assert.equal(kept?.subtitle, "What it is");
  assert.equal(kept?.picture?.parts.length, 1);
});

test("two checklists on one model: a part is at the worst either puts it", () => {
  const item = (id: string, over: object) => ({ id, title: id, state: "open", addedBy: { name: "a", id: null, kind: "agent" }, addedAt: 0, ...over }) as never;
  const list = (col: string) => ({ items: [item("r", { kind: "rule" }), item("t", { kind: "check", verifies: "r", test: { column: col, op: "is", value: "yes" } })], arrived: { columns: ["Part", "A", "B"], rows: [{ Part: "P-1", A: "yes", B: "no" }] }, by: "Part" });
  const got = modelRules([list("A"), list("B")]).get("p1")!;
  assert.equal(got.tone, "fail");
  assert.deepEqual(got.fails, ["B: no"]);
});
