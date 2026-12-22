/**
 * Note pages (docs/notes.md): a note of its own in the side pane, the same note on any grid.
 *
 * Invariants: writes name their board (a card's words are written on the page's board, never through the
 * grid that shows it); request_id answers a second call with the first one's result; archiving a page needs
 * confirm and deletes nothing; a viewer of a page can't write it by its socket or a tool, even from a grid
 * they can edit; a members-only page answers only to its members, as a page and on a grid; a page's board
 * holds its one note, and nothing of a grid that any app or tool writes to it.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";

const { all, run } = await import("../src/db.ts");
const { upsertUser } = await import("../src/auth.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { runTool } = await import("../src/tools.ts");
const { attachConnection, getBoard, closeBoards, listBoards, setBoardParent, createBoardRow } = await import("../src/boards.ts");
const { makeNotePage, notePageText, isArchivedNote } = await import("../src/notes.ts");
const { boardMaps, appendSection, noteTextOf, setNoteText, setTableCells, tableCellMap, describeBoard, NOTE_BODY } = await import("@foundation/protocol");

after(() => closeBoards());

const boss = upsertUser("boss@formindustries.com", "Boss");
const ada = upsertUser("ada@formindustries.com", "Ada");
const kai = upsertUser("kai@formindustries.com", "Kai");

function grid(id: string) {
  const doc = getBoard(id).doc;
  if (boardMaps(doc).sections.size === 0) doc.transact(() => appendSection(doc, "Main"));
  return doc;
}
const as = (who: { id: string; name: string }, boardId: string) => ({ boardId, actor: who.name, userId: who.id, person: true });

test("a note page is a space of kind note whose board holds one note: its words, as markdown", () => {
  const page = makeNotePage({ title: "  Rotor   plan ", markdown: "# Rotor\n\n- [ ] balance it" });
  assert.equal(page.name, "Rotor plan");
  const row = listBoards().find((b) => b.id === page.id)!;
  assert.equal(row.kind, "note");
  const doc = getBoard(page.id).doc;
  const body = boardMaps(doc).objects.get(NOTE_BODY)!;
  assert.equal(body.kind, "note");
  assert.equal(noteTextOf(doc, body), "# Rotor\n\n- [ ] balance it");
  assert.equal(boardMaps(doc).sections.size, 0, "a page has no sections");
  assert.match(describeBoard(doc), /Note page "Rotor plan"[\s\S]*balance it/);
  // unnamed pages take a name nothing else has
  assert.equal(makeNotePage({}).name, "Untitled note");
  assert.equal(makeNotePage({}).name, "Untitled note 2");
});

test("pages nest in pages only, a loop is refused, and a child gets a page line in its parent's words", () => {
  const parent = makeNotePage({ title: "Parent", markdown: "Intro" });
  const child = makeNotePage({ title: "Child", parent: parent.id });
  assert.equal(listBoards().find((b) => b.id === child.id)!.parent, parent.id);
  assert.equal(notePageText(parent.id), `Intro\n\n[Child](note:${child.id})`);
  // the editor puts the line itself: link false leaves the parent's words alone
  const quiet = makeNotePage({ title: "Quiet", parent: parent.id, link: false });
  assert.ok(!notePageText(parent.id).includes(quiet.id));
  const g = createBoardRow("A grid");
  assert.deepEqual(setBoardParent(child.id, g), { error: "A note goes inside another note" });
  assert.deepEqual(setBoardParent(g, parent.id), { error: "A note holds only notes" });
  assert.deepEqual(setBoardParent(parent.id, child.id), { error: "Child is inside Parent already" });
});

test("place_note: the card on the grid is the page's note, not a copy; its words are written on the page's board", async () => {
  const doc = grid("g-place");
  const page = makeNotePage({ title: "Shared", markdown: "first words" });
  const out = (await runTool(as(ada, "g-place"), "place_note", { note: page.id, request_id: "p1" })) as { id: string; note: string };
  const card = boardMaps(doc).objects.get(out.id)!;
  assert.equal(card.kind, "note");
  assert.equal((card as { ref?: string }).ref, page.id);
  assert.equal(boardMaps(doc).noteText.get(out.id), undefined, "the grid keeps no words for it");
  // the same request_id answers again with the first result, and adds nothing
  const again = (await runTool(as(ada, "g-place"), "place_note", { note: page.id, request_id: "p1" })) as { id: string };
  assert.equal(again.id, out.id);
  const cards = [...boardMaps(doc).objects.values()].filter((o) => o.kind === "note");
  assert.equal(cards.length, 1);
  // read through the grid: the page's words
  assert.equal(((await runTool(as(ada, "g-place"), "read_card", { id: out.id })) as { markdown: string }).markdown, "first words");
  // an edit on the page is the card's words at once (one text)
  await runTool(as(ada, page.id), "update_card", { id: NOTE_BODY, markdown: "first words, then more" });
  assert.equal(((await runTool(as(ada, "g-place"), "read_card", { id: out.id })) as { markdown: string }).markdown, "first words, then more");
  // writing the words through the grid is refused: writes name their board
  await assert.rejects(() => runTool(as(ada, "g-place"), "update_card", { id: out.id, markdown: "smuggled" }), /write its words with update_card on that board/);
  assert.equal(notePageText(page.id), "first words, then more");
  // read_board on the grid says what the card shows
  assert.match(String(await runTool(as(ada, "g-place"), "read_board", {})), new RegExp(`shows the note page "${page.id}"`));
});

test("make_note_page: a grid's own note becomes a page, the card stays where it was and shows it", async () => {
  const doc = grid("g-make");
  const made = (await runTool(as(ada, "g-make"), "add_note", { title: "Old markdown note", markdown: "**kept** as written\n\n- a\n- b" })) as { id: string };
  const out = (await runTool(as(ada, "g-make"), "make_note_page", { id: made.id, request_id: "m1" })) as { id: string; card: string };
  assert.equal(out.card, made.id);
  const card = boardMaps(doc).objects.get(made.id) as { ref?: string; name: string };
  assert.equal(card.ref, out.id);
  assert.equal(boardMaps(doc).noteText.get(made.id), undefined, "one copy of the words");
  assert.equal(notePageText(out.id), "**kept** as written\n\n- a\n- b", "nothing rewritten");
  assert.equal(listBoards().find((b) => b.id === out.id)!.name, "Old markdown note");
  // asked again (another request): it is a page already
  const again = (await runTool(as(ada, "g-make"), "make_note_page", { id: made.id })) as { id: string; already?: boolean };
  assert.equal(again.id, out.id);
  assert.equal(again.already, true);
});

test("add_note_page: a page made by a tool, inside a page, placed on the grid named", async () => {
  const doc = grid("g-add");
  const parent = makeNotePage({ title: "Handbook" });
  const out = (await runTool(as(ada, "g-add"), "add_note_page", { title: "Onboarding", markdown: "> [!TIP] start here", parent: parent.id, place: true, request_id: "a1" })) as { id: string; card: string };
  assert.equal(listBoards().find((b) => b.id === out.id)!.parent, parent.id);
  assert.equal((boardMaps(doc).objects.get(out.card) as { ref?: string }).ref, out.id);
  assert.match(notePageText(parent.id), new RegExp(`\\[Onboarding\\]\\(note:${out.id}\\)`));
  const again = (await runTool(as(ada, "g-add"), "add_note_page", { title: "Onboarding", parent: parent.id, place: true, request_id: "a1" })) as { id: string };
  assert.equal(again.id, out.id, "the same request makes one page");
  assert.equal(listBoards().filter((b) => b.name === "Onboarding").length, 1);
});

test("archiving a page needs confirm, deletes nothing, and moves its children up", async () => {
  const doc = grid("g-arch");
  const page = makeNotePage({ title: "Old plan", markdown: "keep me" });
  const kid = makeNotePage({ title: "Old plan detail", parent: page.id });
  const placed = (await runTool(as(ada, "g-arch"), "place_note", { note: page.id })) as { id: string };
  assert.match(String(await runTool(as(ada, page.id), "archive_note_page", { confirm: false })), /not archived/);
  assert.ok(listBoards().some((b) => b.id === page.id));
  await runTool(as(ada, page.id), "archive_note_page", { confirm: true });
  assert.ok(!listBoards().some((b) => b.id === page.id), "it leaves the lists");
  assert.ok(isArchivedNote(page.id));
  assert.equal(listBoards().find((b) => b.id === kid.id)!.parent ?? null, null, "its child moved up to the top");
  assert.equal(noteTextOf(getBoard(page.id).doc, boardMaps(getBoard(page.id).doc).objects.get(NOTE_BODY)!), `keep me

[Old plan detail](note:${kid.id})`, "its words stay");
  assert.ok(boardMaps(doc).objects.get(placed.id), "the card on the grid stays");
  assert.equal(((await runTool(as(ada, "g-arch"), "read_card", { id: placed.id })) as { archived?: boolean }).archived, true);
  // a grid card can't be placed for an archived page
  await assert.rejects(() => runTool(as(ada, "g-arch"), "place_note", { note: page.id }), /No note page/);
  // archive_note_page runs only on a note page's own board
  await assert.rejects(() => runTool(as(ada, "g-arch"), "archive_note_page", { confirm: true }), /No note page/);
});

test("a viewer of a page can't write it: not by a tool, not by its socket, not from a grid they edit", async () => {
  grid("g-view");
  const page = makeNotePage({ title: "Read only for Kai", markdown: "as written" });
  setBoardRole(boss, page.id, kai.id, "viewer");
  // Kai can put it on a grid he edits (that writes the grid), and read it there
  const placed = (await runTool(as(kai, "g-view"), "place_note", { note: page.id })) as { id: string };
  assert.equal(((await runTool(as(kai, "g-view"), "read_card", { id: placed.id })) as { markdown: string }).markdown, "as written");
  // but the words are the page's, and the page says view only
  await assert.rejects(() => runTool(as(kai, page.id), "update_card", { id: NOTE_BODY, markdown: "mine" }), /View only/);
  await assert.rejects(() => runTool(as(kai, page.id), "archive_note_page", { confirm: true }), /View only/);
  await assert.rejects(() => runTool(as(kai, "g-view"), "update_card", { id: placed.id, markdown: "mine" }), /that board/);
  await assert.rejects(() => runTool(as(kai, "g-view"), "add_note_page", { title: "Inside", parent: page.id }), /View only/);
  // the page's socket, as a viewer's (attachConnection's readOnly is the page's role): the update is dropped
  const doc = getBoard(page.id).doc;
  const local = new Y.Doc();
  Y.applyUpdate(local, Y.encodeStateAsUpdate(doc));
  local.transact(() => setNoteText(local, NOTE_BODY, "smuggled in"));
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, 0);
  syncProtocol.writeUpdate(enc, Y.encodeStateAsUpdate(local, Y.encodeStateVector(doc)));
  const ws = Object.assign(new EventEmitter(), { readyState: 1, binaryType: "", sent: [] as Uint8Array[], send(d: Uint8Array) { this.sent.push(d); }, close() {} });
  attachConnection(page.id, ws as never, true, kai.id);
  ws.emit("message", Buffer.from(encoding.toUint8Array(enc)));
  assert.equal(notePageText(page.id), "as written");
});

test("a members-only page answers only to its members: not placed, not read through a grid", async () => {
  grid("g-secret");
  const page = makeNotePage({ title: "Board minutes", markdown: "secret words" });
  run("insert into board_members (board_id, user_id, role, source, added_at) values (?, ?, 'editor', 'test', ?)", page.id, ada.id, Date.now());
  await assert.rejects(() => runTool(as(kai, "g-secret"), "place_note", { note: page.id }), /No note page/);
  const placed = (await runTool(as(ada, "g-secret"), "place_note", { note: page.id })) as { id: string };
  const kaiReads = (await runTool(as(kai, "g-secret"), "read_card", { id: placed.id })) as { markdown: string | null; locked?: string };
  assert.equal(kaiReads.markdown, null);
  assert.ok(kaiReads.locked);
  assert.ok(!JSON.stringify(kaiReads).includes("secret words"));
  assert.equal(((await runTool(as(ada, "g-secret"), "read_card", { id: placed.id })) as { markdown: string }).markdown, "secret words");
  // a page Kai can't see isn't one he can nest into either
  await assert.rejects(() => runTool(as(kai, "g-secret"), "add_note_page", { title: "x", parent: page.id }), /No note page/);
});

// ---------- a page's board holds its note and nothing of a grid (pageguard.ts) ----------

/** a window on a board: its own copy of the document, and what the server sent it */
function windowOn(boardId: string, who: { id: string }) {
  const doc = new Y.Doc();
  const sent: Uint8Array[] = [];
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1,
    binaryType: "",
    send(d: Uint8Array) {
      sent.push(d);
      const dec = decoding.createDecoder(d);
      if (decoding.readVarUint(dec) === 0) syncProtocol.readSyncMessage(dec, encoding.createEncoder(), doc, "server");
    },
    close() {},
  });
  attachConnection(boardId, ws as never, false, who.id);
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(getBoard(boardId).doc), "server");
  // after the first sync, what this window writes goes out as it is written
  doc.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin === "server") return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, 0);
    syncProtocol.writeUpdate(enc, update);
    ws.emit("message", Buffer.from(encoding.toUint8Array(enc)));
  });
  return { doc, sent, close: () => ws.emit("close") };
}
/** what the app did until 2026-12-21 when it opened a page from a grid: that grid, written into the page */
function writeGridInto(doc: Y.Doc) {
  doc.transact(() => {
    const m = boardMaps(doc);
    const sec = appendSection(doc, "Hidden section");
    const card = { x: 0, y: 0, float: false, bornAt: 1, sectionId: sec.id };
    m.objects.set("note_x", { ...card, id: "note_x", kind: "note", name: "Hidden note", w: 200, h: 200 } as never);
    setNoteText(doc, "note_x", "hidden words");
    m.objects.set("table_x", { ...card, id: "table_x", kind: "table", name: "Hidden table", cols: 3, rows: 3 } as never);
    tableCellMap(doc, "table_x");
    m.links.set("l1", { id: "l1", from: { panel: "note_x", port: "out" }, to: { panel: "table_x", port: "in" } } as never);
    const body = m.objects.get(NOTE_BODY)!;
    m.objects.set(NOTE_BODY, { ...body });
  });
  setTableCells(doc, "table_x", { "0,0": "hidden cell" });
}
const HIDDEN = /[Hh]idden/;
const onlyItsNote = (doc: Y.Doc) => {
  const m = boardMaps(doc);
  return [[...m.objects.keys()], [...m.noteText.keys()], m.sections.size, m.cells.size, m.links.size];
};
const JUST_THE_NOTE = [[NOTE_BODY], [NOTE_BODY], 0, 0, 0];

