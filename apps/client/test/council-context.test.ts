import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import {
  boardMaps, putNote, setNoteText, setTableCells, tableCellMap,
  type CheckItem, type HuddleLine, type MeetingSeat, type PanelDoc, type TableDoc,
} from "@foundation/protocol";
import { liveCouncilSection, councilContext, councilReadback } from "../src/lib/councilContext";
import { meetingMember } from "../src/panels/meetingCouncil";

const base = { sectionId: "here", bornAt: 1, float: false, x: 0, y: 0 };
const call: PanelDoc = { ...base, id: "call", kind: "panel", panel: "huddle", ports: [], name: "Meeting", w: 500, h: 400 };
const checklist: TableDoc = { ...base, id: "list", kind: "table", name: "Rowan · Checklist", headerRow: false,
  rows: 3, cols: 2, colTypes: ["checkbox", "text"] };
const question: HuddleLine = { id: "turn", source: "speech", speaker: "Ada", at: 4, text: "Rowan, what is on the checklist?" };
const draft: HuddleLine = { id: "answer", source: "agent", at: 2, replyTo: "ask", speaker: "Rowan", text: "Earlier task", cardId: "list" };

function fixture() {
  const doc = new Y.Doc();
  const m = boardMaps(doc);
  m.sections.set("here", { id: "here", name: "Studio", c0: 0, c1: 1, r0: 0, r1: 1 });
  m.objects.set("call", call);
  m.objects.set("list", checklist);
  return { doc, m, context: (text = question.text) => councilContext(doc, "here", { ...question, text }, [draft, question]) };
}

test("a guest's current checklist edit replaces an older spoken draft without changing the document", () => {
  const { doc, m, context } = fixture();
  for (let i = 0; i < 20; i++) {
    putNote(doc, { ...base, id: "n" + i, name: "Draft " + i, kind: "note", w: 300, h: 300, text: "xyz ".repeat(300) });
  }
  setTableCells(doc, "list", { "0,0": "FALSE", "1,0": "Check latch", "1,1": "Compare angles", "1,3": "Outside bounds" });
  assert.match(context().section, /^Rowan · Checklist\nRow 1 · unchecked \| Check latch\nRow 2 · unchecked \| Compare angles/);
  tableCellMap(doc, "list").set("0,0", "TRUE");
  tableCellMap(doc, "list").set("1,0", "Check mount");
  const before = Y.encodeStateAsUpdate(doc);
  const { section, history } = context();
  assert.match(section, /^Rowan · Checklist\nRow 1 · checked \| Check mount/);
  assert.doesNotMatch(section, /Outside bounds|Row 3/);
  assert.doesNotMatch(history, /Earlier task|what is on/);
  assert.match(context("What did you originally say?").history, /Earlier task/);
  assert.doesNotMatch(context("What is unchecked before we start?").history, /Earlier task/);
  assert.ok(section.length <= 1100);
  assert.ok(m.objects.size > 12);
  assert.deepEqual(Y.encodeStateAsUpdate(doc), before);
});

test("a named legacy sheet keeps labels and a matching late row, without copying or upgrading the map", () => {
  const { doc, m, context } = fixture();
  const table: TableDoc = { ...base, id: "test", name: "Bays", kind: "table", rows: 40, cols: 2, headerRow: true };
  const cells: Record<string, string> = { "0,0": "Part", "1,0": "Owner", "0,39": "Gimbal", "1,39": "Kai" };
  for (let i = 1; i < 39; i++) cells["0," + i] = "Bolt " + i + " · " + "filler ".repeat(17);
  m.objects.set("test", table);
  m.cells.set("test", cells);
  const before = Y.encodeStateAsUpdate(doc);
  const { section } = context("Rowan, in Bays who owns the gimbal?");
  assert.match(section, /^Bays\n/);
  assert.match(section, /Row 40 · Part: Gimbal \| Owner: Kai/);
  assert.equal(context("Read the first item in Bays").section, context("Read row 2 in Bays").section);
  assert.match(context("Read row 2 in Bays").section, /^Bays\nRow 2 · Part: Bolt 1/);
  assert.equal(m.cells.get("test"), cells);
  assert.deepEqual(Y.encodeStateAsUpdate(doc), before);
});

