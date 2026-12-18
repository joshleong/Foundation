// node --test scripts/replay-huddle.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as Y from "yjs";
import { replayHuddle } from "./replay-huddle.mjs";

const { boardMaps, encodeTake, setNoteText, setTableCells } = await import("@foundation/protocol");
const from = 10000;
function fixture() {
  const doc = new Y.Doc();
  const { sections, objects } = boardMaps(doc);
  sections.set("lab", { id: "lab", name: "Testing" });
  objects.set("a", { id: "a", kind: "note", sectionId: "lab" });
  objects.set("b", { id: "b", kind: "table", sectionId: "lab" });
  objects.set("other", { id: "other", kind: "note", sectionId: "office" });
  setNoteText(doc, "a", "Draft");
  setTableCells(doc, "b", { A1: "12" });
  const base = Y.encodeStateAsUpdate(doc);
  const before = Y.encodeStateVector(doc);
  setNoteText(doc, "a", "Final");
  const update = Y.encodeStateAsUpdate(doc, before);
  doc.destroy();
  return encodeTake({
    head: { id: "demo", board: "grid", section: "lab", from, to: from + 900, updates: 1,
      events: [{ at: from, type: "agent-in", by: "Mira" }],
      lines: [{ at: from + 500, speaker: "Mira", source: "agent", text: "Done", cardId: "a" }],
      media: [{ fileId: "clip", startedAt: from + 200, endedAt: from + 800, offset: 200 }],
    },
    base, updates: [{ at: from + 500, update }],
    cursors: [
      { at: from + 100, who: [{ n: "Mira", a: 1, portal: "pin", x: 12, y: 30, width: 240 }] },
      { at: from + 800, who: [] },
    ],
  });
}

test("seeking respects the section, edit boundaries, clip start, and portal return", () => {
  const bytes = fixture();
  const early = replayHuddle(bytes, 100);
  assert.deepEqual(early.objects.map(o => o.id), ["a", "b"]);
  assert.equal(early.objects[0].text, "Draft");
  assert.equal(early.objects[1].cells.A1, "12");
  assert.deepEqual(early.portals, [{ name: "Mira", agent: true, mode: "pin", x: 12, y: 30, width: 240 }]);
  assert.equal(early.events[0].offsetMs, 0);
  assert.deepEqual([early.media, early.lines, early.updateOffsets], [[], [], []]);
  const edited = replayHuddle(bytes, 500);
  assert.equal(edited.objects[0].text, "Final");
  assert.equal(edited.lines[0].cardId, "a");
  assert.equal(edited.media[0].fileId, "clip");
  assert.deepEqual(edited.updateOffsets, [500]);
  assert.deepEqual(replayHuddle(bytes).portals, []);
  for (const offset of [-1, 0.5, 901, NaN]) assert.throws(() => replayHuddle(bytes, offset), RangeError);
});

test("CLI prints only JSON on success and rejects out-of-range offsets", async t => {
  const dir = await mkdtemp(join(tmpdir(), "huddle-test-"));
  const path = join(dir, "Example take.frt");
  await writeFile(path, fixture());
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const cli = fileURLToPath(new URL("./replay-huddle.mjs", import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli, path, ...args], { encoding: "utf8" });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).offsetMs, 900);
  assert.equal(JSON.parse(run("0").stdout).offsetMs, 0);
  const error = run("901");
  assert.equal(error.status, 1);
  assert.match(error.stderr, /0 to 900 ms/);
  assert.equal(error.stdout, "");
});
