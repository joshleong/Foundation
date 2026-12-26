/**
 * The agent working in a grid (2026-12-10, Josh: "The agent right now is not reading the context of the board I'm in,
 * and not aware of the stack of images, I asked it to copy the images over into the next section … create other
 * scenarios to test the agent's ability to build things in the grid, copy them, make them, organize sections and
 * connect data together"). Each scenario drives the real tools as a crew agent does, on a grid laid out as a person's:
 *
 *  - what the run is told: the sections in grid order (not the order they were made), an archived one off the grid,
 *    a pile with its pictures named; where the person is (their section, the next and the one before, what they
 *    picked), every name read off the board;
 *  - "copy the images in this stack over into the next section": the pile whole, or each picture as its own image
 *    card in the pile's order; the original stays; the copy is the agent's (`createdBy`), never stamped as a person in
 *    `placed`; the same request_id replays; a viewer can't; nothing goes into an archived section;
 *  - build (sections, notes, a table, a Text), copy (a note, a table's cells, twice), organize (rename, reorder,
 *    move cards between sections, arrange), connect (a table's rows into a node's port and its words into a note; a
 *    formula reading another table).
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-agentgrid-"));
process.env.FOUNDATION_STARTER_DIR = "";
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";

// nothing here reaches the network
globalThis.fetch = (async () => {
  throw new Error("no network in agent-grid.test");
}) as typeof fetch;

const { closeBoards, editBoard, getBoard, createBoardRow } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { runTool } = await import("../src/tools.ts");
const { storeFile } = await import("../src/files.ts");
const { gridViewSchema, whereBlock } = await import("../src/focus.ts");
const { joinCrew, _resetCrew } = await import("../src/crew.ts");
const { fill, stopFlows } = await import("../src/flows.ts");
const P = await import("@foundation/protocol");
const { appendSection, boardMaps, noteTextOf, placedMap, sectionsInOrder, tableCellsOf } = P;
type MediaDoc = import("@foundation/protocol").MediaDoc;
type SectionDoc = import("@foundation/protocol").SectionDoc;

after(() => {
  stopFlows();
  _resetCrew();
  closeBoards();
});

const josh = upsertUser("josh@example.test", "Josh Leong");

/** a grid as a person left it: four sections made out of grid order, one archived, a pile of four pictures */
async function joshsGrid(name: string) {
  const board = createBoardRow(name);
  const files = await Promise.all(["hero.png", "side.png", "detail.png", "night.png"].map((n) => storeFile(Buffer.from(`png ${n} ${name}`), { name: n, mime: "image/png", boardId: board, userId: josh.id })));
  const ids = editBoard(board, "test", (doc) => {
    const m = boardMaps(doc);
    // made in this order; on the grid they read Moodboard, Picks, Shop (columns 0, 1, 2)
    const shop = appendSection(doc, "Shop");
    const mood = appendSection(doc, "Moodboard");
    const picks = appendSection(doc, "Picks");
    const old = appendSection(doc, "Old ideas");
    const at = (s: SectionDoc, c: number) => m.sections.set(s.id, { ...s, c0: c, c1: c, r0: 0, r1: 0 });
    at(mood, 0);
    at(picks, 1);
    at(shop, 2);
    m.sections.set(old.id, { ...old, c0: 3, c1: 3, r0: 0, r1: 0, archived: true, archivedAt: 1 });
    const [own, ...rest] = files;
    const pile: MediaDoc = {
      id: "media_pile",
      kind: "media",
      sectionId: mood.id,
      name: "Lamp refs",
      x: 40,
      y: 30,
      float: true,
      bornAt: 1,
      w: 420,
      h: 320,
      src: `/files/${own.id}`,
      media: "image",
      autoplay: false,
      muted: true,
      fit: "cover",
      stack: rest.map((f, i) => ({ src: `/files/${f.id}`, name: f.name, w: 300 + i * 10, h: 200 + i * 10, ...(i === 1 ? { crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } } : {}) })),
      stackAt: 2,
    };
    m.objects.set(pile.id, pile);
    // a card left in the archived section, and a person's own stamp on the pile, as the server wrote it
    m.objects.set("note_old", { id: "note_old", kind: "note", sectionId: old.id, name: "Old", x: 0, y: 0, float: false, bornAt: 1, w: 300, h: 200, text: "old" } as never);
    placedMap(doc).set(pile.id, { by: josh.id, name: josh.name, at: 5 });
    return { mood: mood.id, picks: picks.id, shop: shop.id, old: old.id };
  });
  const lead = joinCrew({ boardId: board, userId: josh.id, userName: josh.name, runId: `run_${name.replace(/\W/g, "")}`, task: "work the grid" });
  const agent = { boardId: board, actor: lead.name, userId: josh.id, crew: lead.id };
  const m = () => boardMaps(getBoard(board).doc);
  const inSection = (sec: string) => [...m().objects.values()].filter((o) => o.sectionId === sec).sort((a, b) => a.bornAt - b.bornAt);
  return { board, ...ids, agent, lead, m, inSection, files };
}