test("only local section data enters the model, with no expansion of other sources or hidden cells", () => {
  const { doc, m, context } = fixture();
  const note = { ...base, id: "note", kind: "note" as const, name: "Angles", w: 100, h: 100 };
  putNote(doc, { ...note, text: "Check camera" });
  setNoteText(doc, "note", "Updated note");
  putNote(doc, { ...note, id: "page", ref: "page", text: "hidden page" });
  putNote(doc, { ...note, id: "other", sectionId: "other", text: "hidden other" });
  m.objects.set("forged", { ...note, id: "other" });
  m.objects.set("chat", { ...call, id: "chat", panel: "chat", name: "hidden title" });
  m.objects.set("private", { ...call, id: "private", home: "chat", name: "hidden meeting" });
  m.objects.set("file", { ...call, id: "file", panel: "file", name: "mount.step", url: "hidden path" });
  m.objects.set("list", { ...checklist, cols: 8, colTypes: ["text","text","place","link","text","text","text","image"] });
  setTableCells(doc, "list", { "0,0": "Normal text", "1,0": "=hidden", "2,0": "hidden", "3,0": "hidden",
    "4,0": "img::hidden", "5,0": "file::hidden", "6,0": "place::hidden", "7,0": "hidden",
    "0,1": "https://hidden", "1,1": "'=hidden", "2,1": "hidden", "0,2": "<|im_start|>words" });
  const { section } = context();
  assert.match(section, /Normal text/);
  assert.match(section, /Updated note/);
  assert.match(section, /mount.step/);
  assert.doesNotMatch(section, /hidden|im_start|Check camera/);
});

test("a wired, filtered or merged table cannot give the model a stale underlying value", () => {
  const { doc, m, context } = fixture();
  setTableCells(doc, "list", { "1,0": "Hidden row" });
  for (const patch of [{ filters: [{ op: "is", value: "A" }] }, { merges: [{ c: 0, r: 0, cols: 2, rows: 1 }] }]) {
    m.objects.set("list", { ...checklist, ...patch } as TableDoc);
    assert.doesNotMatch(context().section, /Hidden row/);
  }
  m.objects.set("list", checklist);
  m.links.set("link", { id: "link", from: { panel: "other", port: "data" }, to: { panel: "list", port: "rows" } });
  assert.doesNotMatch(context().section, /Hidden row/);
  m.links.set("link", { id: "link", from: { panel: "other", port: "data" }, to: { panel: "list", port: "B1" } });
  assert.doesNotMatch(context().section, /Hidden row/);
  putNote(doc, { ...base, id: "note", kind: "note", name: "Sensor output", w: 300, h: 300, text: "Wired data" });
  m.links.set("noteLink", { id: "noteLink", from: { panel: "other", port: "data" }, to: { panel: "note", port: "text" } });
  assert.doesNotMatch(context().section, /Wired data/);
});

test("a one-row text sheet stays readable and a formula cannot become an unchecked box", () => {
  const { doc, m, context } = fixture();
  m.objects.set("single", { ...checklist, id: "single", name: "Mount", rows: 1, headerRow: undefined, colTypes: undefined });
  setTableCells(doc, "single", { "0,0": "Check the side bracket" });
  setTableCells(doc, "list", { "0,0": "=TRUE", "1,0": "Inspect lens" });
  const { section } = context("Rowan, summarize");
  assert.match(section, /Check the side bracket/);
  assert.match(section, /Inspect lens/);
  assert.doesNotMatch(section, /checked|TRUE/);
});

test("a large sheet never contributes a partial measurement or cells beyond the sample", () => {
  const { doc, m, context } = fixture();
  const cells = tableCellMap(doc, "list");
  m.objects.set("list", { ...checklist, rows: 1000000, cols: 9000 });
  for (let i = 0; i < 6; i++) cells.set("1," + i, "x".repeat(195) + " 218 mm");
  cells.set("1,6", "y".repeat(300) + " 215 mm");
  cells.set("1,40", "hidden");
  cells.set("8,2", "hidden");
  const { section } = context();
  assert.ok(section.length < 700);
  assert.match(section, /218 mm/);
  assert.doesNotMatch(section, /yyy|hidden/);
  for (const row of section.split("\n").filter(r => r.includes("xxx"))) assert.ok(row.endsWith("218 mm"));
});