test("a grid an earlier app writes into a page is not kept, stored or passed on, and what is typed in the page is", () => {
  const page = makeNotePage({ title: "Open to Kai", markdown: "first" });
  const kais = windowOn(page.id, kai);
  for (const round of [1, 2]) {
    const adas = windowOn(page.id, ada);
    writeGridInto(adas.doc);
    assert.deepEqual(onlyItsNote(getBoard(page.id).doc), JUST_THE_NOTE, "the server's copy");
    assert.deepEqual(onlyItsNote(kais.doc), JUST_THE_NOTE, "another window's");
    assert.deepEqual(onlyItsNote(adas.doc), JUST_THE_NOTE, "and the window that wrote it lets go of it");
    // the same window goes on writing in the page: nothing waits on what was taken out
    setNoteText(adas.doc, NOTE_BODY, `first, and round ${round}`);
    assert.equal(notePageText(page.id), `first, and round ${round}`);
    assert.equal(noteTextOf(kais.doc, boardMaps(kais.doc).objects.get(NOTE_BODY)!), `first, and round ${round}`);
    const answers = adas.sent.length;
    adas.close();
    assert.ok(answers <= 4, `told what was taken out, not answered round and round: ${answers}`);
  }
  assert.ok(!kais.sent.some((d) => HIDDEN.test(Buffer.from(d).toString("latin1"))), "none of it was sent to anyone else");
  const kept = all<{ update_blob: Uint8Array }>("select update_blob from board_updates where board_id = ?", page.id);
  assert.ok(kept.length && !kept.some((r) => HIDDEN.test(Buffer.from(r.update_blob).toString("latin1"))), "nor written to disk");
  kais.close();
});