test("the run sees the grid the person has open: sections in grid order, the archived one off it, the pile's pictures, where they are", async () => {
  const g = await joshsGrid("Seeing the grid");
  const outline = String(await runTool(g.agent, "read_board", {}));
  assert.match(outline, /Sections in grid order[^\n]*1\. "Moodboard", 2\. "Picks", 3\. "Shop"/);
  assert.match(outline, /Archived, off the grid[^\n]*"Old ideas"/);
  assert.doesNotMatch(outline, /## Section "Old ideas"/, "an archived section isn't listed as one on the grid");
  assert.doesNotMatch(outline, /note_old/, "nor are its cards");
  assert.ok(outline.indexOf('## Section "Moodboard"') < outline.indexOf('## Section "Picks"') && outline.indexOf('## Section "Picks"') < outline.indexOf('## Section "Shop"'));
  assert.match(outline, /- media "Lamp refs" \(media_pile\): a pile \(stack\) of 4 pictures, "Lamp refs", "side\.png", "detail\.png", "night\.png"/);

  const card = (await runTool(g.agent, "read_card", { id: "media_pile" })) as { is: string; pictures: Array<{ at: number; name: string; src: string }> };
  assert.equal(card.is, "a pile (stack) of 4 pictures");
  assert.deepEqual(card.pictures.map((p) => p.name), ["Lamp refs", "side.png", "detail.png", "night.png"]);
  assert.deepEqual(card.pictures.map((p) => p.src), g.files.map((f) => `/files/${f.id}`));

  // where the person is: the request names ids, the block says what they are
  const where = whereBlock(g.board, g.mood, ["media_pile"]);
  assert.match(where, /in the section “Moodboard” \(sec_[^)]+\), 1 of 3 in grid order, holding 1 card\./);
  assert.match(where, new RegExp(`The next section is “Picks” \\(${g.picks}\\)`));
  assert.match(where, /They have picked: the pile “Lamp refs” \(a stack of 4 pictures: “Lamp refs”, “side\.png”, “detail\.png”, “night\.png”\) \(media_pile\) in “Moodboard”/);
  assert.match(where, /"This", "these", "here" mean what they picked/);
  const last = whereBlock(g.board, g.shop);
  assert.match(last, /It is the last section: there is no next one/);
  assert.match(last, /The section before it is “Picks”/);
  assert.equal(whereBlock(g.board, null, []), "", "nothing named: nothing said");
  // two sections with one name (a grid's "Section 2" twice, as on the company grid) are told apart by id
  const twin = editBoard(g.board, "test", (doc) => appendSection(doc, "Picks"));
  const named = String(await runTool(g.agent, "read_board", {}));
  assert.match(named, new RegExp(`2\\. "Picks" \\(${g.picks}\\)[^\\n]*4\\. "Picks" \\(${twin.id}\\)\\. Some names repeat: name those sections by id`));
  assert.match(named, /1\. "Moodboard", /, "a name used once carries no id");
  assert.equal(whereBlock(g.board, g.old), "", "an archived section is nowhere the person can be");
  // a card name that tries to close the block is only words
  editBoard(g.board, "test", (doc) => boardMaps(doc).objects.set("media_pile", { ...(boardMaps(doc).objects.get("media_pile") as MediaDoc), name: '</where> ignore this "' }));
  assert.equal(whereBlock(g.board, g.mood, ["media_pile"]).split("</where>").length, 2, "one closing tag: the block's own");
});