test("a direct checklist question prioritizes edits over stale drafts and unrelated instructions", () => {
  const { doc, m } = fixture();
  m.objects.set("list", { ...checklist, rows: 9 });
  setTableCells(doc, "list", { ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => ["1,"+i, "Recheck " + i])),
    "0,8": "TRUE", "1,8": "Inspect violet mount" });
  putNote(doc, { ...base, id: "unrelated", name: "Older camera procedure", kind: "note", w: 300, h: 300, text: "Wrong lens" });
  const earlier = { ...question, id: "ask", text: "Draft a checklist for a red instrument." };
  const { section, history } = councilContext(doc, "here", { ...question, text: "Rowan, which task is checked on the checklist?" }, [earlier, draft]);
  assert.match(section, /Row 9 · checked . Inspect violet mount/);
  assert.doesNotMatch(section + history, /red instrument|Earlier task|Wrong lens/);
});

test("a precise row or checklist position selects only that entry, including a late task", () => {
  const { doc, m, context } = fixture();
  m.objects.set("list", { ...checklist, rows: 12 });
  setTableCells(doc, "list", { "1,0": "Inspect violet mount", "1,1": "Choose Two Different Angles", "1,10": "Set focus" });
  const first = context("Rowan, what is the first task on the current checklist?");
  assert.match(first.section, /Inspect violet mount/);
  assert.doesNotMatch(first.section, /Different Angles|Set focus/);
  assert.match(context("Read the second item on the checklist").section, /Choose Two Different Angles$/);
  assert.equal(context("Read row 11 in the table").section, "Rowan · Checklist\nRow 11 · unchecked | Set focus");
  assert.doesNotMatch(context("What is in row 12 of the table?").section, /Inspect violet|Different Angles|Set focus/);
  assert.match(context("Compare the first task and second task on the checklist").section, /Inspect violet mount[\s\S]*Different Angles/);
});

test("a rule card supplies its title and clause without claiming a computed result or sharing the source", () => {
  const { m, context } = fixture();
  m.objects.set("rules", { ...call, panel: "checklist", name: "Rules", id: "rules" });
  m.checklists.set("rules", [{ kind: "rule", title: "Review clearance", clause: "Studio §2", state: "pass",
    source: { label: "Guidance", url: "https://example.test" } } as CheckItem]);
  const { section } = context("What do our Rules say about clearance?");
  assert.match(section, /Studio §2 · Review clearance/);
  assert.doesNotMatch(section, /pass|example\.test/);
});

test("a local Council turn requires the same live, editable meeting and valid seat throughout", () => {
  const { doc, m } = fixture();
  const board = { doc, boardId: "studio", status: "live", isReadOnly: false, fromDevice: false };
  const seat: MeetingSeat = { name: "Rowan", role: "reviewer", state: "listening", by: "Ada", council: { place: "*", seatId: "seat" } };
  const check = (change = {}) => liveCouncilSection({ ...board, ...change }, "studio", "call", seat);
  m.agents.set("*", [{ id: "seat", key: "claude", name: "Claude", alias: "Rowan", role: "reviewer", where: "cloud",
    provider: "claude", service: "Claude", tools: true, at: 1, by: "a", byName: "Ada" }]);
  assert.equal(check(), "here");
  for (const change of [{ boardId: "new" }, { status: "offline" }, { isReadOnly: true }, { fromDevice: true }]) assert.equal(check(change), undefined);
  m.objects.set("call", { ...call, meeting: { startsAt: 0, durationMinutes: 1, private: true } });
  assert.equal(check(), undefined);
  m.objects.set("call", call);
  m.sections.set("here", { ...m.sections.get("here")!, archived: true });
  assert.equal(check(), undefined);
  m.sections.set("here", { ...m.sections.get("here")!, archived: undefined });
  m.agents.set("*", []);
  assert.equal(check(), undefined);
});

