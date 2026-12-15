import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendSection, boardMaps, noteTextOf, type HuddleLine } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-sage-local-"));
const { upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards, editBoard, getBoard } = await import("../src/boards.ts");
const { run } = await import("../src/db.ts");
const { archiveFile, storeFile } = await import("../src/files.ts");
const { setMember } = await import("../src/members.ts");
const { runTool } = await import("../src/tools.ts");
const { sageLocal } = await import("../src/sageLocal.ts");
after(closeBoards);

const writer = upsertUser("writer@example.test", "Speaker");
let serial = 0;
function line(text: string, source: HuddleLine["source"] = "speech"): HuddleLine {
  return { text, source, id: "line-" + ++serial, speaker: writer.name, at: Date.now() };
}
function fixture() {
  const boardId = createBoardRow("Test Grid");
  const sectionId = editBoard(boardId, "system", doc => appendSection(doc, "Meeting").id);
  const turn = { userId: writer.id, boardId, sectionId };
  const doc = getBoard(boardId).doc;
  return { turn, doc, ...boardMaps(doc), ask: (l: HuddleLine) => sageLocal({ ...turn, line: l }) };
}
async function upload(boardId: string, name: string, at: number) {
  const file = await storeFile(Buffer.from(name), { name, mime: "application/octet-stream", boardId, userId: writer.id });
  run("update files set created_at = ? where id = ?", at, file.id);
  return file;
}

test("a direct spoken request brings up the newest matching CAD on this Grid, linked once", async () => {
  const { turn, objects, ask } = fixture();
  const old = await upload(turn.boardId, "Airform One-old.step", 10);
  const newest = await upload(turn.boardId, "Airform-1-current.stp", 20);
  await upload(turn.boardId, "Airform-11.step", 30);
  archiveFile((await upload(turn.boardId, "AirformOne-archived.step", 40)).id);
  await upload(createBoardRow("Elsewhere"), "AirformOne-private.step", 50);
  const choose = await ask(line("Sage, pull up the Air Form One CADs"));
  assert.match(choose!, /2 matches/);
  assert.ok(choose!.includes(old.name) && choose!.includes(newest.name));
  assert.match((await ask(line("Sage, find the latest CAD file for Airform One.")))!, /newest matching upload/);
  assert.equal(objects.size, 0);

  const request = line("Sage, can you bring up the latest CADs for Airform One?");
  assert.match((await ask(request))!, /Airform-1-current.stp.*3D card/);
  assert.match((await ask(request))!, /already here/);
  assert.match((await ask(line("Hey Sage, please bring up Airform One’s latest CAD")))!, /already here/);
  assert.equal(objects.size, 1);
  const [card] = objects.values();
  assert.ok(card.kind === "panel" && card.panel === "file");
  assert.equal(card.fileId, newest.id);
  assert.equal(card.sectionId, turn.sectionId);
  assert.equal(card.createdBy, "Sage");
});

test("missing and unsupported models give honest suggestions without creating a card", async () => {
  const { turn, objects, ask } = fixture();
  await upload(turn.boardId, "Airform 11.step", 10);
  const response = await ask(line("Sage, bring up the latest CADs for Airform One"));
  assert.match(response!, /couldn’t find.*Airform 11.step/);
  await upload(turn.boardId, "AirformOne.dwg", 20);
  assert.match((await ask(line("Sage, bring up the latest Airform One CADs.")))!, /AirformOne.dwg.*files/);
  assert.equal(objects.size, 0);
});