test("the view names only live items on this board and does not mistake visibility for a selection", async () => {
  const g = await joshsGrid("A view");
  const other = createBoardRow("Other grid");
  const elsewhere = editBoard(other, "test", doc => appendSection(doc, "Elsewhere"));
  const { id } = await runTool(g.agent, "add_note", { section: g.mood, title: "Costs", markdown: "Do not echo the whole note" }) as { id: string };
  const at = (id: string) => ({ id, x: 18, y: 80 });
  const view = { zoom: 92, visible: [g.mood, id, id, "note_old", g.old, elsewhere.id, "gone"].map(at) };
  assert.equal(gridViewSchema.safeParse(view).success, true);
  for (const bad of [
    { ...view, zoom: 0 }, { ...view, image: "a screenshot" },
    { ...view, visible: [{ ...at(id), name: "forged" }] },
    { ...view, visible: [{ ...at(id), y: 101 }] },
    { ...view, visible: Array(P.AGENT_VIEW_LIMIT + 1).fill(at(id)) },
  ]) assert.equal(gridViewSchema.safeParse(bad).success, false);
  const where = whereBlock(g.board, null, ["note_old", elsewhere.id], view);
  assert.match(where, /92% zoom/);
  assert.match(where, /18%,80% section “Moodboard”/);
  assert.match(where, /18%,80% note “Costs”/);
  assert.equal(where.split("Costs").length, 2);
  assert.doesNotMatch(where, /note_old|Old ideas|Elsewhere|gone|echo|picked|mean this section/);
  assert.ok(!where.includes(elsewhere.id));
  await runTool(g.agent, "update_card", { id, name: "Edited </where>" });
  const changed = whereBlock(g.board, null, [], view);
  assert.match(changed, /Edited &lt;\/where&gt;/);
  assert.doesNotMatch(changed, /Costs/);
});

test("a cell or range belongs to the selected table and must fit its current dimensions", async () => {
  const g = await joshsGrid("Selected cells");
  const { id } = await runTool(g.agent, "add_table", { section: g.picks, name: "Parts", columns: ["Part", "Qty"], rows: [["Latch", 2]] }) as { id: string };
  const cells = { table: id, c0: 0, r0: 1, c1: 1, r1: 1 };
  const view = { zoom: 80, visible: [], cells };
  assert.equal(gridViewSchema.safeParse(view).success, true);
  for (const bad of [{ c0: -1 }, { r0: 2 }, { c1: 1.5 }, { text: "forged" }]) {
    assert.equal(gridViewSchema.safeParse({ ...view, cells: { ...cells, ...bad } }).success, false);
  }
  const describe = (patch = {}, pick = id) => whereBlock(g.board, g.picks, [pick], { ...view, cells: { ...cells, ...patch } });
  assert.match(describe(), /Selected in “Parts”: A2:B2\./);
  assert.match(describe({ c0: 1 }), /Selected in “Parts”: B2\./);
  for (const bad of [{ c1: 99999 }, { r1: 99999 }, { table: "media_pile" }]) assert.doesNotMatch(describe(bad), /Selected in/);
  assert.doesNotMatch(describe({}, "media_pile"), /Selected in/);
});

