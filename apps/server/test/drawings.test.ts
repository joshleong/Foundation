/**
 * Drawings (protocol vectors.ts, server vectortools.ts): shapes read as untrusted, moved and joined by their matrices,
 * written one entry each, kept and opened with their grid; and a Figma file read as drawings (scripts/figma.mjs), from
 * a file made up here.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import * as Y from "yjs";
import kiwi from "kiwi-schema";
import type { KeptPanel, KeptTable, VectorNode } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-drawings-"));
const { run } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { closeBoards, createBoardRow, getBoard } = await import("../src/boards.ts");
const { runTool, httpToolCtx } = await import("../src/tools.ts");
const { storeFile } = await import("../src/files.ts");
const { keptGridRoute, openGridRoute } = await import("../src/keptgrids.ts");
const P = await import("@foundation/protocol");
// @ts-expect-error a script, plain JavaScript
const { figmaGrids, clusters, gridsOf } = await import("../../../scripts/figma.mjs");
// @ts-expect-error a script, plain JavaScript
const { gather, ungroupPlain } = await import("../../../scripts/figma-read.mjs");
after(() => closeBoards());

const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const vic = auth.upsertUser("vic@formindustries.com", "Vic Viewer");
run("update users set role = 'member' where id = ?", ada.id);
run("update users set role = 'viewer' where id = ?", vic.id);
const rect = (id: string, more: Partial<VectorNode> = {}): VectorNode => ({ id, type: "rect", at: 0, x: 0, y: 0, w: 10, h: 10, fills: [{ kind: "solid", color: "#325bb4" }], ...more });

test("a shape is rebuilt from the fields named, and a malformed one is not there", () => {
  const ok = P.vectorNodeFrom({ ...rect("a"), onclick: "x", name: "Mark", opacity: 4 });
  assert.ok(ok && !("onclick" in ok) && ok.name === "Mark");
  assert.ok((ok!.opacity ?? 1) <= 1);
  for (const bad of [null, {}, { ...rect("a b") }, { ...rect("a"), type: "script" }, { ...rect("a"), x: NaN }, { ...rect("a"), type: "path", d: "url(#x)" }, { ...rect("a"), type: "image", fills: [{ kind: "image", src: "https://elsewhere.example/x.png", fit: "cover" }] }]) assert.equal(P.vectorNodeFrom(bad), null);
  assert.equal(P.vectorNodeFrom({ ...rect("a"), fills: [{ kind: "solid", color: "url(javascript:1)" }] })?.fills, undefined);
  assert.equal(P.vectorNodesFrom([rect("a"), rect("a"), { id: 3 }, rect("b")]).length, 2);
});

test("a shape that is in itself, or in one that is gone, never loops and is never lost sight of", () => {
  const loop = [rect("a", { type: "group", in: "b" }), rect("b", { type: "group", in: "a" }), rect("c", { in: "gone" })];
  const seen: string[] = [];
  const walk = (list: ReturnType<typeof P.vectorTree>) => list.forEach((b) => (seen.push(b.node.id), walk(b.kids)));
  walk(P.vectorTree(loop));
  assert.ok(seen.includes("c"));
  assert.equal(new Set(seen).size, seen.length);
  assert.ok(P.vectorPlaces(loop).has("c"));
});

test("places go through every parent, and back", () => {
  const nodes = [rect("g", { type: "group", x: 100, y: 50, m: [0, 1, -1, 0] }), rect("a", { in: "g", x: 10, y: 0 })];
  const { box, m } = P.vectorPlaces(nodes).get("a")!;
  assert.deepEqual([box.x, box.y, box.w, box.h].map(Math.round), [90, 60, 10, 10]);
  const [x, y] = P.through(P.matrixBack(m), ...P.through(m, 3, 7));
  assert.ok(Math.abs(x - 3) < 1e-9 && Math.abs(y - 7) < 1e-9);
});

test("an outline read as points and written again is the same outline", () => {
  for (const d of ["M0 0L10 0L10 10Z", "M0 0C5 0 10 5 10 10L0 10Z", "M0 0L4 4M6 6L9 9"]) {
    const loops = P.readOutline(d)!;
    assert.deepEqual(P.readOutline(P.writeOutline(loops)), loops);
  }
  assert.equal(P.absolutePath("m10 10h5v5h-5z"), P.absolutePath("M10 10L15 10L15 15L10 15Z"));
  assert.ok(!/[aAsStThHvV]/.test(P.absolutePath("M0 0a5 5 0 0 1 10 0s3 3 6 0t4 4")!));
});

test("an agent draws, reads and edits; removing needs confirm; a viewer can't; a picture must be this grid's", async () => {
  const board = createBoardRow("Drawings");
  const ctx = httpToolCtx(board, ada, false);
  await runTool(ctx, "add_section", { name: "Marks" });
  const made = (await runTool(ctx, "add_drawing", { section: "Marks", name: "Logo", w: 200, h: 100, shapes: [rect("r"), { id: "t", type: "text", at: 1, x: 0, y: 0, w: 80, h: 20, text: { chars: "Hello", size: 16 } }], request_id: "d1" })) as { id: string };
  const again = (await runTool(ctx, "add_drawing", { section: "Marks", name: "Logo", w: 200, h: 100, shapes: [rect("r")], request_id: "d1" })) as { id: string };
  assert.equal(again.id, made.id);
  const doc = getBoard(board).doc;
  assert.equal(P.vectorNodesOf(doc, made.id).length, 2);
  assert.match(P.describeBoard(doc), /Hello/);
  assert.match(String(await runTool(ctx, "edit_drawing", { card: made.id, remove: ["r"] })), /confirm: true/);
  assert.equal(P.vectorNodesOf(doc, made.id).length, 2);
  await runTool(ctx, "edit_drawing", { card: made.id, remove: ["r"], confirm: true });
  assert.deepEqual(P.vectorNodesOf(doc, made.id).map((n) => n.id), ["t"]);
  await assert.rejects(async () => runTool(ctx, "add_drawing", { section: "Marks", name: "X", w: 10, h: 10, shapes: [{ ...rect("i"), type: "image", fills: [{ kind: "image", src: "/files/fil_elsewhere", fit: "cover" }] }] }), /No file/);
  await assert.rejects(async () => runTool(httpToolCtx(board, vic, false), "add_drawing", { section: "Marks", name: "X", w: 10, h: 10, shapes: [rect("r")] }), /view/i);
  // gone with its card
  await runTool(ctx, "delete_card", { id: made.id, confirm: true });
  assert.equal(P.vectorsRoot(doc).has(made.id), false);
});

test("a long table is made short, and says so; a short one is whole", async () => {
  const board = createBoardRow("Tables");
  const ctx = httpToolCtx(board, ada, false);
  await runTool(ctx, "add_section", { name: "S" });
  const long = (await runTool(ctx, "add_table", { section: "S", name: "Long", columns: ["n"], rows: Array.from({ length: 60 }, (_, i) => [i]) })) as { id: string };
  const short = (await runTool(ctx, "add_table", { section: "S", name: "Short", columns: ["n"], rows: [[1], [2]] })) as { id: string };
  const m = P.boardMaps(getBoard(board).doc);
  const [a, b] = [m.objects.get(long.id), m.objects.get(short.id)] as KeptTable[];
  assert.equal(P.tableRowsShown(a!), P.TABLE_SHOWN);
  assert.equal(P.tableRowsShown({ ...a!, allRows: true }), 61);
  assert.equal(P.tableRowsShown(b!), 3);
  for (const showRows of [-1, 0, 2.5, NaN, "4" as never]) assert.equal(P.tableRowsShown({ rows: 30, showRows }), 30);
});

test("a kept grid carries a drawing whole, and opening it gives the shapes their pictures again", async () => {
  const board = createBoardRow("Kept drawing");
  const ctx = httpToolCtx(board, ada, false);
  const headers = { cookie: `foundation_session=${auth.createSession(ada.id)}` };
  const req = { headers, method: "GET", url: "/x", query: new URLSearchParams() } as never;
  await runTool(ctx, "add_section", { name: "S" });
  const file = await storeFile(Buffer.from("89504e470d0a1a0a", "hex"), { name: "p.png", mime: "image/png", boardId: board, userId: ada.id });
  const src = `/files/${file.id}`;
  const shapes = [rect("r"), { id: "p", type: "image", at: 1, x: 0, y: 0, w: 5, h: 5, fills: [{ kind: "image", src, fit: "cover" }] }];
  await runTool(ctx, "add_drawing", { section: "S", name: "D", w: 50, h: 50, shapes });
  const { grid } = await keptGridRoute(req, board);
  const card = grid.cards[0] as KeptPanel;
  assert.equal(card.panel, "vector");
  assert.equal(card.shapes?.length, shapes.length);
  assert.deepEqual(grid.files, [file.id]);
  const opened = (await openGridRoute(req, async () => ({ grid, request_id: "o1" }))) as { board: string };
  const doc = getBoard(opened.board).doc;
  const id = [...P.boardMaps(doc).objects.keys()][0]!;
  assert.notEqual(id, card.id);
  assert.equal(P.vectorNodesOf(doc, id).length, shapes.length);
});

// ---------- a Figma file ----------

const SCHEMA = `
enum NodeType { NONE = 0; DOCUMENT = 1; CANVAS = 2; FRAME = 4; VECTOR = 6; RECTANGLE = 7; TEXT = 13; SYMBOL = 15; INSTANCE = 16; TABLE = 30; STICKY = 31; }
enum PaintType { SOLID = 0; GRADIENT_LINEAR = 1; IMAGE = 5; }
enum Scale { STRETCH = 0; FIT = 1; FILL = 2; }
enum Winding { NONZERO = 0; ODD = 1; }
message GUID { uint sessionID = 1; uint localID = 2; }
message Parent { GUID guid = 1; string position = 2; }
struct Vector { float x; float y; }
struct Matrix { float m00; float m01; float m02; float m10; float m11; float m12; }
struct Color { float r; float g; float b; float a; }
message Image { byte[] hash = 1; }
message Stop { Color color = 1; float position = 2; }
message Paint { PaintType type = 1; Color color = 2; float opacity = 3; bool visible = 4; Image image = 5; Scale imageScaleMode = 6; Matrix transform = 7; Stop[] stops = 8; }
message Path { Winding windingRule = 1; uint commandsBlob = 2; }
message FontName { string family = 1; string style = 2; }
enum LineType { PLAIN = 0; ORDERED_LIST = 1; UNORDERED_LIST = 2; }
enum Resize { NONE = 0; WIDTH_AND_HEIGHT = 1; HEIGHT = 2; }
enum Decoration { NONE = 0; UNDERLINE = 1; STRIKETHROUGH = 2; }
enum AlignX { LEFT = 0; CENTER = 1; RIGHT = 2; }
enum AlignY { TOP = 0; CENTER = 1; BOTTOM = 2; }
message TextLine { LineType lineType = 1; uint indentationLevel = 2; }
message TextData { string characters = 1; uint[] characterStyleIDs = 2; NodeChange[] styleOverrideTable = 3; TextLine[] lines = 4; }
message Baseline { uint firstCharacter = 1; float lineY = 2; }
message DerivedText { Baseline[] baselines = 1; }
message GuidPath { GUID[] guids = 1; }
message Entry { GUID id = 1; string position = 2; float size = 3; }
message Entries { Entry[] entries = 1; }
message SymbolData { GUID symbolID = 1; NodeChange[] symbolOverrides = 2; }
message Overrides { NodeChange[] overrides = 1; }
message NodeChange { GUID guid = 1; Parent parentIndex = 2; NodeType type = 3; string name = 4; bool visible = 5; float opacity = 6; Vector size = 7; Matrix transform = 8; Paint[] fillPaints = 9; Paint[] strokePaints = 10; float strokeWeight = 11; Path[] fillGeometry = 12; float fontSize = 13; FontName fontName = 14; TextData textData = 15; SymbolData symbolData = 16; GuidPath guidPath = 17; Entries tableRowPositions = 18; Entries tableColumnPositions = 19; Entries tableColumnWidths = 20; Overrides nodeGenerationData = 21; bool internalOnly = 22; float cornerRadius = 23; bool mask = 24; bool resizeToFit = 25; uint styleID = 26; Resize textAutoResize = 27; Decoration textDecoration = 28; DerivedText derivedTextData = 29; AlignX textAlignHorizontal = 30; AlignY textAlignVertical = 31; }
message Blob { byte[] bytes = 1; }
message Message { NodeChange[] nodeChanges = 1; Blob[] blobs = 2; }
`;
const HASH = "ab".repeat(20);
function figFile(nodeChanges: object[], blobs: object[]) {
  const schema = kiwi.parseSchema(SCHEMA);
  const chunks = [Buffer.from(kiwi.encodeBinarySchema(schema)), Buffer.from(kiwi.compileSchema(schema).encodeMessage({ nodeChanges, blobs }))].map((b) => deflateRawSync(b));
  const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const canvas = Buffer.concat([Buffer.from("fig-kiwi"), u32(70), ...chunks.flatMap((c) => [u32(c.length), c])]);
  // a stored zip: what Figma writes
  const parts: Buffer[] = [];
  const dir: Buffer[] = [];
  let at = 0;
  for (const [name, body] of [["canvas.fig", canvas], [`images/${HASH}`, Buffer.from("89504e470d0a1a0a", "hex")]] as const) {
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(body.length, 22);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(body.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(head, Buffer.from(name), body);
    dir.push(entry, Buffer.from(name));
    at += 30 + name.length + body.length;
  }
  const index = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(2, 8);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(at, 16);
  const path = join(process.env.FOUNDATION_DATA_DIR!, "Made up.fig");
  writeFileSync(path, Buffer.concat([...parts, index, end]));
  return path;
}

test("a Figma file becomes drawings, pictures, words and a short table, in the places they stood", () => {
  const g = (localID: number) => ({ sessionID: 0, localID });
  const inn = (up: number, position: string) => ({ guid: g(up), position });
  const at = (x: number, y: number) => ({ m00: 1, m01: 0, m02: x, m10: 0, m11: 1, m12: y });
  const solid = (r: number, gg: number, b: number) => [{ type: "SOLID", color: { r, g: gg, b, a: 1 }, opacity: 1, visible: true }];
  const tri = Buffer.alloc(1 + 8 + 9 + 9 + 1);
  let o = 0;
  for (const [c, x, y] of [[1, 0, 0], [2, 40, 0], [2, 20, 30]] as const) ((tri[o] = c), tri.writeFloatLE(x, o + 1), tri.writeFloatLE(y, o + 5), (o += 9));
  tri[o] = 0;
  const rows = Array.from({ length: 30 }, (_, i) => ({ id: { sessionID: 9, localID: 100 + i }, position: String.fromCharCode(33 + i) }));
  const cols = [{ id: { sessionID: 9, localID: 1 }, position: "!", size: 192 }, { id: { sessionID: 9, localID: 2 }, position: "\"", size: 256 }];
  const path = figFile([
    { guid: g(0), type: "DOCUMENT", name: "Document" },
    { guid: g(1), parentIndex: inn(0, "!"), type: "CANVAS", name: "Marks" },
    { guid: g(2), parentIndex: inn(0, "~"), type: "CANVAS", name: "Hidden", internalOnly: true },
    { guid: g(3), parentIndex: inn(2, "!"), type: "SYMBOL", name: "Badge", size: { x: 50, y: 20 }, transform: at(0, 0), fillPaints: solid(1, 0, 0) },
    { guid: g(4), parentIndex: inn(3, "!"), type: "TEXT", name: "t", size: { x: 50, y: 20 }, transform: at(4, 2), fontSize: 12, fontName: { family: "Inter", style: "Semi Bold" }, textData: { characters: "Label" }, fillPaints: solid(1, 1, 1) },
    { guid: g(10), parentIndex: inn(1, "!"), type: "FRAME", name: "Logo", size: { x: 200, y: 100 }, transform: at(1000, 500), fillPaints: solid(1, 1, 1) },
    { guid: g(11), parentIndex: inn(10, "!"), type: "VECTOR", name: "Mark", size: { x: 40, y: 30 }, transform: at(10, 10), fillPaints: solid(0, 0, 1), fillGeometry: [{ windingRule: "NONZERO", commandsBlob: 0 }] },
    { guid: g(12), parentIndex: inn(10, "\""), type: "INSTANCE", name: "Badge", size: { x: 50, y: 20 }, transform: at(100, 40), symbolData: { symbolID: g(3), symbolOverrides: [{ guidPath: { guids: [g(4)] }, textData: { characters: "Changed" } }] } },
    { guid: g(13), parentIndex: inn(10, "#"), type: "RECTANGLE", name: "Off", visible: false, size: { x: 5, y: 5 }, transform: at(0, 0), fillPaints: solid(0, 0, 0) },
    { guid: g(14), parentIndex: inn(10, "$"), type: "FRAME", resizeToFit: true, name: "Cut", size: { x: 60, y: 60 }, transform: at(20, 20) },
    { guid: g(15), parentIndex: inn(14, "!"), type: "FRAME", resizeToFit: true, mask: true, name: "Cutter", size: { x: 30, y: 30 }, transform: at(5, 5) },
    { guid: g(16), parentIndex: inn(15, "!"), type: "RECTANGLE", name: "Hole", size: { x: 30, y: 30 }, transform: at(0, 0), fillPaints: solid(0, 0, 0) },
    { guid: g(17), parentIndex: inn(14, "\""), type: "RECTANGLE", name: "Under", size: { x: 60, y: 60 }, transform: at(0, 0), fillPaints: solid(0, 1, 0) },
    { guid: g(20), parentIndex: inn(1, "\""), type: "RECTANGLE", name: "Photo", size: { x: 300, y: 200 }, transform: at(1400, 500), fillPaints: [{ type: "IMAGE", image: { hash: Buffer.from(HASH, "hex") }, imageScaleMode: "FILL", opacity: 1, visible: true }] },
    { guid: g(21), parentIndex: inn(1, "#"), type: "TEXT", name: "Title", size: { x: 300, y: 50 }, transform: at(1000, 300), fontSize: 40, fontName: { family: "Inter", style: "Bold" }, textData: { characters: "Our marks" }, fillPaints: solid(0, 0, 0) },
    { guid: g(22), parentIndex: inn(1, "$"), type: "TABLE", name: "Table", size: { x: 448, y: 1000 }, transform: at(1000, 900), tableRowPositions: { entries: rows }, tableColumnPositions: { entries: cols }, tableColumnWidths: { entries: cols }, nodeGenerationData: { overrides: [{ guidPath: { guids: [g(99), rows[3]!.id, cols[1]!.id] }, textData: { characters: "In the fourth row" } }] } },
  ], [{ bytes: tri }]);
  const read = figmaGrids(path);
  read.close();
  assert.equal(read.grids.length, 1);
  const { grid, dropped } = P.parseKeptGrid(JSON.parse(JSON.stringify(read.grids[0])));
  assert.ok(!dropped, "nothing in it was refused");
  assert.deepEqual(grid.sections.map((s) => s.name), ["Marks"]);
  const logo = grid.cards.find((c) => c.name === "Logo") as KeptPanel;
  assert.deepEqual([logo.panel, logo.w, logo.h, logo.x, logo.y], ["vector", 200, 100, 0, 200]);
  const mark = logo.shapes!.find((s) => s.name === "Mark")!;
  assert.equal(mark.d, "M0 0L40 0L20 30Z");
  assert.deepEqual([mark.x, mark.y, mark.fills], [10, 10, [{ kind: "solid", color: "#0000ff" }]]);
  const words = logo.shapes!.find((s) => s.type === "text")!;
  assert.equal(words.text!.chars, "Changed", "an instance shows its own words");
  assert.equal(words.text!.weight, 600);
  assert.ok(!logo.shapes!.some((s) => s.name === "Off" || s.name === "Hole"));
  const cut = logo.shapes!.find((s) => s.mask)!;
  assert.deepEqual([cut.type, cut.d, cut.x, cut.y], ["path", "M0 0L30 0L30 30L0 30Z", 5, 5], "a group that masks is its shapes' outline, not a black box");
  const photo = grid.cards.find((c) => c.kind === "media")!;
  assert.equal("src" in photo && photo.src, `/files/${HASH}`);
  assert.deepEqual(grid.files, [HASH]);
  const title = grid.cards.find((c) => c.kind === "note")!;
  assert.ok("line" in title && title.line && title.text === "Our marks" && title.px === 40);
  const table = grid.cards.find((c) => c.kind === "table") as KeptTable;
  assert.deepEqual([table.rows, table.cols, table.showRows, table.cells["1,3"]], [30, 2, 12, "In the fourth row"]);
  // laid into a board, every shape is there
  const doc = new Y.Doc();
  let n = 0;
  P.layKeptGrid(doc, grid, (p) => `${p}_${n++}`);
  const laid = [...P.boardMaps(doc).objects.values()].find((c) => c.name === "Logo")!;
  assert.equal(P.vectorNodesOf(doc, laid.id).length, logo.shapes!.length);
  assert.ok(!readFileSync(path).includes("Our marks"), "the words are packed, not in the clear: the reader unpacked them");
});

test("a Figma text keeps how its box is held, where its lines broke, and every stretch's font and look", () => {
  const g = (localID: number) => ({ sessionID: 0, localID });
  const at = (x: number, y: number) => ({ m00: 1, m01: 0, m02: x, m10: 0, m11: 1, m12: y });
  const ink = (r: number) => [{ type: "SOLID", color: { r, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }];
  const text = (n: number, characters: string, more: object) => ({ guid: g(n), parentIndex: { guid: g(2), position: String.fromCharCode(33 + n) }, type: "TEXT", name: `t${n}`, size: { x: 200, y: 72 }, transform: at(0, n * 80), fontSize: 20, fontName: { family: "Inter", style: "Regular" }, fillPaints: ink(0), ...more, textData: { characters, ...(more as { textData?: object }).textData } });
  const path = figFile([
    { guid: g(0), type: "DOCUMENT", name: "Document" },
    { guid: g(1), parentIndex: { guid: g(0), position: "!" }, type: "CANVAS", name: "Page" },
    { guid: g(2), parentIndex: { guid: g(1), position: "!" }, type: "FRAME", name: "Panel", size: { x: 400, y: 600 }, transform: at(0, 0), fillPaints: ink(1) },
    text(3, "Start lift", { textAutoResize: "NONE", textAlignHorizontal: "CENTER", textAlignVertical: "CENTER", derivedTextData: { baselines: [{ firstCharacter: 0, lineY: 0 }] } }),
    text(4, "Lift only from the marked points", { textAutoResize: "HEIGHT", textDecoration: "STRIKETHROUGH", derivedTextData: { baselines: [{ firstCharacter: 0, lineY: 0 }, { firstCharacter: 15, lineY: 26 }] } }),
    text(5, "NV", { textAutoResize: "WIDTH_AND_HEIGHT" }),
    text(6, "Load 40 kg", { textAutoResize: "WIDTH_AND_HEIGHT", textData: { characterStyleIDs: [0, 0, 0, 0, 0, 7, 7], styleOverrideTable: [{ styleID: 7, fontName: { family: "Georgia", style: "Bold" }, textDecoration: "UNDERLINE", fillPaints: ink(1) }] } }),
    text(7, "Check\nLift now", { textAutoResize: "HEIGHT", textData: { characterStyleIDs: [0, 0, 0, 0, 0, 0, 7, 7, 7, 7], styleOverrideTable: [{ styleID: 7, fontName: { family: "Inter", style: "Bold" } }], lines: [{ lineType: "UNORDERED_LIST", indentationLevel: 1 }, { lineType: "UNORDERED_LIST", indentationLevel: 1 }] }, derivedTextData: { baselines: [{ firstCharacter: 0, lineY: 0 }, { firstCharacter: 6, lineY: 26 }, { firstCharacter: 11, lineY: 52 }] } }),
  ], []);
  const read = figmaGrids(path);
  read.close();
  const { grid } = P.parseKeptGrid(JSON.parse(JSON.stringify(read.grids[0])));
  const all = (grid.cards[0] as KeptPanel).shapes!.filter((s) => s.text).sort((a, b) => a.y - b.y);
  const t = (n: number) => all[n - 3]!.text!;
  assert.deepEqual([t(3).wrap, t(3).fixed, t(3).breaks, t(3).align, t(3).valign], [true, true, [], "center", "middle"], "a label in its button: a box that keeps its height, one line");
  assert.deepEqual([t(4).wrap, t(4).fixed, t(4).breaks, t(4).strike, t(4).line], [true, false, [15], true, 26]);
  assert.deepEqual([t(5).wrap, t(5).fixed, t(5).breaks], [undefined, undefined, undefined]);
  assert.deepEqual(t(6).runs, [{ n: 5 }, { n: 2, font: "Georgia", weight: 700, italic: false, underline: true, strike: false, color: "#ff0000" }, { n: 3 }]);
  assert.equal(t(7).chars, "• Check\n• Lift now");
  assert.deepEqual([t(7).runs, t(7).breaks], [[{ n: 8 }, { n: 6, weight: 700, italic: false }, { n: 4 }], [15]], "a list's marks move its styles and its lines along");
});

test("a text's own fields are read as untrusted, and what it is stays through a scale", () => {
  const text = (more: object) => P.vectorNodeFrom({ id: "t", type: "text", at: 0, x: 0, y: 0, w: 80, h: 20, text: { chars: "Hello", size: 16, ...more } })!.text!;
  assert.deepEqual(text({ fixed: "yes", strike: 1, wrap: true, breaks: [] }), { chars: "Hello", size: 16, wrap: true, breaks: [] });
  assert.deepEqual(text({ breaks: [], fixed: false, strike: true }), { chars: "Hello", size: 16, fixed: false, strike: true });
  assert.deepEqual(text({ runs: [{ n: 2, font: "x\"};", underline: "a", strike: true }] }).runs, [{ n: 2, strike: true }]);
  const nodes: VectorNode[] = [rect("g", { type: "group", w: 80, h: 20 }), { id: "t", in: "g", type: "text", at: 0, x: 0, y: 0, w: 80, h: 20, text: { chars: "A", size: 10, line: 12, letter: 2, runs: [{ n: 1, size: 20 }] } }];
  const big = P.scaleVector(nodes, "g", 2, 2).find((n) => n.id === "t")!.text!;
  assert.deepEqual([big.size, big.line, big.letter, big.runs], [20, 24, 4, [{ n: 1, size: 40 }]]);
  const pulled = P.scaleVector([{ ...nodes[1]!, in: undefined }], "t", 1, 2)[0]!.text!;
  assert.deepEqual([pulled.wrap, pulled.fixed, pulled.size], [true, true, 10]);
});

test("many shapes of one look are gathered into fewer without moving, and near things are one drawing", () => {
  const line = (id: string, x: number, color = "#201e19"): VectorNode => ({ id, type: "path", at: x, x, y: 5, w: 1, h: 1, d: "M0 0L1 1", stroke: { paints: [{ kind: "solid", color }], w: 1 } });
  const out = gather([line("a", 0), line("b", 10), line("c", 20, "#ffffff"), line("d", 30)]) as VectorNode[];
  assert.deepEqual(out.map((n) => n.id), ["a", "c", "d"]);
  assert.deepEqual([out[0]!.x, out[0]!.w, out[0]!.d], [0, 11, "M0 0L1 1M10 0L11 1"]);
  assert.equal((gather([line("a", 0), line("c", 20, "#ffffff"), line("d", 30)], true) as VectorNode[]).length, 2);
  const flat = ungroupPlain([rect("g", { type: "group", x: 100, y: 0, fills: undefined }), rect("k", { in: "g", x: 5 })]) as VectorNode[];
  assert.deepEqual(flat.map((n) => [n.id, n.x, n.in]), [["k", 105, undefined]]);
  const box = (x: number) => ({ box: { x, y: 0, w: 10, h: 10 } });
  assert.deepEqual((clusters([box(0), box(500), box(30)], 48) as unknown[][]).map((c) => c.length).sort(), [1, 2]);
});

test("sections of a file stand close together, none over another, a large one leaving room for small ones beside it", () => {
  const sizes = [[7000, 5600], [400, 300], [500, 200], [2500, 1100], [300, 90], [600, 3700]];
  const areas = sizes.map(([w, h], i) => ({ id: `s${i}`, name: `S${i}`, w, h, cards: [{ id: `c${i}`, sectionId: `s${i}` }] }));
  const [grid] = gridsOf("Made up", areas, {}, 1e6);
  const seen = new Set<string>();
  for (const [i, s] of grid.sections.entries()) {
    for (let x = s.c0; x <= s.c1; x++) for (let y = s.r0; y <= s.r1; y++) {
      assert.ok(!seen.has(`${x},${y}`), "one cell, one section");
      seen.add(`${x},${y}`);
    }
    const room = (t: number[], a: number, b: number) => t.slice(a, b + 1).reduce((n, v) => n + v, 0);
    assert.ok(room(grid.tracks.cols, s.c0, s.c1) >= sizes[i]![0]! && room(grid.tracks.rows, s.r0, s.r1) >= sizes[i]![1]!, "what is in it fits");
  }
  assert.ok(seen.size > grid.tracks.cols.length * grid.tracks.rows.length * 0.6, "mostly filled");
});