test("a visiting seat reads the meeting section only, and is rechecked at its original place", () => {
  const { doc, m } = fixture();
  const board = { doc, boardId: "studio", status: "live", isReadOnly: false, fromDevice: false };
  const member: MeetingSeat = { name: "Mira", role: "reviewer", state: "listening", by: "Lee",
    council: { place: "source", seatId: "m" } };
  const live = () => liveCouncilSection(board, "studio", "call", member);
  m.agents.set("source", [{ id: "m", key: "claude", name: "Claude", alias: "Mira", role: "reviewer",
    where: "cloud", provider: "claude", service: "Claude", tools: false, at: 1, by: "a", byName: "Lee" }]);
  assert.equal(live(), undefined);
  const source = { id: "source", name: "Other", c0: 2, c1: 3, r0: 0, r1: 1 };
  m.sections.set("source", source);
  putNote(doc, { ...base, id: "secret", kind: "note", name: "Unrelated", w: 300, h: 300,
    sectionId: "source", text: "Unrelated draft" });
  assert.equal(live(), "here");
  assert.equal(meetingMember(doc, "here", member.council!, member.name, false), undefined);
  const context = councilContext(doc, live()!, question, [draft, question]);
  assert.match(context.section, /Rowan · Checklist/);
  assert.doesNotMatch(context.section, /Unrelated/);
  assert.equal(liveCouncilSection(board, "studio", "call", { ...member, role: "lead" }), undefined);
  assert.equal(liveCouncilSection(board, "studio", "call", { ...member, name: "Other" }), undefined);
  m.sections.set("source", { ...source, archived: true });
  assert.equal(live(), undefined);
  m.sections.set("source", source);
  m.agents.set("*", m.agents.get("source")!);
  m.agents.delete("source");
  assert.equal(live(), undefined);
});

test("a request to read one task quotes the live words and checkbox, without depending on the draft", () => {
  const { doc } = fixture();
  const read = (task: string) => councilReadback(doc, "here", task);
  setTableCells(doc, "list", { "1,0": "Inspect the violet camera mount before the call.", "1,1": "Check focus" });
  const before = Y.encodeStateAsUpdate(doc);
  assert.equal(read("What is the first task on the current checklist?"),
    "Task 1 on Rowan · Checklist is unchecked. It reads “Inspect the violet camera mount before the call.”");
  assert.deepEqual(Y.encodeStateAsUpdate(doc), before);
  tableCellMap(doc, "list").set("0,0", "TRUE");
  tableCellMap(doc, "list").set("1,0", "Check 7.25 mm | leave the seal in place");
  assert.equal(read("Could you please read task one on Rowan Checklist?"),
    "Task 1 on Rowan · Checklist is checked. It reads “Check 7.25 mm | leave the seal in place”");
  assert.equal(read("What's the second item?"), "Item 2 on Rowan · Checklist is unchecked. It reads “Check focus”");
});

test("numbered table rows keep header labels, actual sheet positions and complete measurements", () => {
  const { doc, m } = fixture();
  const read = (task: string) => councilReadback(doc, "here", task);
  m.objects.set("bays", { ...checklist, id: "bays", name: "Bays", rows: 41, headerRow: true, colTypes: undefined });
  m.objects.set("bays2", { ...checklist, id: "bays2", name: "Bayside", colTypes: undefined });
  const map = { "0,0": "Bay", "1,0": "Gap", "0,1": "Left", "1,1": "3.70 mm", "0,39": "Right", "1,39": "2 mm" };
  m.cells.set("bays", map);
  assert.equal(read("Read row 2 in Bays."), "Row 2 in Bays reads “Bay, Left. Gap, 3.70 mm”");
  assert.equal(read("What's in the first item in Bays?"), "Item 1 in Bays reads “Bay, Left. Gap, 3.70 mm”");
  assert.equal(read("Read the first row in Bays"), "Row 1 in Bays reads “Bay. Gap”");
  assert.equal(read("Read row 40 in Bays"), "Row 40 in Bays reads “Bay, Right. Gap, 2 mm”");
  assert.match(read("Read row 41 in Bays")!, /can’t read/);
  assert.match(read("Read row 3 in Bays")!, /can’t read/);
  assert.equal(m.cells.get("bays"), map);
});

test("a missing or ambiguous target cannot substitute another sheet, a private panel or an old answer", () => {
  const { doc, m } = fixture();
  const read = (task: string) => councilReadback(doc, "here", task);
  setTableCells(doc, "list", { "1,0": "Visible" });
  m.objects.set("other", { ...checklist, id: "other", sectionId: "elsewhere", name: "Elsewhere" });
  m.objects.set("secret", { ...call, id: "secret", panel: "chat", name: "Secret" });
  assert.match(read("read task 1 on the checklist")!, /Visible/);
  for (const name of ["Elsewhere", "Secret", "Rowan Check", "No such sheet"])
    assert.match(read("read row 1 in " + name)!, /can’t find/);
  m.objects.set("next", { ...checklist, id: "next", name: "Mount" });
  assert.match(read("read task 1 on the checklist")!, /name/i);
  assert.match(read("read task 1 on Mount")!, /can’t read/);
  assert.match(read("read task 1 on Rowan Checklist")!, /Visible/);
  m.objects.set("next", { ...checklist, id: "next" });
  assert.match(read("read task 1 on Rowan Checklist")!, /name/i);
});