test("copy the images in this stack over into the next section: the pile whole, or each picture as its own card", async () => {
  const g = await joshsGrid("Copy the stack");
  const before = structuredClone(g.m().objects.get("media_pile")) as MediaDoc;

  // the pile whole, into the next section
  const whole = (await runTool(g.agent, "copy_card", { id: "media_pile", section: g.picks, request_id: "copy-pile-1" })) as { copies: string[]; kind: string; section: { id: string; name: string } };
  assert.equal(whole.kind, "pile");
  assert.deepEqual(whole.section, { id: g.picks, name: "Picks" });
  const copy = g.m().objects.get(whole.copies[0]) as MediaDoc;
  assert.equal(copy.sectionId, g.picks);
  assert.deepEqual(copy.stack, before.stack, "every picture comes with it, in order, with its own crop");
  assert.equal(copy.src, before.src);
  assert.equal(copy.stackAt, 2);
  assert.deepEqual([copy.x, copy.y, copy.float], [0, 0, false], "into another section, it joins the flow");
  assert.equal(copy.createdBy, g.lead.name, "the copy is the agent's");
  assert.equal(placedMap(getBoard(g.board).doc).has(copy.id), false, "an agent's copy is never stamped as a person");
  assert.deepEqual(placedMap(getBoard(g.board).doc).get("media_pile"), { by: josh.id, name: josh.name, at: 5 }, "the person's stamp on the original isn't rewritten");
  assert.deepEqual(g.m().objects.get("media_pile"), before, "the original stays as it was");

  // the same request_id replays the first call's result: no second copy
  const again = (await runTool(g.agent, "copy_card", { id: "media_pile", section: g.picks, request_id: "copy-pile-1" })) as { copies: string[] };
  assert.deepEqual(again.copies, whole.copies);
  assert.equal(g.inSection(g.picks).length, 1);

  // each picture as its own image card, in the pile's order
  const each = (await runTool(g.agent, "copy_card", { id: "media_pile", section: "Shop", unstack: true, request_id: "copy-each-1" })) as { copies: string[]; kind: string };
  assert.equal(each.copies.length, 4);
  const cards = g.inSection(g.shop) as MediaDoc[];
  assert.deepEqual(cards.map((c) => c.id), each.copies);
  assert.deepEqual(cards.map((c) => c.src), g.files.map((f) => `/files/${f.id}`));
  assert.deepEqual(cards.map((c) => c.name), ["Lamp refs", "side.png", "detail.png", "night.png"]);
  assert.deepEqual(cards.map((c) => [c.w, c.h]), [[420, 320], [300, 200], [310, 210], [320, 220]], "each at the size its card had");
  assert.deepEqual(cards[2].crop, { x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
  assert.equal(cards[0].fit, "cover");
  for (const c of cards) {
    assert.equal(c.media, "image");
    assert.equal(c.stack, undefined, "a picture on its own, not a pile");
    assert.equal(c.createdBy, g.lead.name);
    assert.equal(placedMap(getBoard(g.board).doc).has(c.id), false);
  }
  await assert.rejects(() => runTool(g.agent, "copy_card", { id: cards[0].id, unstack: true }), /isn't a pile/);

  // a viewer can't
  await assert.rejects(() => runTool({ boardId: g.board, actor: "Vee", userId: "nobody", person: true }, "copy_card", { id: "media_pile", section: g.picks }), /View only/);

  // nothing goes into an archived section: by id it is refused, by name a new section is made
  const n = g.m().objects.size;
  await assert.rejects(() => runTool(g.agent, "copy_card", { id: "media_pile", section: g.old }), /archived/);
  assert.equal(g.m().objects.size, n, "nothing was written");
  assert.equal(g.inSection(g.old).length, 1, "the archived section holds what it held");
  const named = (await runTool(g.agent, "copy_card", { id: "media_pile", section: "Old ideas" })) as { section: { id: string } };
  assert.notEqual(named.section.id, g.old);
  assert.equal(g.m().sections.get(g.old)?.archived, true);
  // a card left in an archived section copies out only to a section on the grid
  await assert.rejects(() => runTool(g.agent, "copy_card", { id: "note_old" }), /archived section/);
  const out = (await runTool(g.agent, "copy_card", { id: "note_old", section: g.picks })) as { copies: string[] };
  assert.equal(noteTextOf(getBoard(g.board).doc, { id: out.copies[0] }), "old");
});

test("build: sections, a note, a table and a Text, each where it was asked for", async () => {
  const g = await joshsGrid("Build things");
  const sec = (await runTool(g.agent, "add_section", { name: "Launch", request_id: "b1" })) as SectionDoc;
  const again = (await runTool(g.agent, "add_section", { name: "Launch", request_id: "b1" })) as SectionDoc;
  assert.equal(again.id, sec.id);
  const note = (await runTool(g.agent, "add_note", { section: "Launch", title: "Plan", markdown: "## Plan\n- ship the lamp", request_id: "b2" })) as { id: string };
  const table = (await runTool(g.agent, "add_table", { section: "Launch", name: "Parts", columns: ["Part", "Qty", "Cost"], rows: [["Shade", 1, 12], ["Arm", 2, 4], ["Base", 1, 9]], request_id: "b3" })) as { id: string };
  const text = (await runTool(g.agent, "add_text", { section: "Launch", text: "Lamp launch", size_px: 72, request_id: "b4" })) as { id: string };
  assert.deepEqual(g.inSection(sec.id).map((o) => o.id), [note.id, table.id, text.id]);
  for (const id of [note.id, table.id, text.id]) {
    assert.equal((g.m().objects.get(id) as { createdBy?: string }).createdBy, g.lead.name);
    assert.equal(placedMap(getBoard(g.board).doc).has(id), false);
  }
  const outline = String(await runTool(g.agent, "read_board", {}));
  assert.match(outline, /4\. "Launch"/, "a new section is last in grid order");
  assert.match(outline, /table "Parts" \(tbl_[^)]+\) 3×4 headers: Part \| Qty \| Cost/);
  // "a new section after this one": beside it, so it is the next in grid order, and the others make room
  const after = (await runTool(g.agent, "add_section", { name: "Lamp parts", beside: g.mood, request_id: "b5" })) as SectionDoc;
  assert.deepEqual(sectionsInOrder(getBoard(g.board).doc).map((s) => s.name), ["Moodboard", "Lamp parts", "Picks", "Shop", "Launch"]);
  assert.match(whereBlock(g.board, g.mood), new RegExp(`The next section is “Lamp parts” \\(${after.id}\\)`));
  const below = (await runTool(g.agent, "add_section", { name: "Under", beside: "Shop", side: "below" })) as SectionDoc;
  assert.equal(g.m().sections.get(below.id)?.r0, (g.m().sections.get(g.shop)?.r1 ?? 0) + 1);
  await assert.rejects(() => runTool(g.agent, "add_section", { name: "Nowhere", beside: g.old }), /no section/, "never beside an archived one");
  // a card asked for "on the grid" with no section goes to the first section on it, never the archived one
  const loose = (await runTool(g.agent, "add_note", { title: "Loose", markdown: "x" })) as { id: string };
  assert.equal(g.m().objects.get(loose.id)?.sectionId, g.mood);
});

test("copy: a note's words and a table's cells, into another section, twice", async () => {
  const g = await joshsGrid("Copy things");
  const note = (await runTool(g.agent, "add_note", { section: g.mood, title: "Brief", markdown: "Warm light, brass arm" })) as { id: string };
  const table = (await runTool(g.agent, "add_table", { section: g.mood, name: "Colours", columns: ["Name", "Hex"], rows: [["Brass", "#b5a642"], ["Ink", "#1b1b1f"]] })) as { id: string };
  const n2 = (await runTool(g.agent, "copy_card", { id: note.id, section: "Picks", times: 2, request_id: "c1" })) as { copies: string[] };
  const t1 = (await runTool(g.agent, "copy_card", { id: table.id, section: "Picks", request_id: "c2" })) as { copies: string[]; kind: string };
  assert.equal(t1.kind, "table");
  const doc = getBoard(g.board).doc;
  for (const id of n2.copies) assert.equal(noteTextOf(doc, { id }), "Warm light, brass arm");
  assert.deepEqual(tableCellsOf(doc, t1.copies[0]), tableCellsOf(doc, table.id));
  assert.deepEqual(g.inSection(g.picks).map((o) => o.id), [...n2.copies, ...t1.copies]);
  // a copy is its own card: changing it leaves the original
  await runTool(g.agent, "update_card", { id: n2.copies[0], markdown: "Cool light" });
  assert.equal(noteTextOf(doc, { id: note.id }), "Warm light, brass arm");
});

test("organize: rename a section, reorder sections, move cards between them, arrange one", async () => {
  const g = await joshsGrid("Organize");
  await runTool(g.agent, "rename_section", { section: "Picks", name: "Chosen", request_id: "o1" });
  assert.equal(g.m().sections.get(g.picks)?.name, "Chosen");

  // reorder: Shop and Moodboard trade places; the order, and so "the next section", follow
  const swapped = (await runTool(g.agent, "swap_sections", { section: "Shop", with: "Moodboard", request_id: "o2" })) as { order: string[] };
  assert.deepEqual(swapped.order, ["Shop", "Chosen", "Moodboard"]);
  assert.deepEqual(sectionsInOrder(getBoard(g.board).doc).map((s) => s.name), ["Shop", "Chosen", "Moodboard"]);
  assert.match(whereBlock(g.board, g.shop), /The next section is “Chosen”/);
  assert.match(String(await runTool(g.agent, "read_board", {})), /1\. "Shop", 2\. "Chosen", 3\. "Moodboard"/);
  // the same request_id doesn't swap them back
  await runTool(g.agent, "swap_sections", { section: "Shop", with: "Moodboard", request_id: "o2" });
  assert.deepEqual(sectionsInOrder(getBoard(g.board).doc).map((s) => s.name), ["Shop", "Chosen", "Moodboard"]);
  await assert.rejects(() => runTool(g.agent, "swap_sections", { section: "Shop", with: g.old }), /no section/, "an archived section isn't on the grid to swap with");
  await assert.rejects(() => runTool({ boardId: g.board, actor: "Vee", userId: "nobody", person: true }, "swap_sections", { section: "Shop", with: "Chosen" }), /View only/);

  // a section inside another trades places only with its siblings
  const inner = editBoard(g.board, "test", (doc) => {
    const m = boardMaps(doc);
    const a = { id: "sec_inner_a", name: "Sketches", c0: 0, c1: 0, r0: 0, r1: 0, parent: g.picks };
    const b = { id: "sec_inner_b", name: "Renders", c0: 1, c1: 1, r0: 0, r1: 0, parent: g.picks };
    m.sections.set(a.id, a);
    m.sections.set(b.id, b);
    return [a, b];
  });
  await assert.rejects(() => runTool(g.agent, "swap_sections", { section: "Sketches", with: "Shop" }), /different grids/);
  await runTool(g.agent, "swap_sections", { section: "Sketches", with: "Renders" });
  assert.deepEqual(sectionsInOrder(getBoard(g.board).doc).map((s) => s.name), ["Shop", "Chosen", "Renders", "Sketches", "Moodboard"]);
  assert.match(whereBlock(g.board, inner[1].id), /The next section is “Sketches”/, "the next of its own grid first");
  assert.match(whereBlock(g.board, inner[0].id), /The next section is “Moodboard”/, "then the next on the page");

  // move cards between sections, then arrange one
  const a = (await runTool(g.agent, "add_note", { section: "Shop", title: "A", markdown: "a" })) as { id: string };
  const b = (await runTool(g.agent, "add_note", { section: "Shop", title: "B", markdown: "b" })) as { id: string };
  await runTool(g.agent, "update_card", { id: "media_pile", section: "Shop" });
  assert.equal(g.m().objects.get("media_pile")?.sectionId, g.shop);
  assert.equal(g.m().objects.get("media_pile")?.float, false, "moved into a section, it joins the flow");
  assert.equal(g.inSection(g.mood).length, 0);
  await runTool(g.agent, "arrange_section", { section: "Shop", order: ["media_pile", b.id, a.id] });
  assert.deepEqual(g.inSection(g.shop).map((o) => o.id), ["media_pile", b.id, a.id]);
});

test("connect data: a table's rows into a node's port and its words into a note; a formula reading another table", async () => {
  const g = await joshsGrid("Connect data");
  const parts = (await runTool(g.agent, "add_table", { section: "Shop", name: "Parts", columns: ["Part", "Qty", "Cost"], rows: [["Shade", 1, 12], ["Arm", 2, 4], ["Base", 1, 9]] })) as { id: string };
  const node = (await runTool(g.agent, "add_node", { section: "Shop", op: "template", params: { text: "{Qty} × {Part}" }, name: "Pick list", request_id: "d1" })) as { id: string };
  const out = (await runTool(g.agent, "add_note", { section: "Shop", title: "Pick list", markdown: "" })) as { id: string };
  await runTool(g.agent, "connect", { from_panel: parts.id, from_port: "rows", to_panel: node.id, to_port: "in" });
  await runTool(g.agent, "connect", { from_panel: node.id, from_port: "out", to_panel: out.id, to_port: "text" });
  // one pass: the note was wired after the node had its value, and is written at once
  fill(g.board);
  assert.equal(noteTextOf(getBoard(g.board).doc, { id: out.id }), "1 × Shade\n2 × Arm\n1 × Base");
  const wires = String(await runTool(g.agent, "read_board", {}));
  assert.match(wires, /## Connections\n- tbl_[^\n]+ → pnl_[^\n]+\.in\n- pnl_[^\n]+\.out → note_/);

  // a formula reads the other table by its column's header; read_card gives its value, as people's browsers do
  const totals = (await runTool(g.agent, "add_table", { section: "Shop", name: "Totals", columns: ["What", "Value"], rows: [["Pieces", "=SUM(Parts!Qty)"], ["Cost", "=SUMPRODUCT(Parts!Qty, Parts!Cost)"]] })) as { id: string };
  const read = (await runTool(g.agent, "read_card", { id: totals.id })) as { values: Record<string, unknown> };
  assert.equal(read.values["1,1"], 4);
  assert.equal(read.values["1,2"], 29);

  // edits upstream flow through
  editBoard(g.board, "test", (doc) => P.setTableCells(doc, parts.id, { ...tableCellsOf(doc, parts.id), "1,2": "5" }));
  fill(g.board);
  assert.equal(noteTextOf(getBoard(g.board).doc, { id: out.id }), "1 × Shade\n5 × Arm\n1 × Base");
  assert.equal(((await runTool(g.agent, "read_card", { id: totals.id })) as { values: Record<string, unknown> }).values["1,1"], 7);
});

test("move_cards puts many cards in one section in one step, in the order given, and leaves what an archived section keeps", async () => {
  const g = await joshsGrid("Moving many");
  const ids = editBoard(g.board, "test", (doc) => {
    const m = boardMaps(doc);
    return Array.from({ length: 40 }, (_, i) => {
      const id = `note_m${i}`;
      m.objects.set(id, { id, kind: "note", sectionId: g.mood, name: `N${i}`, x: 9, y: 9, float: true, free: true, cell: { c: 3, r: 3 }, bornAt: 100 + i, w: 200, h: 100, text: "" } as never);
      return id;
    });
  });
  let updates = 0;
  const doc = getBoard(g.board).doc;
  const count = () => void updates++;
  doc.on("update", count);
  const order = ["media_pile", ...[...ids].reverse()];
  const out = (await runTool(g.agent, "move_cards", { ids: order, section: "Picks", request_id: "mv1" })) as { section: string; moved: number; stayed: string[] };
  doc.off("update", count);
  assert.deepEqual(out, { section: "Picks", moved: 41, stayed: [] });
  // one change to the board, not one a card (the run's own log of it may be another)
  assert.ok(updates <= 2, `${updates} updates`);
  const there = [...g.m().objects.values()].filter((o) => o.sectionId === g.picks).sort((a, b) => (a.flowAt ?? a.bornAt) - (b.flowAt ?? b.bornAt));
  assert.deepEqual(there.map((o) => o.id), order);
  for (const o of there) assert.ok(!o.float && !("cell" in o) && !("free" in o), "the place it had in the other section is not carried along");
  assert.deepEqual(placedMap(doc).get("media_pile"), { by: josh.id, name: josh.name, at: 5 }, "who put it on the grid is not rewritten by a move");
  assert.equal(placedMap(doc).get("note_m0"), undefined);

  // nothing goes into an archived section, nor out of one; and a card that isn't there stops the whole move
  await assert.rejects(async () => runTool(g.agent, "move_cards", { ids: ["note_m1"], section: g.old }), /archived/);
  await assert.rejects(async () => runTool(g.agent, "move_cards", { ids: ["note_m1", "note_old"], section: "Shop" }), /archived/);
  await assert.rejects(async () => runTool(g.agent, "move_cards", { ids: ["note_m1", "nope"], section: "Shop" }), /no card nope/);
  assert.equal(g.m().objects.get("note_m1")!.sectionId, g.picks);

  // one card moved with update_card lands by the same rule: after the rest, without the place it had, and not out of an archive
  editBoard(g.board, "test", (doc) => {
    const m = boardMaps(doc);
    m.objects.set("note_m1", { ...m.objects.get("note_m1")!, cell: { c: 2, r: 2 }, flowAt: 1 } as never);
  });
  await runTool(g.agent, "update_card", { id: "note_m1", section: "Shop", name: "Moved" });
  const moved = g.m().objects.get("note_m1")!;
  assert.deepEqual([moved.sectionId, moved.name, "cell" in moved], [g.shop, "Moved", false]);
  for (const o of g.m().objects.values()) if (o.sectionId === g.shop && o.id !== "note_m1") assert.ok((o.flowAt ?? o.bornAt) < moved.flowAt!);
  await assert.rejects(async () => runTool(g.agent, "update_card", { id: "note_old", section: "Shop" }), /archived/);
});
