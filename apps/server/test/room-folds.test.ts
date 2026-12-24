/**
 * A section put on a line, a table folded, and the room between sections, as an agent does them (2026-12-23;
 * protocol tracks.ts, columntools.ts placeSection and space_sections, shapetools.ts size_card).
 * - add_section puts one between two neighbours, before or after one, or as a low band across the whole line, and
 *   every other section keeps the cells it had.
 * - Two sections that share no line are refused, and nothing is made.
 * - A folded table keeps every cell, and folding is refused where there is no bar to fold to.
 * - More room makes every track larger by the same amount, so every section keeps its size; back to close is the
 *   grid as it was, with no `room` written; whoever writes the tracks next keeps it; a kept grid carries it.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-room-"));

const { run } = await import("../src/db.ts");
const { upsertUser } = await import("../src/auth.ts");
const { runTool, httpToolCtx, goingBy } = await import("../src/tools.ts");
const { closeBoards, createBoardRow, getBoard } = await import("../src/boards.ts");
const P = await import("@foundation/protocol");
const { boardMaps, describeBoard, layKeptGrid, lineBetween, openTrack, parseKeptGrid, readTracks, roomOf, runOf, sectionInset, tableCellsOf, withRoom } = P;

after(() => closeBoards());

const mira = upsertUser("mira@formindustries.com", "Mira Sol");
const vic = upsertUser("vic@formindustries.com", "Vic");
run("update users set role = 'viewer' where id = ?", vic.id);
const as = (board: string, user = mira) => goingBy(httpToolCtx(board, user, false), "Ada");

/** Costs over Revenue in the first column, Plants beside them the height of both */
async function grid(name: string) {
  const b = createBoardRow(name);
  const doc = getBoard(b).doc;
  const start = [...boardMaps(doc).sections.values()].map((s) => ({ name: s.id }));
  await runTool(as(b), "lay_columns", { columns: [{ sections: [...start, { name: "Costs" }, { name: "Revenue" }] }, { sections: [{ name: "Plants" }, { name: "Sites", rows: start.length + 1 }] }] });
  return { b, doc, top: start.length };
}
const spans = (doc: Y.Doc) => Object.fromEntries([...boardMaps(doc).sections.values()].map((s) => [s.name, [s.c0, s.c1, s.r0, s.r1]]));

test("a section goes on the line between two, and the rest keep their cells", async () => {
  const { b, doc, top } = await grid("Between");
  const before = spans(doc);
  await runTool(as(b), "add_section", { name: "Margins", between: ["Revenue", "Costs"] });
  const now = spans(doc);
  assert.deepEqual(now.Margins, [0, 0, top + 1, top + 1]);
  assert.deepEqual(now.Costs, before.Costs);
  assert.deepEqual(now.Revenue, [0, 0, top + 2, top + 2]);
  assert.deepEqual(now.Plants, before.Plants);
  assert.equal(now.Sites[3], before.Sites[3] + 1, "a section across the line grows over the new row");
  assert.equal(readTracks(doc).rows.length, top + 3);
  // before one, by its side
  await runTool(as(b), "add_section", { name: "Notes", beside: "Margins", side: "above" });
  assert.deepEqual(spans(doc).Notes, [0, 0, top + 1, top + 1]);
  await assert.rejects(() => runTool(as(b, vic), "add_section", { name: "No", between: ["Costs", "Notes"] }), /View only/);
});

