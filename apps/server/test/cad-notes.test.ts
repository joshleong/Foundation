/**
 * Notes drawn on a CAD card's model (protocol cadnotes.ts): one board entry each, read as untrusted, and going wherever
 * the card goes: removed with it (delete_card), copied with it (copy_card), carried to another board (send_to_board),
 * and kept in a kept grid and opened again from it. A viewer's socket can't write them, as it can't write anything.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import { CAD_NOTE_POINTS, cadNoteFrom, cadNotesOf, keepGrid, layKeptGrid, parseKeptGrid, setCadNote, type CadNote, type PanelDoc } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-cadnotes-"));


const auth = await import("../src/auth.ts");
const { closeBoards, createBoardRow, editBoard, getBoard } = await import("../src/boards.ts");
const { runTool, httpToolCtx } = await import("../src/tools.ts");

after(() => closeBoards());

const stroke = (id: string, n: Partial<CadNote> = {}): CadNote => ({ id, kind: "ink", on: "surface", ink: "rose", points: [0, 0, 0, 1, 1, 1], from: [0, 0, 1], by: "Ada", at: 1, ...n });

test("a note is read from the board as untrusted: rebuilt from its fields, or not there", () => {
  assert.deepEqual(cadNoteFrom(stroke("a")), stroke("a"));
  assert.equal(cadNoteFrom({ ...stroke("a"), points: [0, 0, 0, 1, 1] }), null, "points come in threes");
  assert.equal(cadNoteFrom({ ...stroke("a"), points: [0, 0, 0] }), null, "a stroke has two points at least");
  assert.equal(cadNoteFrom({ ...stroke("a"), points: Array(CAD_NOTE_POINTS * 3 + 3).fill(1) }), null, "and a limit");
  assert.equal(cadNoteFrom({ ...stroke("a"), points: [0, 0, NaN, 1, 1, 1] }), null);
  assert.equal(cadNoteFrom({ ...stroke("a"), from: [0, 0, 0] }), null, "made looking from somewhere");
  assert.equal(cadNoteFrom({ ...stroke("a"), id: "../../x" }), null);
  assert.equal(cadNoteFrom({ ...stroke("a"), kind: "text", points: [1, 2, 3] }), null, "words need words");
  const words = cadNoteFrom({ ...stroke("w"), kind: "text", points: [1, 2, 3], text: ` ${"x".repeat(400)} `, ink: "purple", by: 7, extra: "dropped" })!;
  assert.equal(words.text!.length, 280);
  assert.equal(words.ink, "rose");
  assert.equal(words.by, "");
  assert.equal("extra" in words, false);
  assert.deepEqual(words.from, [0, 0, 1]);
  // a stroke may say something, and carry a voice clip: an archived file, a sound, a length
  const voiced = cadNoteFrom({ ...stroke("v"), text: "Chamfer", voice: { fileId: "f_abc", ms: 4200.4, mime: "audio/webm;codecs=opus", peaks: [0, 0.5, 1] } })!;
  assert.equal(voiced.text, "Chamfer");
  assert.deepEqual(voiced.voice, { fileId: "f_abc", ms: 4200, mime: "audio/webm;codecs=opus", peaks: [0, 0.5, 1] });
  for (const bad of [{ fileId: "../x", ms: 10, mime: "audio/webm" }, { fileId: "f", ms: 10, mime: "text/html" }, { fileId: "f", ms: -1, mime: "audio/webm" }, { fileId: "f", ms: 10 * 60_000, mime: "audio/webm" }, "f"])
    assert.equal(cadNoteFrom({ ...stroke("v"), voice: bad })?.voice, undefined, `${JSON.stringify(bad)} is not a clip`);
  assert.equal(cadNoteFrom({ ...stroke("v"), voice: { fileId: "f", ms: 10, mime: "audio/webm", peaks: [2] } })?.voice?.peaks, undefined, "a wave of 0..1 or none");
});

test("notes go with their card: removed, copied, carried, kept and opened again", async () => {
  const ada = auth.upsertUser("ada@normal.dev", "Ada");
  const board = createBoardRow("Parts");
  const other = createBoardRow("Elsewhere");
  const sec = "sec_1";
  const card = (id: string): PanelDoc => ({ id, kind: "panel", panel: "file", sectionId: sec, name: `${id}.stl`, x: 0, y: 0, float: false, bornAt: 1, w: 400, h: 300, ports: [], fileId: "f1", mime: "model/stl" });
  editBoard(board, "system", (doc) => {
    const m = doc.getMap("sections");
    m.set(sec, { id: sec, name: "CAD", c0: 0, r0: 0, c1: 0, r1: 0 });
    for (const id of ["keep", "gone", "away"]) {
      doc.getMap("objects").set(id, card(id));
      setCadNote(doc, id, stroke(`${id}-1`));
      setCadNote(doc, id, stroke(`${id}-2`, { kind: "text", points: [1, 2, 3], text: "Break this edge", voice: { fileId: "f_voice", ms: 3000, mime: "audio/webm" } }));
    }
    // a malformed entry next to them costs only itself
    doc.getMap("cadNotes").set("keep/bad", { id: "bad", kind: "ink" });
  });
  const ctx = httpToolCtx(board, ada, true);
  const doc = () => getBoard(board).doc;
  assert.equal(cadNotesOf(doc(), "keep").length, 2);

  await runTool(ctx, "delete_card", { id: "gone", confirm: true });
  assert.equal(cadNotesOf(doc(), "gone").length, 0);
  assert.equal([...doc().getMap("cadNotes").keys()].some((k) => k.startsWith("gone/")), false);

  const copied = (await runTool(ctx, "copy_card", { id: "keep" })) as { copies: string[] };
  assert.deepEqual(cadNotesOf(doc(), copied.copies[0]).map((n) => n.text ?? n.kind), ["ink", "Break this edge"]);

  const read = (await runTool(ctx, "read_card", { id: "keep" })) as { drawnOnIt?: { words: Array<{ text: string; by: string }>; strokes: number } };
  assert.deepEqual(read.drawnOnIt?.words.map((w) => [w.text, w.by]), [["Break this edge", "Ada"]]);
  assert.equal(read.drawnOnIt?.strokes, 1);

  await runTool(ctx, "send_to_board", { id: "away", to_board: other });
  assert.equal(cadNotesOf(doc(), "away").length, 0);
  assert.equal(cadNotesOf(getBoard(other).doc, "away").length, 2);

  // kept: on the card, in the file; opened: on the new card, read note by note
  const kept = keepGrid(doc(), { name: "Parts", builtBy: ["Ada"] });
  const file = JSON.parse(JSON.stringify(kept)) as { cards: Array<{ id: string; drawn?: unknown[] }> };
  const keptCard = file.cards.find((c) => c.id === "keep")!;
  assert.equal(keptCard.drawn?.length, 2);
  // the voice clip is one of the files the kept grid names
  assert.ok(kept.files.includes("f_voice"));
  keptCard.drawn!.push({ id: "bad", kind: "ink", points: "everywhere" });
  const { grid } = parseKeptGrid(file);
  const fresh = new Y.Doc();
  let ids = new Map<string, string>();
  fresh.transact(() => (ids = layKeptGrid(fresh, grid, (p) => `${p}_${Math.random().toString(36).slice(2, 8)}`)));
  assert.equal(cadNotesOf(fresh, ids.get("keep")!).length, 2);
});