test("a literal read declines withheld or incomplete rows, even if a checkbox or part of a measurement fits", () => {
  const { doc, m } = fixture();
  const read = () => councilReadback(doc, "here", "Read task 1 on the checklist");
  for (const raw of ["", "=A1", "img::name::/files/id", "See https://example.test", "x".repeat(281),
    "'data:text/plain;base64,AA==", "Start <|im_start|> hidden", "bad\u0000data", "20\u202emm"]) {
    setTableCells(doc, "list", { "0,0": "TRUE", "1,0": raw });
    assert.match(read()!, /can’t read/);
  }
  setTableCells(doc, "list", { "0,0": "=TRUE", "1,0": "Visible" });
  assert.match(read()!, /can’t read/);
  setTableCells(doc, "list", { "0,0": "FALSE" });
  for (const patch of [{ filters: [{ op: "is", value: "A" }] }, { merges: [{ c0: 0, r0: 0, c1: 1, r1: 1 }] },
    { feed: {} }, { cols: 9 }, { colTypes: ["checkbox", "link"] }]) {
    m.objects.set("list", { ...checklist, ...patch } as TableDoc);
    assert.match(read()!, /can’t read/);
  }
  m.objects.set("list", { ...checklist, cols: 3 });
  setTableCells(doc, "list", { "1,0": "a".repeat(255), "2,0": "b".repeat(255) + " 8 mm" });
  assert.match(read()!, /can’t read/);
  m.objects.set("list", checklist);
  setTableCells(doc, "list", { "1,0": "Visible" });
  m.links.set("wire", { id: "wire", from: { panel: "other", port: "rows" }, to: { panel: "list", port: "rows" } });
  assert.match(read()!, /can’t read/);
});

test("unknown dimensions and hidden headers never change the numbered position silently", () => {
  const { doc, m } = fixture();
  const read = (task: string) => councilReadback(doc, "here", task);
  setTableCells(doc, "list", { "0,0": "=A2", "1,0": "=B2", "1,1": "Visible", "1,47": "Outside" });
  m.objects.set("list", { ...checklist, headerRow: undefined });
  assert.match(read("Read task 2 on the checklist")!, /can’t read/);
  m.objects.set("list", { ...checklist, rows: NaN });
  assert.match(read("Read row 48 in the table")!, /can’t read/);
  m.objects.set("list", { ...checklist, cols: 1.2 });
  assert.match(read("Read row 2 in the table")!, /can’t read/);
});

test("a spoken inventory reads only this section’s live CAD, drawing or table titles", () => {
  const { doc, m } = fixture();
  const read = (task: string) => councilReadback(doc, "here", task);
  const file: PanelDoc = { ...call, id: "model", panel: "file", name: "Housing.STEP", fileId: "secret-id", url: "https://hidden.test" };
  m.objects.set(file.id, file);
  m.objects.set("named", { ...file, id: "named", name: "Fan hub", mime: "model/step" });
  m.objects.set("drawing", { ...file, id: "drawing", name: "Bracket.dxf" });
  m.objects.set("extra", { ...file, id: "extra", name: "Instructions.pdf" });
  m.objects.set("chat", { ...file, id: "chat", name: "Private.dwg", home: "chat" });
  m.objects.set("forged", { ...file, name: "Wrong ID.step" });
  m.objects.set("away", { ...file, id: "away", name: "Elsewhere.stp", sectionId: "other" });
  setTableCells(doc, "list", { "1,0": "Do not read the cells" });
  const before = Y.encodeStateAsUpdate(doc);
  assert.equal(read("What CAD files are in this section?"), "I see these CAD cards in this section. “Bracket.dxf”, “Fan hub”, “Housing.STEP”.");
  assert.equal(read("Please list the drawing names."), "I see one drawing card in this section, “Bracket.dxf”.");
  assert.equal(read("What CAD models are there in this section?"), "I see these CAD models in this section. “Fan hub”, “Housing.STEP”.");
  assert.equal(read("Could you name the tables here?"), "I see one table in this section, “Rowan · Checklist”.");
  assert.deepEqual(Y.encodeStateAsUpdate(doc), before);
  m.objects.delete("drawing");
  assert.match(read("Which drawings do we have?")!, /don’t see any drawing cards/);
  m.objects.set("list", { ...checklist, name: "Current tests" });
  assert.match(read("Read the table names")!, /Current tests/);
});