test("two sections that share no line are refused, and nothing is made", async () => {
  const { b, doc } = await grid("Apart");
  await runTool(as(b), "add_section", { name: "Far", beside: "Plants" });
  const before = JSON.stringify([spans(doc), readTracks(doc)]);
  await assert.rejects(() => runTool(as(b), "add_section", { name: "X", between: ["Costs", "Far"] }), /don't share a line/);
  await assert.rejects(() => runTool(as(b), "add_section", { name: "X", between: ["Costs", "Nowhere"] }), /no section “Nowhere”/);
  await assert.rejects(() => runTool(as(b), "add_section", { name: "X", across: true }), /Say where/);
  assert.equal(JSON.stringify([spans(doc), readTracks(doc)]), before);
});

test("across: a low band along as much of the line as no section lies over", async () => {
  const { b, doc } = await grid("Band");
  const r = spans(doc).Plants[3];
  await runTool(as(b), "add_section", { name: "Second half", beside: "Plants", side: "below", across: true });
  const cols = readTracks(doc).cols.length;
  assert.deepEqual(spans(doc)["Second half"], [0, cols - 1, r + 1, r + 1]);
  assert.equal(readTracks(doc).rows[r + 1], P.BAND_PX.row);
  // Sites runs over the line under Costs: the band stops at it
  const g = { cols: [1, 1, 1], rows: [1, 1] };
  const over = [{ c0: 2, c1: 2, r0: 0, r1: 1 }];
  assert.deepEqual(runOf(g, over, { axis: "row", line: 0, from: 0, to: 0 }), { from: 0, to: 1 });
});

test("a line between two is the stretch they both stand on", () => {
  const s = (c0: number, c1: number, r0: number, r1: number) => ({ c0, c1, r0, r1 });
  assert.deepEqual(lineBetween(s(0, 1, 0, 0), s(1, 2, 1, 1)), { axis: "row", line: 0, from: 1, to: 1 });
  assert.deepEqual(lineBetween(s(1, 1, 0, 2), s(0, 0, 1, 1)), { axis: "col", line: 0, from: 1, to: 1 });
  assert.equal(lineBetween(s(0, 0, 0, 0), s(1, 1, 1, 1)), null, "corner to corner");
  assert.equal(lineBetween(s(0, 0, 0, 0), s(0, 0, 2, 2)), null, "one between them already");
  // the near edge of the grid is a line too
  const o = openTrack({ cols: [5], rows: [7] }, [s(0, 0, 0, 0)], { axis: "row", line: -1, from: 0, to: 0 }, 9);
  assert.deepEqual([o.grid.rows, o.sections[0], o.span], [[9, 7], s(0, 0, 1, 1), s(0, 0, 0, 0)]);
});

test("a table folds to its bar and opens again, with every cell kept", async () => {
  const { b, doc } = await grid("Folds");
  const t = (await runTool(as(b), "add_table", { section: "Costs", name: "Bill", columns: ["Part", "Cost"], rows: [["Rotor", 4], ["Shaft", 2]], folded: true })) as { id: string };
  const n = (await runTool(as(b), "add_text", { section: "Costs", text: "A line" })) as { id: string };
  const card = () => boardMaps(doc).objects.get(t.id) as { folded?: boolean };
  assert.equal(card().folded, true);
  assert.match(describeBoard(doc), /table "Bill".*folded to its bar/);
  const cells = JSON.stringify(tableCellsOf(doc, t.id));
  await runTool(as(b), "size_card", { id: t.id, folded: false });
  assert.equal(card().folded, false);
  await runTool(as(b), "size_card", { id: t.id, folded: true });
  assert.equal(card().folded, true);
  await runTool(as(b), "size_card", { id: t.id, column_widths: [200, null] });
  assert.equal(card().folded, true, "sizing it leaves it folded");
  assert.equal(JSON.stringify(tableCellsOf(doc, t.id)), cells);
  await assert.rejects(() => runTool(as(b), "size_card", { id: n.id, folded: true }), /can't be folded/);
});

test("more room keeps every section its size, and close again is the grid as it was", async () => {
  const { b, doc } = await grid("Room");
  const was = readTracks(doc);
  assert.equal(roomOf(was), "close");
  const inner = (t: ReturnType<typeof readTracks>) => t.cols.map((w) => w - 2 * sectionInset(t));
  await runTool(as(b), "space_sections", { room: "wide" });
  assert.equal(readTracks(doc).room, "wide");
  assert.deepEqual(inner(readTracks(doc)), inner(was));
  assert.match(describeBoard(doc), /Room between sections: wide/);
  // whoever writes the tracks next keeps it, and a new section comes out as large as the others
  await runTool(as(b), "add_section", { name: "Later" });
  await runTool(as(b), "add_section", { name: "Between", between: ["Costs", "Revenue"] });
  assert.equal(readTracks(doc).room, "wide");
  assert.equal(inner(readTracks(doc)).at(-1), inner(was)[0]);
  await runTool(as(b), "space_sections", { room: "open" });
  await runTool(as(b), "space_sections", { room: "close" });
  assert.deepEqual(readTracks(doc).cols.slice(0, was.cols.length), was.cols);
  assert.ok(!("room" in readTracks(doc)), "a close grid writes nothing new");
  await assert.rejects(() => runTool(as(b, vic), "space_sections", { room: "open" }), /View only/);
  await assert.rejects(() => runTool(as(b), "space_sections", { room: "vast" }));
  // anything else a device wrote reads as close
  assert.equal(roomOf({ room: "vast" }), "close");
  assert.deepEqual(withRoom(withRoom({ cols: [1560], rows: [1160] }, "wide"), "close"), { cols: [1560], rows: [1160] });
});

test("a kept grid carries its room and its folded tables", async () => {
  const { b, doc } = await grid("Kept");
  await runTool(as(b), "add_table", { section: "Costs", name: "Bill", columns: ["Part"], rows: [["Rotor"]], folded: true });
  await runTool(as(b), "space_sections", { room: "open" });
  const kept = JSON.parse(JSON.stringify(await runTool(as(b), "keep_grid", {})));
  const open = (raw: unknown) => {
    const { grid: g } = parseKeptGrid(raw);
    const next = new Y.Doc();
    let n = 0;
    next.transact(() => layKeptGrid(next, g, (p) => `${p}_${++n}`));
    return next;
  };
  const back = open(kept);
  assert.deepEqual(readTracks(back), readTracks(doc));
  assert.equal([...boardMaps(back).objects.values()].find((o) => o.kind === "table")?.folded, true);
  assert.ok(!("room" in readTracks(open({ ...kept, tracks: { ...kept.tracks, room: "<b>" } }))), "an odd room in the file is dropped");
});

test("every place on the server that rewrites a grid's tracks keeps the rest of them", () => {
  const dir = new URL("../src/", import.meta.url);
  // written whole on purpose: a grid laid for the first time
  const whole = new Set(["characters.ts", "companygrid.ts", "seed.ts", "slacklive.ts", "systemgrids.ts"]);
  const found: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts")))
    for (const line of readFileSync(new URL(f, dir), "utf8").split("\n")) {
      const at = line.indexOf('set("tracks", {');
      if (at >= 0 && !line.slice(at).startsWith('set("tracks", { ...') && !(whole.has(f) && /new Array|\[\d/.test(line.slice(at)) ) && !(whole.has(f) && /DEFAULT_COL_W \* /.test(line))) found.push(`${f}: ${line.trim()}`);
    }
  assert.deepEqual(found, []);
});

test("a Text can be spoken as a headline, a sentence or a label", async () => {
  const { b, doc } = await grid("Voices");
  const say = (args: object) => runTool(as(b), "add_text", { section: "Costs", text: "Six boats a morning", ...args }) as Promise<{ id: string }>;
  const card = (id: string) => boardMaps(doc).objects.get(id) as { voice?: string; font?: string; w: number; h: number };
  const bold = await say({});
  const light = await say({ voice: "display", font: "mono" });
  assert.deepEqual([card(bold.id).voice, card(light.id).voice, card(light.id).font], [undefined, "display", "mono"]);
  assert.ok(card(light.id).h < card(bold.id).h, "a headline's lines are close");
  await runTool(as(b), "update_card", { id: light.id, voice: "quiet" });
  assert.equal(card(light.id).voice, "quiet");
  await runTool(as(b), "update_card", { id: light.id, voice: "bold" });
  assert.equal("voice" in card(light.id), false);
  const t = (await runTool(as(b), "add_table", { section: "Costs", name: "Bill", columns: ["Part"], rows: [["Rotor"]] })) as { id: string };
  await assert.rejects(() => runTool(as(b), "update_card", { id: t.id, voice: "quiet" }), /are a Text's/);
  await assert.rejects(() => say({ voice: "loud" }));
});
