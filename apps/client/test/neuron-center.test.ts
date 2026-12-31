/**
 * The neuron view's centre (neuron/centre.ts, neuron/carries.ts): a card at the centre is itself, in small, and
 * what it sends and takes is what the architecture says its kind sends and takes, typed as the protocol declares.
 * Josh, 2026-12-09: "the neuron view should always show the primitive at the center of the neuron view, to get an
 * idea of what the data is actually going to export and the type. Make sure that that abides by the architecture
 * and is correct."
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHARACTER_TYPE, NOTE_PORT, SECTION_PORT, TABLE_PORT, type LinkDoc } from "@foundation/protocol";
import { applyRemote, createTable, getState, setColumnType, type Section } from "../src/state/store";
import { workbook } from "../src/engine/workbook";
import { TYPE_TONE } from "../src/shell/ports";
import { buildNeuron, type NeuronObject, type NeuronSnapshot } from "../src/neuron/model";
import { tableRowsOf } from "../src/neuron/centre";
import { KIND_PORTS, NAME_ONLY, portAt } from "../src/neuron/carries";

const sec = (id: string): Section => ({ id, name: id, c0: 0, r0: 0, c1: 0, r1: 0 });
applyRemote({ grid: { cols: [1560], rows: [1160] }, sections: { S: sec("S") }, allSections: { S: sec("S") }, notes: {}, tables: {}, maps: {}, media: {}, panels: {}, links: {} });

// a real table in the store and the workbook: a text, a number and a place column, a formula in it
const t = createTable("S", 0, 0, { quiet: true });
const put = (c: number, r: number, raw: string) => workbook.setCell(t.id, c, r, raw);
["Part", "Qty", "Site"].forEach((h, c) => put(c, 0, h));
put(0, 1, "Fan hub");
put(1, 1, "12");
put(2, 1, "place::Plant 2::51.507400,-0.127800::London");
put(0, 2, "Shroud");
put(1, 2, "=B2*2");
setColumnType(t.id, 1, "number");
setColumnType(t.id, 2, "place");

const port = (id: string, name: string, dir: "in" | "out", type?: string) => ({ id, name, dir, ...(type ? { type } : {}) });
const objects: NeuronObject[] = [
  { ...(getState().tables[t.id] as unknown as NeuronObject), kind: "table" },
  { id: "brief", sectionId: "S", name: "Brief", kind: "note", text: "Fan hub, rev C.\nKeep the shroud under 2 kg.\n\nShip by Friday." },
  { id: "sites", sectionId: "S", name: "Sites", kind: "map", sourceTableId: t.id, places: [{ id: "p1", name: "Plant 2", query: "plant 2", address: "London", lat: 51.5, lng: -0.12, at: 1 }] },
  { id: "pile", sectionId: "S", name: "hub-front.png", kind: "media", media: "image", src: "/files/f1", stack: [{ src: "/files/f2", name: "hub-back.png", w: 300, h: 200 }, { src: "/files/f3", name: "hub-top.png", w: 300, h: 200 }], stackAt: 1 },
  { id: "voice", sectionId: "S", name: "Voice note", kind: "media", media: "audio", src: "/files/f4", note: { byName: "Josh", ms: 42_000 } },
  { id: "bom", sectionId: "S", name: "BomForm", kind: "panel", panel: "connector", connector: "bomform", status: "idle", ports: [port("b_in", "in", "in"), port("b_out", "out", "out", "bom")], outputs: { b_out: { from: "BomForm", summary: "2 programs", at: 1, rows: [{ code: "UL" }, { code: "FCC" }] } } },
  { id: "app", sectionId: "S", name: "Docs", kind: "panel", panel: "app", url: "https://example.com/docs", ports: [] },
  { id: "box", sectionId: "S", name: "Build box", kind: "panel", panel: "machine", ports: [port("m_in", "in", "in", "text"), port("m_out", "out", "out", "text")] },
];
const links: LinkDoc[] = [
  { id: "w1", from: { panel: "brief", port: NOTE_PORT }, to: { panel: "box", port: "m_in" } },
  { id: "w2", from: { panel: t.id, port: TABLE_PORT }, to: { panel: "box", port: "m_in" } },
  { id: "w3", from: { panel: t.id, port: "b2" }, to: { panel: "box", port: "m_in" } },
  { id: "w4", from: { panel: "bom", port: "b_out" }, to: { panel: t.id, port: TABLE_PORT } },
  // a map's rows, as the grid's channels give them (shell/channelModel.ts)
  { id: `map:sites`, from: { panel: t.id, port: "rows" }, to: { panel: "sites", port: "pins" }, label: "rows as pins" },
];
const snap: NeuronSnapshot = { board: "b", sections: { S: { id: "S", name: "S" } }, objects, links, rowsOf: (id) => tableRowsOf(workbook, id) };
const centre = (id: string) => {
  const c = buildNeuron(snap, { kind: "card", id }).centre;
  assert.ok(c, `${id} has a centre`);
  return c;
};

test("every type the centre gives is a wire's type word, so its road, tag and centre agree", () => {
  for (const list of Object.values(KIND_PORTS)) for (const k of list) assert.ok(k.type in TYPE_TONE, `${k.id}: ${k.type}`);
  assert.ok(NAME_ONLY.type in TYPE_TONE);
  assert.equal(KIND_PORTS.section.find((k) => k.id === SECTION_PORT)?.type, CHARACTER_TYPE);
});

test("a table: its header and first rows with their column types, and its rows leave as the server sends them", () => {
  const rows = tableRowsOf(workbook, t.id);
  // machineio.ts tableRows: the header first, every cell as text, a formula as its value
  assert.deepEqual(rows, [
    ["Part", "Qty", "Site"],
    ["Fan hub", "12", "place::Plant 2::51.507400,-0.127800::London"],
    ["Shroud", "24", ""],
  ]);
  const c = centre(t.id);
  assert.equal(c.primitive.kind, "table");
  if (c.primitive.kind !== "table") return;
  assert.deepEqual(c.primitive.columns, [
    { name: "Part", type: "text" },
    { name: "Qty", type: "number" },
    { name: "Site", type: "place" },
  ]);
  assert.equal(c.primitive.rows, 2);
  assert.deepEqual(c.primitive.body[1], ["Shroud", "24", ""]);
  // out: its rows (TABLE_PORT, data), read by two wires; and a cell wired by itself (one value, as text)
  assert.deepEqual(
    c.gives.map((g) => [g.port, g.type, g.how, g.readers]),
    [
      [TABLE_PORT, "data", "wire", 2],
      ["B2", "text", "wire", 1],
    ],
  );
  assert.equal(c.gives[0].shape, "data · 3 columns × 2 rows, its header first");
  assert.equal(c.gives[0].sample, "Part · text, Qty · number, Site · place");
  assert.equal(c.gives[1].sample, "12");
  assert.equal(c.gives[1].shape, "text · 2 characters");
  // in: its rows from BomForm, as BomForm's value says now
  assert.deepEqual(c.takes.map((g) => [g.port, g.type, g.readers, g.shape]), [[TABLE_PORT, "data", 1, "data · 1 column × 2 rows from BomForm"]]);
  assert.equal(c.givesNone, undefined);
});

test("a note: its words as written; text leaves by its text port", () => {
  const c = centre("brief");
  assert.deepEqual(c.primitive, { kind: "note", text: "Fan hub, rev C.\nKeep the shroud under 2 kg.\n\nShip by Friday.", line: false, page: false });
  assert.deepEqual(c.gives.map((g) => [g.port, g.type, g.readers]), [[NOTE_PORT, "text", 1]]);
  assert.equal(c.gives[0].shape, `text · ${(objects[1].text ?? "").length} characters`);
  assert.match(c.gives[0].sample ?? "", /^Fan hub, rev C\. Keep the shroud/);
  assert.deepEqual(c.takes.map((g) => [g.port, g.type, g.readers]), [[NOTE_PORT, "text", 0]]);
});

test("a map: its places, the table it pins coming in, and nothing leaving by a wire (a formula reads its name)", () => {
  const c = centre("sites");
  assert.deepEqual(c.primitive, { kind: "map", places: [{ id: "p1", name: "Plant 2", address: "London" }], source: { id: t.id, name: getState().tables[t.id].name } });
  assert.deepEqual(c.takes.map((g) => [g.port, g.type, g.how, g.readers]), [["pins", "data", "map", 1]]);
  assert.deepEqual(c.gives.map((g) => [g.port, g.type, g.how]), [["name", "text", "formula"]]);
  assert.match(c.givesNone ?? "", /No wire leaves a map/);
  // a formula reading a map reads its name, whatever port the channel names (it was typed json, "pins")
  assert.deepEqual(portAt("map", "pins", "out"), { name: "name", type: "text" });
});

test("a pile of pictures is a primitive: its pictures in order, the one on top, and no wire in or out", () => {
  const c = centre("pile");
  assert.deepEqual(c.primitive, {
    kind: "media",
    media: "image",
    pictures: [
      { src: "/files/f1", name: "hub-front.png" },
      { src: "/files/f2", name: "hub-back.png" },
      { src: "/files/f3", name: "hub-top.png" },
    ],
    at: 1,
    format: "PNG",
  });
  assert.deepEqual(c.gives.map((g) => [g.port, g.how]), [["name", "formula"]]);
  assert.match(c.givesNone ?? "", /No wire leaves a pile of pictures/);
  assert.match(c.takesNone ?? "", /Nothing comes into it by a wire/);
  assert.deepEqual(c.takes, []);
  const v = centre("voice");
  assert.equal(v.primitive.kind === "media" && v.primitive.voice?.ms, 42_000);
  assert.match(v.givesNone ?? "", /No wire leaves a sound/);
});

test("a panel: its own ports, typed as declared (untyped is json), with what is on them now", () => {
  const c = centre("bom");
  assert.deepEqual(c.primitive, { kind: "panel", panel: "connector", facts: ["idle", "reads bomform"], holds: [{ name: "out", type: "bom", value: { from: "BomForm", summary: "2 programs", at: 1, rows: [{ code: "UL" }, { code: "FCC" }] } }] });
  assert.deepEqual(c.gives.map((g) => [g.port, g.name, g.type, g.readers, g.shape, g.sample]), [["b_out", "out", "bom", 1, "bom · 1 column × 2 rows from BomForm", "code"]]);
  assert.deepEqual(c.takes.map((g) => [g.port, g.type, g.shape]), [["b_in", "json", "json · nothing on it now"]]);
  // a machine's in port shows what arrives on it now: the first wire's source (the brief's text)
  const box = centre("box");
  assert.equal(box.takes[0].shape, `text · ${(objects[1].text ?? "").length} characters`);
  assert.deepEqual(box.gives.map((g) => [g.port, g.readers, g.shape]), [["m_out", 0, "text · nothing on it now"]]);
  // no ports yet: said plainly, as the connect tool makes them (by name, when a wire is connected)
  const app = centre("app");
  assert.deepEqual(app.gives, []);
  assert.match(app.givesNone ?? "", /No out port yet/);
  assert.deepEqual(app.primitive, { kind: "panel", panel: "app", facts: ["example.com"], holds: [] });
});

test("lanes are typed by the same table: a cell is text, a note's text is text, a table's rows are data", () => {
  const m = buildNeuron(snap, { kind: "card", id: "box" });
  assert.deepEqual(m.inputs.map((l) => [l.id, l.type, l.port]), [
    ["w1", "text", "in"],
    ["w2", "data", "in"],
    ["w3", "text", "in"],
  ]);
  // a section's counts read by a formula are a number; a section's characters are characters
  assert.deepEqual(portAt("section", "cards", "out"), { name: "cards", type: "number" });
  assert.deepEqual(portAt("section", SECTION_PORT, "out"), { name: "characters", type: CHARACTER_TYPE });
  // a section or the grid has no card centre: it stays what it is
  assert.equal(buildNeuron(snap, { kind: "section", id: "S" }).centre, undefined);
  assert.equal(buildNeuron(snap, { kind: "grid" }).centre, undefined);
});