test("a tool puts no section or card on a page, and a card sent to one stays where it was", async () => {
  const doc = grid("g-send");
  const page = makeNotePage({ title: "Only words", markdown: "as written" });
  const note = (await runTool(as(ada, "g-send"), "add_note", { title: "Hidden note", markdown: "hidden words" })) as { id: string };
  await assert.rejects(() => runTool(as(ada, "g-send"), "send_to_board", { id: note.id, to_board: page.id }), /isn't a grid/);
  await assert.rejects(() => runTool(as(ada, page.id), "add_section", { name: "Hidden" }), /note page: it holds one note/);
  await assert.rejects(() => runTool(as(ada, page.id), "add_note", { title: "Hidden", markdown: "x" }), /note page: it holds one note/);
  assert.ok(boardMaps(doc).objects.has(note.id));
  const there = getBoard(page.id).doc;
  assert.deepEqual(onlyItsNote(there), JUST_THE_NOTE);
  assert.ok(!HIDDEN.test(JSON.stringify(boardMaps(there).activity.toArray())));
  await runTool(as(ada, page.id), "update_card", { id: NOTE_BODY, markdown: "as written, and more" });
  assert.equal(notePageText(page.id), "as written, and more");
});

test("what a page's board held already is left as it is", () => {
  const page = makeNotePage({ title: "From before", markdown: "words" });
  const doc = getBoard(page.id).doc;
  doc.transact(() => appendSection(doc, "There already"));
  const w = windowOn(page.id, ada);
  setNoteText(w.doc, NOTE_BODY, "words, and more");
  assert.deepEqual([...boardMaps(doc).sections.values()].map((x) => x.name), ["There already"]);
  assert.equal(notePageText(page.id), "words, and more");
  w.close();
});

// ---------- every grid's notes, for the side menu's Notes (noteindex.ts) ----------

test("every grid's notes are listed by grid and section path, kept as the board changes; a page's card is listed too", async (t) => {
  const { notesByGrid } = await import("../src/noteindex.ts");
  const { gridNotesFor } = await import("../src/notes.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const doc = grid("g-list");
  const top = [...boardMaps(doc).sections.values()][0];
  // a section inside the section: its path names both
  doc.transact(() => boardMaps(doc).sections.set("sec-inner", { id: "sec-inner", name: "Rim drive", c0: 0, r0: 0, c1: 0, r1: 0, parent: top.id }));
  const a = (await runTool(as(ada, "g-list"), "add_note", { title: "Torque", markdown: "## Torque\n\n**12 Nm** at the hub", section: "Rim drive" })) as { id: string };
  const page = makeNotePage({ title: "Supplier calls" });
  const placed = (await runTool(as(ada, "g-list"), "place_note", { note: page.id, section: "Assembly" })) as { id: string };
  const fresh = gridNotesFor(ada)["g-list"];
  assert.deepEqual(fresh?.map((n) => n.id), [placed.id, a.id], "immediate reads sort by section path");
  assert.deepEqual(notesByGrid(["g-list"]), {}, "reading leaves the delayed index alone");
  // kept by the board's own index a beat after the edit
  t.mock.timers.tick(1100);
  const mine = gridNotesFor(ada)["g-list"];
  assert.deepEqual(mine, fresh);
  assert.deepEqual(notesByGrid(["g-list"])["g-list"], fresh);
  assert.ok(mine, "the grid is listed");
  const torque = mine.find((n) => n.id === a.id)!;
  assert.equal(torque.name, "Torque");
  assert.equal(torque.sectionPath, `${top.name} › Rim drive`);
  assert.equal(torque.preview, "Torque");
  const card = mine.find((n) => n.id === placed.id)!;
  assert.equal(card.ref, page.id);
  // a removed note leaves the list
  await runTool(as(ada, "g-list"), "delete_card", { id: a.id, confirm: true });
  assert.deepEqual(gridNotesFor(ada)["g-list"], [card]);
  await runTool(as(ada, "g-list"), "delete_card", { id: placed.id, confirm: true });
  assert.equal(gridNotesFor(ada)["g-list"], undefined, "empty grids disappear immediately");
  assert.deepEqual(notesByGrid(["g-list"])["g-list"], fresh, "both deletes are still pending");
  t.mock.timers.tick(1100);
  assert.deepEqual(notesByGrid(["g-list"]), {});
});

test("Notes lists only grids a person can see; a card of a page they can't see is left out; nothing is written", async (t) => {
  const { gridNotesFor } = await import("../src/notes.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  grid("g-members");
  await runTool(as(ada, "g-members"), "add_note", { title: "Board minutes", markdown: "secret" });
  run("insert into board_members (board_id, user_id, role, source, added_at) values (?, ?, 'editor', 'test', ?)", "g-members", ada.id, Date.now());
  // a page only Ada can see, on an open grid: Kai sees the grid's other notes, not that card
  const open = grid("g-open");
  const secret = makeNotePage({ title: "Ada's page" });
  run("insert into board_members (board_id, user_id, role, source, added_at) values (?, ?, 'editor', 'test', ?)", secret.id, ada.id, Date.now());
  await runTool(as(ada, "g-open"), "place_note", { note: secret.id });
  await runTool(as(ada, "g-open"), "add_note", { title: "Open note", markdown: "hello" });
  const before = Y.encodeStateVector(open);
  function checkVisibility() {
    const mine = gridNotesFor(ada);
    const theirs = gridNotesFor(kai);
    assert.ok(mine["g-members"]?.length);
    assert.equal(theirs["g-members"], undefined, "a members-only grid Kai isn't on isn't there");
    assert.deepEqual(theirs["g-open"].map((n) => n.name), ["Open note"]);
    assert.equal(mine["g-open"].length, 2);
    assert.deepEqual(Y.encodeStateVector(open), before, "listing writes nothing to the grid");
    assert.equal(mine[secret.id], undefined, "a note page is not a grid");
  }
  checkVisibility();
  t.mock.timers.tick(1100);
  checkVisibility();
});

test("a Text (one line, NoteDoc.line) isn't a note: Notes leaves it out, and read_card says it's text", async () => {
  const { indexNotes } = await import("../src/noteindex.ts");
  const { gridNotesFor } = await import("../src/notes.ts");
  const doc = grid("g-text");
  const sec = [...boardMaps(doc).sections.values()][0];
  await runTool(as(ada, "g-text"), "add_note", { title: "A real note", markdown: "words" });
  doc.transact(() => {
    boardMaps(doc).objects.set("text-1", { id: "text-1", kind: "note", sectionId: sec.id, name: "Title", x: 0, y: 0, w: 300, h: 60, float: false, bornAt: 1, line: true, px: 96, fx: "sparkle" });
    setNoteText(doc, "text-1", "Launch day 🚀");
  });
  indexNotes("g-text", doc);
  assert.deepEqual(gridNotesFor(ada)["g-text"].map((n) => n.name), ["A real note"]);
  const read = (await runTool(as(ada, "g-text"), "read_card", { id: "text-1" })) as { kind: string; markdown: string };
  assert.equal(read.kind, "text");
  assert.equal(read.markdown, "Launch day 🚀");
});

test("add_text and update_card keep line breaks, size and animate a Text within bounds, and refuse a viewer", async () => {
  const { indexNotes } = await import("../src/noteindex.ts");
  const { gridNotesFor } = await import("../src/notes.ts");
  const doc = grid("g-add-text");
  const out = (await runTool(as(ada, "g-add-text"), "add_text", { section: "Slides", text: "Launch\nday 🚀", size_px: 9000, effect: "confetti", background: true, request_id: "t1" })) as { id: string };
  const again = (await runTool(as(ada, "g-add-text"), "add_text", { section: "Slides", text: "Launch day 🚀", request_id: "t1" })) as { id: string };
  assert.equal(again.id, out.id, "the same request_id answers with the first Text");
  const o = boardMaps(doc).objects.get(out.id) as { kind: string; line?: boolean; px?: number; fx?: string; paper?: boolean; w: number; h: number; sectionId: string };
  assert.equal(o.kind, "note");
  assert.equal(o.line, true);
  assert.equal(o.px, 480, "held to the largest size");
  assert.equal(o.fx, "confetti");
  assert.equal(o.paper, true);
  assert.equal(noteTextOf(doc, { id: out.id }), "Launch\nday 🚀");
  assert.equal(boardMaps(doc).objects.get(out.id)?.name, "Launch day 🚀", "the name stays on one line");
  assert.equal(boardMaps(doc).sections.get(o.sectionId)?.name, "Slides");
  assert.ok(o.w > o.h && o.h >= 480, "its box is about its words'");
  await runTool(as(ada, "g-add-text"), "update_card", { id: out.id, size_px: 64, effect: "none", markdown: "Q1\r\n\r\nreview" });
  const u = boardMaps(doc).objects.get(out.id) as { px?: number; fx?: string; h: number };
  assert.equal(u.px, 64);
  assert.equal(u.fx, undefined);
  assert.equal(u.h, Math.round(64 * 1.2 * 3));
  assert.equal(noteTextOf(doc, { id: out.id }), "Q1\n\nreview");
  // a note's size isn't a px: size_px and effect are a Text's
  const note = (await runTool(as(ada, "g-add-text"), "add_note", { title: "Plain", markdown: "x" })) as { id: string };
  await assert.rejects(() => runTool(as(ada, "g-add-text"), "update_card", { id: note.id, effect: "wave" }), /a Text's/);
  // not listed in Notes; read as text
  indexNotes("g-add-text", doc);
  assert.deepEqual(gridNotesFor(ada)["g-add-text"].map((n) => n.name), ["Plain"]);
  assert.equal(((await runTool(as(ada, "g-add-text"), "read_card", { id: out.id })) as { kind: string }).kind, "text");
  // a viewer can't make one
  setBoardRole(boss, "g-add-text", kai.id, "viewer");
  await assert.rejects(() => runTool(as(kai, "g-add-text"), "add_text", { text: "mine" }), /View only/);
});

test("a board not open since the index began is read once from its stored updates", async () => {
  const { isBoardOpen } = await import("../src/boards.ts");
  const { backfillNoteIndex } = await import("../src/noteindex.ts");
  const { gridNotesFor } = await import("../src/notes.ts");
  const { putNote } = await import("@foundation/protocol");
  // a grid written before: its row and its updates in the database, never opened here
  const d = new Y.Doc();
  d.transact(() => {
    appendSection(d, "Old section");
    const sec = [...boardMaps(d).sections.values()][0];
    putNote(d, { id: "note-old", kind: "note", sectionId: sec.id, name: "From before", x: 0, y: 0, float: false, bornAt: 1, w: 300, h: 200, text: "- [ ] kept" });
  });
  run("insert into boards (id, name, created_at, updated_at) values (?, ?, ?, ?)", "g-old", "Old grid", 1, 1);
  run("insert into board_updates (board_id, update_blob, at) values (?, ?, ?)", "g-old", Y.encodeStateAsUpdate(d), 1);
  backfillNoteIndex(() => false);
  const old = gridNotesFor(ada)["g-old"];
  assert.equal(isBoardOpen("g-old"), false);
  assert.deepEqual(old?.map((n) => [n.name, n.sectionPath, n.preview]), [["From before", "Old section", "kept"]]);
});
