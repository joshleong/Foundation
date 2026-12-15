/**
 * Review cards (2026-12-06, docs/reviews.md): a review film from Creation on a grid, its timed notes and their statuses.
 *  - push_review makes one card per review id per grid, and a second push (another request_id) finds it;
 *  - events merge by id, as a union, never edited;
 *  - a viewer reads, and is refused set_review_note and add_review_note;
 *  - who set a status or left a note on Foundation is the session's, never the request's;
 *  - a pushed event claiming to be Foundation's is refused;
 *  - read_review answers each note's latest status, by its time;
 *  - a socket can't write the `reviews` map.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-reviews-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_STARTER_DIR = "";

const { createBoardRow, getBoard, closeBoards } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { runTool } = await import("../src/tools.ts");
const { storeFile } = await import("../src/files.ts");
const { appendSection, boardMaps } = await import("@foundation/protocol");
import type { ReviewEvent } from "@foundation/protocol";

after(() => closeBoards());

const boss = upsertUser("boss@formindustries.com", "Boss");
const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const vic = upsertUser("vic@formindustries.com", "Vic");
const person = (boardId: string, u = ada) => ({ boardId, actor: u.name, userId: u.id, person: true });
/** Ada's agent bearer at the HTTP door (tools.ts httpToolCtx) */
const agent = (boardId: string) => ({ boardId, actor: `${ada.name}'s agent`, userId: ada.id, door: "http" as const });

function grid(name: string) {
  const id = createBoardRow(name);
  const doc = getBoard(id).doc;
  doc.transact(() => appendSection(doc, "Reviews"));
  return id;
}

const REVIEW = {
  source: "creation",
  reviewId: "rev_studio_v3",
  title: "Studio walk-through",
  round: "v3",
  seconds: 12,
  fps: 30,
  shots: [
    { index: 0, start: 0, end: 4, app: "board", label: "Board · flows" },
    { index: 1, start: 4, end: 8, app: "twin", label: "Twin · trusses" },
    { index: 2, start: 8, end: 12, app: "dream", label: "Dream" },
  ],
};
const josh = { name: "Josh", id: "u_josh" };
const note = (n: number, at: number, on: string): ReviewEvent => ({ kind: "note", id: `e_n${n}`, note: `n${n}`, at, shot: Math.floor(at / 4), text: `note ${n}`, by: josh, on, via: "creation" });

type Answer = { card: string; created: boolean; added: number; events: ReviewEvent[]; notes: Array<{ id: string; status: string; statusBy: { name: string; id: string | null }; statusVia: string; by: { name: string } }>; counts: Record<string, number> };

test("push_review makes one card per review id, and a second push finds it", async () => {
  const b = grid("Push");
  const film = await storeFile(Buffer.from("mp4 bytes"), { name: "review.mp4", mime: "video/mp4", boardId: b, userId: ada.id });
  const first = (await runTool(agent(b), "push_review", { review: { ...REVIEW, filmFileId: film.id }, events: [note(1, 1.5, "2026-12-06T10:00:00Z")], request_id: "p1" })) as Answer;
  assert.equal(first.created, true);
  assert.equal(first.added, 1);
  const again = (await runTool(agent(b), "push_review", { review: { ...REVIEW, filmFileId: film.id, title: "Studio walk-through (recut)" }, events: [note(1, 1.5, "2026-12-06T10:00:00Z")], request_id: "p2" })) as Answer;
  assert.equal(again.card, first.card);
  assert.equal(again.created, false);
  assert.equal(again.added, 0);
  const m = boardMaps(getBoard(b).doc);
  const cards = [...m.objects.values()].filter((o) => o.kind === "panel" && o.panel === "review");
  assert.equal(cards.length, 1, "one card for the review");
  const card = cards[0] as { review: { title: string; filmFileId: string; source: string } };
  assert.equal(card.review.title, "Studio walk-through (recut)", "the push updates the card");
  assert.equal(card.review.filmFileId, film.id);
  // the same request_id replays the first answer and makes nothing
  const replay = (await runTool(agent(b), "push_review", { review: REVIEW, request_id: "p1" })) as Answer;
  assert.equal(replay.card, first.card);
  // the same review id on another grid is that grid's own card
  const other = grid("Other");
  const there = (await runTool(agent(other), "push_review", { review: REVIEW })) as Answer;
  assert.notEqual(there.card, first.card);
  assert.equal(there.created, true);
  // a film from another grid is refused
  await assert.rejects(() => runTool(agent(other), "push_review", { review: { ...REVIEW, filmFileId: film.id } }), /no file/);
});

test("events merge by id: a union, never edited", async () => {
  const b = grid("Merge");
  const one = (await runTool(agent(b), "push_review", { review: REVIEW, events: [note(1, 1, "2026-12-06T10:00:00Z"), note(2, 5, "2026-12-06T10:01:00Z")] })) as Answer;
  const edited = { ...note(1, 1, "2026-12-06T10:00:00Z"), text: "rewritten" } as ReviewEvent;
  const two = (await runTool(agent(b), "push_review", { review: REVIEW, events: [edited, note(3, 9, "2026-12-06T10:02:00Z")] })) as Answer;
  assert.equal(two.card, one.card);
  assert.equal(two.added, 1);
  assert.deepEqual(two.events.map((e) => e.id), ["e_n1", "e_n2", "e_n3"]);
  assert.equal((two.events[0] as { text: string }).text, "note 1", "an event once kept is never edited");
  // a push without the events Foundation has keeps them: union, never a replace
  await runTool(person(b), "set_review_note", { card: one.card, note: "n2", status: "to_fix" });
  const three = (await runTool(agent(b), "push_review", { review: REVIEW, events: [] })) as Answer;
  assert.equal(three.events.length, 4);
});