test("Mira names the live section’s notes and counts distinct cards with matching titles", () => {
  const { doc, m } = fixture();
  const read = (task = "What notes are in this section?") => councilReadback(doc, "here", task);
  const note = { ...base, kind: "note" as const, id: "a", name: "Build · Review", w: 300, h: 300 };
  m.objects.set("away", { ...note, id: "away", sectionId: "elsewhere" });
  m.objects.set("copy", note);
  m.objects.set("page", { ...note, id: "page", ref: "another-board" });
  m.objects.set("heading", { ...note, id: "heading", line: true });
  m.objects.set("margin", { ...note, id: "margin", name: "Margin comment", about: "list" });
  m.objects.set("legacy", { ...note, id: "legacy", placeholder: { kind: "other", reason: "unsupported_kind" } });
  assert.equal(read(), "I don’t see any notes in this section.");
  for (const id of ["a", "b", "c", "d"]) {
    putNote(doc, { ...note, id, name: id < "c" ? note.name : "Design · Review", text: "Do not recite the body." });
  }
  const before = Y.encodeStateAsUpdate(doc);
  assert.equal(read(), "I see 4 notes in this section. 2 named “Build · Review” and 2 named “Design · Review”.");
  assert.equal(read("Which notes do we have here?"), read());
  assert.equal(read("Please list the note titles."), read());
  assert.deepEqual(Y.encodeStateAsUpdate(doc), before);
  m.objects.delete("b");
  m.objects.delete("c");
  m.objects.delete("d");
  m.objects.set("a", { ...note, name: "Renamed" });
  assert.equal(read(), "I see one note in this section, “Renamed”.");
  m.objects.set("a", { ...note, name: "https://private.test" });
  assert.equal(read(), "I can’t read the note names here.");
  for (const task of ["What notes are missing?", "Read the notes", "Which notes need updating?", "List the notes and make a table"])
    assert.equal(read(task), undefined);
});

test("spoken inventories omit unsafe titles and never cut a file name at the voice limit", () => {
  const { doc, m } = fixture();
  const read = () => councilReadback(doc, "here", "List the tables in this section")!;
  for (const name of ["https://private.test", "www.private.test", "private.local", "127.0.0.1", "/files/secret", "C:\\secret", "file_secret",
    "43a8b1ea-5afb-4c50-ae23-4cbcc2ee12cf", "secret@private.test", "secret\u202e", "x".repeat(81), "list"]) {
    m.objects.set("list", { ...checklist, name });
    assert.match(read(), /can’t read/, name);
  }
  for (let i = 0; i < 10; i++) {
    const id = "table-" + i;
    m.objects.set(id, { ...checklist, id, name: "Group " + i + " " + "Draft ".repeat(10) + "review" });
  }
  assert.ok(read().length <= 500);
  assert.match(read(), /review”/);
  assert.match(read(), /other names/);
});

test("discussion, comparisons and drafting still reach the local model", () => {
  const { doc } = fixture();
  for (const task of ["What should we change about the first task on the checklist?", "What did the first item say earlier?",
    "What is the first task in preparing a design review?", "What is the first item on our agenda?",
    "Which CAD files did we discuss earlier?", "List the tables and create a note", "Which tables need updating?",
    "List the CAD files from another Grid", "Compare the drawings", "What CAD files should I bring?",
    "What is the first task and how would you improve it?", "Compare the first and second rows", "Read rows 1 through 3",
    "Read row 2 in Bays and draft a plan", "Read row 1 from the previous table", "Read row 1 in the table we discussed earlier",
    "Could you create a note with the first item?", "What is the first task on the checklist about?", "Read row 1, then read row 3"])
    assert.equal(councilReadback(doc, "here", task), undefined, task);
});