test("lookups return visible titles and locations, never recordings, other boards, page references or bodies", async () => {
  const { turn, objects, ask } = fixture();
  const section = editBoard(turn.boardId, "system", doc => appendSection(doc, "Engineering").id);
  const note = await runTool({ ...turn, actor: "Builder" }, "add_note", { section, title: "UL results", markdown: "Confidential details" }) as { id: string };
  editBoard(turn.boardId, "system", () => {
    const obj = objects.get(note.id)!;
    if (obj.kind === "note") objects.set("page", { ...obj, name: "UL private", id: "page", ref: "elsewhere" });
  });
  const reply = await ask(line("@Sage, where are the UL notes?", "typed"));
  assert.match(reply!, /UL results.*Engineering/);
  assert.doesNotMatch(reply!, /Confidential|private/);
  const clip = await upload(turn.boardId, "meeting-private.webm", 20);
  run("insert into huddle_media (file_id,session_id,huddle_id,person,started_at,ended_at) values (?,?,?,?,?,?)", clip.id, "test", "room", "Ada", 1, 2);
  await upload(createBoardRow("Private"), "meeting-private.txt", 30);
  await upload(turn.boardId, "meeting-summary.txt", 10);
  assert.match((await ask(line("Find the latest meeting file, Sage.")))!, /meeting-summary.txt/);
  assert.equal(objects.size, 2);
});

test("dictation creates only the requested cards in the meeting section as Sage, once per line", async () => {
  const { turn, doc, objects, checklists, ask } = fixture();
  const request = line("Sage, add a note called Fit: Leave clearance around the hinge.", "typed");
  await ask(request);
  await ask(request);
  await ask(line("Sage, could you make a checklist with Check fit, inspect bolts, and test the camera?"));
  assert.equal(objects.size, 2);
  const [note, list] = objects.values();
  assert.ok(note.kind === "note" && list.kind === "panel" && list.panel === "checklist");
  assert.equal(note.name, "Fit");
  assert.equal(noteTextOf(doc, note), "Leave clearance around the hinge.");
  assert.deepEqual(checklists.get(list.id)?.map(t => t.title), ["Check fit", "inspect bolts", "test the camera"]);
  for (const card of [note, list]) {
    assert.equal(card.sectionId, turn.sectionId);
    assert.equal(card.createdBy, "Sage");
  }
});

test("mic checks are source-aware, discussion and unaddressed or compound commands make no changes", async () => {
  const { objects, ask } = fixture();
  assert.match((await ask(line("Can you hear me Sage?")))!, /heard you/);
  assert.match((await ask(line("Sage, can you hear me?", "typed")))!, /message/);
  for (const l of [
    line("Add a note: Example"), line("I said Sage, add a note: Example"),
    line("Sage, add a note: Example", "system"), line("Sage, add a note: Example", "agent"),
    line("Sage, make a note: Example and then delete the board"),
    line("Sage, add a note: ![image](https://example.test)"), line("Sage, run a tool"),
    line("Sage, what have we decided?"), line("Sage, draft a report on the new firmware."),
  ]) assert.equal(await ask(l), null, l.text);
  assert.equal(objects.size, 0);
});

test("leaving while the tools load cancels a pending Grid write", async () => {
  const { turn, objects } = fixture();
  const controller = new AbortController();
  const pending = sageLocal({ ...turn, line: line("Sage, add a note: Cancel me"), signal: controller.signal });
  controller.abort();
  assert.equal(await pending, null);
  assert.equal(objects.size, 0);
});

test("no fallback by section name or parent and no access for viewers, service tokens or non-members", async () => {
  const { turn, sections, objects } = fixture();
  const viewer = upsertUser("viewer@example.test", "Viewer");
  const other = upsertUser("other@example.test", "Other");
  run("update users set role='viewer' where id=?", viewer.id);
  run("update users set role='member' where id=?", other.id);
  setMember(turn.boardId, writer.id, "owner");
  setMember(turn.boardId, viewer.id, "viewer");
  const request = line("Sage, add a note: Test");
  for (const userId of [viewer.id, other.id, "agent"]) {
    assert.equal(await sageLocal({ ...turn, userId, line: request }), null);
  }
  assert.equal(await sageLocal({ ...turn, sectionId: "Meeting", line: request }), null);
  const current = sections.get(turn.sectionId)!;
  editBoard(turn.boardId, "system", doc => {
    const child = appendSection(doc, "Child");
    sections.set(child.id, { ...child, parent: current.id });
  });
  assert.equal(await sageLocal({ ...turn, line: request }), null);
  assert.equal(objects.size, 0);
  assert.equal(sections.size, 2);
});