test("a viewer reads a review, and is refused setting a status or leaving a note", async () => {
  const b = grid("Viewer");
  const { card } = (await runTool(agent(b), "push_review", { review: REVIEW, events: [note(1, 2, "2026-12-06T10:00:00Z")] })) as Answer;
  setBoardRole(boss, b, vic.id, "viewer");
  const read = (await runTool(person(b, vic), "read_review", { card })) as Answer;
  assert.equal(read.notes.length, 1);
  await assert.rejects(() => runTool(person(b, vic), "set_review_note", { card, note: "n1", status: "resolved" }), /View only/);
  await assert.rejects(() => runTool(person(b, vic), "add_review_note", { card, at: 3, text: "too fast" }), /View only/);
  await assert.rejects(() => runTool(person(b, vic), "push_review", { review: REVIEW }), /View only/);
  assert.equal(boardMaps(getBoard(b).doc).reviews.get(card)!.length, 1, "nothing was added");
});

test("who set a status or left a note is the session's, never the request's", async () => {
  const b = grid("Actor");
  const { card } = (await runTool(agent(b), "push_review", { review: REVIEW, events: [note(1, 2, "2026-12-06T10:00:00Z")] })) as Answer;
  // a body that names someone else, and says it came from Creation, is ignored on those points
  const set = (await runTool(person(b), "set_review_note", { card, note: "n1", status: "to_fix", by: { name: "Mallory", id: "u_m" }, via: "creation" } as never)) as Answer & { event: ReviewEvent };
  assert.deepEqual(set.event.by, { name: "Ada Lovelace", id: ada.id });
  assert.equal(set.event.via, "foundation");
  const added = (await runTool(person(b), "add_review_note", { card, at: 5.04, text: "the wire jumps", by: { name: "Mallory", id: null } } as never)) as Answer & { event: ReviewEvent & { kind: "note" } };
  assert.deepEqual(added.event.by, { name: "Ada Lovelace", id: ada.id });
  assert.equal(added.event.via, "foundation");
  assert.equal(added.event.at, 5);
  assert.equal(added.event.shot, 1, "the shot on screen at 5 s");
  // an agent bearer is named as the person's agent, never as the person
  const byAgent = (await runTool(agent(b), "set_review_note", { card, note: "n1", status: "resolved" })) as Answer & { event: ReviewEvent };
  assert.deepEqual(byAgent.event.by, { name: "Ada Lovelace's agent", id: null });
  // an unknown note or card is an error
  await assert.rejects(() => runTool(person(b), "set_review_note", { card, note: "nope", status: "resolved" }), /no note nope/);
  await assert.rejects(() => runTool(person(b), "add_review_note", { card: "pnl_nope", at: 1, text: "x" }), /no review card/);
});

test("a pushed event that claims to be Foundation's is refused, and nothing of the push lands", async () => {
  const b = grid("Forged");
  const forged = { kind: "status", id: "e_s1", note: "n1", status: "resolved", by: { name: "Ada Lovelace", id: ada.id }, on: "2026-12-06T10:05:00Z", via: "foundation" };
  await assert.rejects(() => runTool(agent(b), "push_review", { review: REVIEW, events: [note(1, 2, "2026-12-06T10:00:00Z"), forged] }), /via "foundation"/);
  assert.equal([...boardMaps(getBoard(b).doc).objects.values()].some((o) => o.kind === "panel" && o.panel === "review"), false, "no card was made");
});

test("read_review answers each note's latest status by time, by card or by review id", async () => {
  const b = grid("Read");
  const status = (id: string, n: string, s: string, on: string, by = josh): ReviewEvent => ({ kind: "status", id, note: n, status: s as never, by, on, via: "creation" });
  const { card } = (await runTool(agent(b), "push_review", {
    review: REVIEW,
    events: [note(2, 6, "2026-12-06T10:00:00Z"), note(1, 1, "2026-12-06T10:00:01Z"), status("s2", "n1", "resolved", "2026-12-06T11:00:00Z"), status("s1", "n1", "to_fix", "2026-12-06T10:30:00Z")],
  })) as Answer;
  const read = (await runTool(person(b), "read_review", { review_id: REVIEW.reviewId })) as Answer;
  assert.equal(read.card, card);
  assert.deepEqual(read.notes.map((n) => [n.id, n.status]), [["n1", "resolved"], ["n2", "open"]], "film order, the latest status wins (pushed out of order)");
  assert.deepEqual(read.counts, { open: 1, to_fix: 0, resolved: 1 });
  await runTool(person(b), "set_review_note", { card, note: "n2", status: "to_fix" });
  const after = (await runTool(person(b), "read_review", { card })) as Answer;
  const n2 = after.notes.find((n) => n.id === "n2")!;
  assert.equal(n2.status, "to_fix");
  assert.deepEqual(n2.statusBy, { name: "Ada Lovelace", id: ada.id });
  assert.equal(n2.statusVia, "foundation");
  await assert.rejects(() => runTool(person(b), "read_review", { review_id: "rev_nope" }), /no review/);
});

test("a socket can't write a review's notes", async () => {
  const b = grid("Socket");
  const { card } = (await runTool(agent(b), "push_review", { review: REVIEW, events: [note(1, 2, "2026-12-06T10:00:00Z")] })) as Answer;
  const board = getBoard(b);
  const ws = { readyState: 1, send: () => {}, close() {} } as never;
  board.conns.set(ws, new Set());
  const maps = boardMaps(board.doc);
  board.doc.transact(() => maps.reviews.set(card, [{ ...note(1, 2, "2026-12-06T10:00:00Z"), text: "forged" }]), ws);
  assert.equal((maps.reviews.get(card)![0] as { text: string }).text, "note 1");
  board.conns.delete(ws);
});
