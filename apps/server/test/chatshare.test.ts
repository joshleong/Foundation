/**
 * Sharing into ChatForm (2026-12-12, Josh: "sharing of files and information, or being able to drop primitives into
 * chat dialogs in the grid and for it to be shared and pushed to the channels"): a card's copy on a link, taken by the
 * server from the grid's own document and only for a poster who can see the grid; POST /api/chat/share to several
 * conversations at once (a place, or a message passed on); Saved; a conversation's Files.
 *
 * Checked: the copy of each kind of card (cardShare); a request's own `card` is never read; a poster who can't see the
 * grid gets no link at all (as before) and so no card; a card's picture opens for a member of the conversation who
 * can't see the grid, and for nobody else (and not once the message is removed); a message is passed on only from a
 * conversation the sharer can read (404), and never once removed; a share reaches only conversations the sharer may
 * post in (a DM they're not in is missing; a viewer can't write an open channel it isn't in); a retry doubles nothing;
 * an agent shares as itself, a card included (chat_share); Saved lists only what its person can still read; Files
 * answers like a missing channel when it's hidden.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatChannelView, ChatFileEntry, ChatMessage, ChatPlace, ChatSaved, MediaDoc, NoteDoc, ObjectDoc, PanelDoc, TableDoc, MapDoc } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-chatshare-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
process.env.FOUNDATION_CHAT_PREVIEWS = "0";

const { run, one } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { Router, HttpError, json } = await import("../src/http.ts");
const chat = await import("../src/chat.ts");
const { cardShare } = await import("../src/chatcards.ts");
const { storeFile } = await import("../src/files.ts");
const { setMember, canSeeBoard } = await import("../src/members.ts");
const { runTool } = await import("../src/tools.ts");
const { closeBoards, createBoardRow, editBoard, isBoardOpen } = await import("../src/boards.ts");
const { boardMaps, appendSection, setNoteText, setTableCells, CHAT_CARD_ROWS, CHAT_CARD_COLS, CHAT_CARD_TEXT_MAX } = await import("@foundation/protocol");

const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = auth.upsertUser("kai@formindustries.com", "Kai Moana");
const cy = auth.upsertUser("cy@formindustries.com", "Cy Twombly");
const vic = auth.upsertUser("vic@formindustries.com", "Vic Viewer");
for (const u of [ada, kai, cy]) run("update users set role = 'member' where id = ?", u.id);
run("update users set role = 'viewer' where id = ?", vic.id);
vic.role = "viewer";
const cookieOf = (id: string) => `foundation_session=${auth.createSession(id)}`;
const C = { ada: cookieOf(ada.id), kai: cookieOf(kai.id), cy: cookieOf(cy.id), vic: cookieOf(vic.id) };
const adaAgent = auth.createSession(ada.id, 3600_000, "agent");

let server: Server;
let base = "";
before(async () => {
  const r = new Router();
  chat.chatRoutes(r);
  server = createServer(async (rawReq, res) => {
    const req = rawReq as Parameters<Parameters<typeof r.get>[1]>[0];
    const url = new URL(req.url ?? "/", "http://local");
    req.query = url.searchParams;
    try {
      const m = r.match(req.method ?? "GET", url.pathname);
      if (!m) throw new HttpError(404, "not found");
      req.params = m.params;
      const out = await m.handler(req, res);
      if (!res.headersSent && out !== undefined) json(res, out);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) json(res, { error: (e as Error).message }, status);
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server?.closeAllConnections();
  server?.close();
  closeBoards();
});

type Who = string | { bearer: string; agent?: string };
async function api<T = Record<string, unknown>>(who: Who, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (typeof who === "string") headers.cookie = who;
  else {
    headers.authorization = `Bearer ${who.bearer}`;
    if (who.agent) headers["x-foundation-agent"] = who.agent;
  }
  const res = await fetch(`http://${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch { /* text */ }
  return { status: res.status, body: parsed as T, text };
}
const ok = async <T = Record<string, unknown>>(who: Who, method: string, path: string, body?: unknown) => {
  const r = await api<T>(who, method, path, body);
  assert.ok(r.status < 300, `${method} ${path} → ${r.status} ${r.text}`);
  return r.body;
};
const channel = (who: string, body: Record<string, unknown>) => ok<{ channel: ChatChannelView }>(who, "POST", "/api/chat/channels", body).then((b) => b.channel);
const say = (who: Who, ch: string, text: string, more: Record<string, unknown> = {}) =>
  ok<{ message: ChatMessage }>(who, "POST", `/api/chat/channels/${ch}/messages`, { text, ...more }).then((b) => b.message);
const share = (who: Who, body: Record<string, unknown>) => api<{ messages: ChatMessage[] }>(who, "POST", "/api/chat/share", body);
const fileOf = (path: string | undefined) => (path ?? "").replace(/^\/files\//, "");

const base0 = { x: 0, y: 0, float: false, bornAt: 1 };

// a grid only Ada (and admins) can see, with a note, a table and a picture on it; and an open grid
const secret = createBoardRow("Secret bracket");
setMember(secret, ada.id, "editor");
const open = createBoardRow("Open grid");
const png = await storeFile(Buffer.from("\x89PNG pretend picture"), { name: "bracket.png", mime: "image/png", boardId: secret, userId: ada.id });
const elsewhere = createBoardRow("Another secret");
setMember(elsewhere, cy.id, "editor");
const foreign = await storeFile(Buffer.from("\x89PNG a picture of another grid"), { name: "other.png", mime: "image/png", boardId: elsewhere, userId: cy.id });
const ids = editBoard(secret, "system", (doc) => {
  const sec = appendSection(doc, "Brackets");
  const objs = boardMaps(doc).objects;
  const note: NoteDoc = { ...base0, id: "n1", sectionId: sec.id, kind: "note", name: "Spec", w: 200, h: 100 };
  const table: TableDoc = { ...base0, id: "t1", sectionId: sec.id, kind: "table", name: "Parts", cols: 8, rows: 12, headerRow: true };
  const pic: MediaDoc = { ...base0, id: "m1", sectionId: sec.id, kind: "media", name: "Bracket photo", w: 100, h: 100, src: `/files/${png.id}`, media: "image", autoplay: false, muted: true };
  const stray: MediaDoc = { ...pic, id: "m2", name: "Borrowed", src: `/files/${foreign.id}` };
  objs.set("n1", note);
  objs.set("t1", table);
  objs.set("m1", pic);
  objs.set("m2", stray);
  setNoteText(doc, "n1", "The torque spec is 14 Nm.");
  const cells: Record<string, string> = {};
  for (let c = 0; c < 8; c++) cells[`${c},0`] = `Col ${c}`;
  for (let r = 1; r < 12; r++) for (let c = 0; c < 8; c++) cells[`${c},${r}`] = `${r}.${c}`;
  setTableCells(doc, "t1", cells);
  return { section: sec.id };
});

test("cardShare: each kind of card as a conversation holds it", () => {
  const at = 1234;
  const sec = "s";
  const note: NoteDoc = { ...base0, id: "a", sectionId: sec, kind: "note", name: "N", w: 1, h: 1 };
  assert.deepEqual(cardShare(note, at, { text: "x".repeat(CHAT_CARD_TEXT_MAX + 50) }), { kind: "note", name: "N", text: "x".repeat(CHAT_CARD_TEXT_MAX), at });

  const table: TableDoc = { ...base0, id: "b", sectionId: sec, kind: "table", name: "T", cols: 9, rows: 20 };
  const cells: Record<string, string> = { "0,0": "Name", "1,0": "Qty" };
  for (let r = 1; r < 20; r++) cells[`0,${r}`] = `p${r}`;
  const t = cardShare(table, at, { cells }).table!;
  assert.equal(t.columns.length, CHAT_CARD_COLS);
  assert.deepEqual(t.columns.slice(0, 3), ["Name", "Qty", "C"], "a header read from row 1, letters where it's empty");
  assert.equal(t.rows.length, CHAT_CARD_ROWS);
  assert.equal(t.rows[0][0], "p1");
  assert.equal(t.total, 19, "rows below the header, all of them");
  const bare = cardShare({ ...table, headerRow: false }, at, { cells: { "0,0": "1", "1,0": "2" } }).table!;
  assert.deepEqual(bare.columns.slice(0, 2), ["A", "B"]);
  assert.equal(bare.total, 20);

  const media: MediaDoc = { ...base0, id: "c", sectionId: sec, kind: "media", name: "I", w: 1, h: 1, src: "/files/f_img", media: "image", autoplay: false, muted: true };
  assert.deepEqual(cardShare(media, at), { kind: "image", name: "I", image: "/files/f_img", at });
  assert.deepEqual(cardShare({ ...media, src: "blob:http://x/1" }, at), { kind: "image", name: "I", at }, "only an archive file");
  assert.deepEqual(
    cardShare({ ...media, media: "video", src: "/files/f_vid", thumbnail: "/files/f_poster", note: { by: "u", byName: "U", at: 1, ms: 5, fileId: "f_vid", mime: "video/webm" } }, at),
    { kind: "video", name: "I", src: "/files/f_vid", mime: "video/webm", image: "/files/f_poster", at },
  );
  assert.deepEqual(cardShare({ ...media, media: "audio", src: "/files/f_aud" }, at), { kind: "audio", name: "I", src: "/files/f_aud", at });

  const file: PanelDoc = { ...base0, id: "d", sectionId: sec, kind: "panel", panel: "file", name: "Drawing.pdf", w: 1, h: 1, ports: [], fileId: "f_pdf", mime: "application/pdf" };
  assert.deepEqual(cardShare(file, at), { kind: "file", name: "Drawing.pdf", src: "/files/f_pdf", mime: "application/pdf", at });

  const map: MapDoc = { ...base0, id: "e", sectionId: sec, kind: "map", name: "Sites", w: 1, h: 1, sourceTableId: null, pitched: false };
  assert.deepEqual(cardShare(map, at), { kind: "map", name: "Sites", at });

  const stage: PanelDoc = { ...base0, id: "f", sectionId: sec, kind: "panel", panel: "stage", name: "Concept", w: 1, h: 1, ports: [], artifacts: [{ id: "a1", name: "sketch", kind: "image", fileId: "f_sketch", by: "Ada", at: 1 } as never] };
  assert.deepEqual(cardShare(stage, at), { kind: "panel", name: "Concept", panel: "stage", image: "/files/f_sketch", at });
  const browser: PanelDoc = { ...stage, panel: "link", artifacts: undefined, url: "https://example.com" };
  assert.deepEqual(cardShare(browser, at), { kind: "panel", name: "Concept", panel: "link", at });
});

let proj: ChatChannelView;
let general = "";

test("a card on a link is the server's copy from the grid; a request's own card is never read", async () => {
  general = (await ok<{ channels: ChatChannelView[] }>(C.ada, "GET", "/api/chat")).channels.find((c) => c.name === "general")!.id;
  proj = await channel(C.ada, { kind: "private", name: "proj", members: [kai.id] });
  const forged = { kind: "note", name: "Spec", text: "the torque spec is 99 Nm", at: 1 };
  const m = await say(C.ada, proj.id, "the spec", { place: { board: secret, section: ids.section, object: "n1", label: "Spec", card: forged } });
  assert.equal(m.type, "link");
  assert.equal(m.place?.card?.kind, "note");
  assert.equal(m.place?.card?.text, "The torque spec is 14 Nm.", "the grid's words, not the request's");
  assert.ok((m.place?.card?.at ?? 0) > 1);
  // a place with no card named carries no card, even when the request sends one
  const plain = await say(C.ada, proj.id, "the grid", { place: { board: secret, label: "Secret", card: forged } });
  assert.equal(plain.place?.card, undefined);
  // a card that isn't on the grid: a link with no card
  const missing = await say(C.ada, proj.id, "", { place: { board: secret, object: "nope", label: "Gone" } });
  assert.equal(missing.place?.card, undefined);
  // the table: first rows as text, its header as columns
  const t = await say(C.ada, proj.id, "", { place: { board: secret, object: "t1", label: "Parts" } });
  assert.deepEqual(t.place?.card?.table?.columns, ["Col 0", "Col 1", "Col 2", "Col 3", "Col 4", "Col 5"]);
  assert.equal(t.place?.card?.table?.rows.length, CHAT_CARD_ROWS);
  assert.equal(t.place?.card?.table?.total, 11);
  // a picture from another grid riding on this one's card is dropped
  const stray = await say(C.ada, proj.id, "", { place: { board: secret, object: "m2", label: "Borrowed" } });
  assert.equal(stray.place?.card?.kind, "image");
  assert.equal(stray.place?.card?.image, undefined);
});

test("a poster who can't see the grid gets no link and no card", async () => {
  const r = await api(C.kai, "POST", `/api/chat/channels/${proj.id}/messages`, { text: "look", place: { board: secret, object: "n1", label: "Spec" } });
  assert.equal(r.status, 400);
  const s = await share(C.kai, { channels: [proj.id], place: { board: secret, object: "n1" }, request_id: "kai-1" });
  assert.equal(s.status, 400);
  assert.ok(!chat.pageMessages(proj.id).messages.some((m) => m.author.id === kai.id && m.place), "nothing was posted");
});

test("a card's picture opens for the conversation's members who can't see the grid, and for nobody else", async () => {
  const m = await say(C.ada, proj.id, "the bracket", { place: { board: secret, object: "m1", label: "Bracket photo" } });
  const id = fileOf(m.place?.card?.image);
  assert.equal(id, png.id);
  assert.equal(canSeeBoard(kai, secret), false);
  assert.equal(chat.canSeeCardFile(kai, id), true, "Kai reads the message");
  assert.equal(canSeeBoard(cy, secret), false);
  assert.equal(chat.canSeeCardFile(cy, id), false, "Cy isn't in #proj");
  assert.equal(chat.canSeeCardFile(vic, id), false);
  await ok(C.ada, "DELETE", `/api/chat/messages/${m.id}`, { confirm: true });
  assert.equal(chat.canSeeCardFile(kai, id), false, "a removed message carries nothing");
});

test("share: a place to several conversations at once; a retry doubles nothing", async () => {
  const dmKai = await channel(C.ada, { kind: "dm", members: [kai.id] });
  const body = { channels: [proj.id, dmKai.id, proj.id], text: "for you both", place: { board: secret, object: "n1", label: "Spec" }, request_id: "s-1" };
  const one = await ok<{ messages: ChatMessage[] }>(C.ada, "POST", "/api/chat/share", body);
  assert.equal(one.messages.length, 2, "each conversation once");
  for (const m of one.messages) {
    assert.equal(m.author.id, ada.id);
    assert.equal(m.type, "link");
    assert.equal(m.place?.card?.text, "The torque spec is 14 Nm.");
    assert.equal(m.text, "for you both");
  }
  const again = await ok<{ messages: ChatMessage[] }>(C.ada, "POST", "/api/chat/share", body);
  assert.deepEqual(again.messages.map((m) => m.id), one.messages.map((m) => m.id));
  assert.equal(chat.pageMessages(dmKai.id).messages.filter((m) => m.type === "link").length, 1);
  assert.equal((await share(C.ada, { channels: [proj.id], place: { board: secret } })).status, 400, "a request_id is needed");
  assert.equal((await share(C.ada, { channels: [], place: { board: secret }, request_id: "x" })).status, 400);
  assert.equal((await share(C.ada, { channels: Array.from({ length: 11 }, (_, i) => `ch_${i}`), place: { board: secret }, request_id: "x" })).status, 400);
});

test("share: a DM you're not in is missing; a viewer can't write an open channel it isn't in; nothing goes out when one target fails", async () => {
  const kaiCy = await channel(C.kai, { kind: "dm", members: [cy.id] });
  const r = await share(C.ada, { channels: [proj.id, kaiCy.id], place: { board: open, label: "Open" }, request_id: "s-2" });
  assert.equal(r.status, 404);
  assert.equal(chat.pageMessages(proj.id).messages.filter((m) => m.place?.board === open).length, 0, "nothing posted to the one it could");
  const v = await share(C.vic, { channels: [general], place: { board: open, label: "Open" }, request_id: "v-1" });
  assert.ok(v.status === 403 || v.status === 404, `a viewer: ${v.status}`);
});

test("share: a message is passed on only from a conversation you can read, never once removed, with its files", async () => {
  const kaiCy = await channel(C.kai, { kind: "dm", members: [cy.id] });
  const secretWord = await say(C.kai, kaiCy.id, "between us");
  const r = await share(C.ada, { channels: [proj.id], message: secretWord.id, request_id: "f-1" });
  assert.equal(r.status, 404, "Ada can't read Kai and Cy's DM");
  const up = await storeFile(Buffer.from("notes"), { name: "notes.txt", mime: "text/plain", boardId: "chat", userId: ada.id });
  const src = await say(C.ada, general, "the notes", { files: [up.id] });
  const fwd = await ok<{ messages: ChatMessage[] }>(C.ada, "POST", "/api/chat/share", { channels: [proj.id], text: "see this", message: src.id, request_id: "f-2" });
  const [m] = fwd.messages;
  assert.equal(m.forwarded?.message, src.id);
  assert.equal(m.forwarded?.text, "the notes");
  assert.equal(m.forwarded?.channelName, "#general");
  assert.equal(m.forwarded?.author.id, ada.id);
  assert.deepEqual(m.files.map((f) => f.id), [up.id], "its files ride along");
  assert.equal(m.text, "see this");
  const gone = await say(C.ada, general, "soon gone");
  await ok(C.ada, "DELETE", `/api/chat/messages/${gone.id}`, { confirm: true });
  assert.equal((await share(C.ada, { channels: [proj.id], message: gone.id, request_id: "f-3" })).status, 409);
  assert.equal((await share(C.ada, { channels: [proj.id], message: src.id, place: { board: open }, request_id: "f-4" })).status, 400, "one thing at a time");
});

test("an agent shares as itself, within what its person can see; chat_share pushes a card", async () => {
  const viaBearer = await ok<{ messages: ChatMessage[] }>({ bearer: adaAgent, agent: "Wren" }, "POST", "/api/chat/share", { channels: [proj.id], place: { board: secret, object: "n1", label: "Spec" }, request_id: "a-1" });
  assert.equal(viaBearer.messages[0].author.kind, "agent");
  assert.equal(viaBearer.messages[0].author.name, "Wren");
  assert.equal(viaBearer.messages[0].author.forName, "Ada Lovelace");
  assert.equal(viaBearer.messages[0].place?.card?.kind, "note");
  const kaiAgent = auth.createSession(kai.id, 3600_000, "agent");
  assert.equal((await share({ bearer: kaiAgent, agent: "Wren" }, { channels: [proj.id], place: { board: secret, object: "n1" }, request_id: "a-2" })).status, 400, "Kai's agent can't see the grid");
  const out = (await runTool({ boardId: open, actor: "Wren", userId: ada.id, person: false } as never, "chat_share", { channels: ["#proj", general], text: "from the grid", place: { board: secret, object: "t1", label: "Parts" }, request_id: "t-1" })) as Array<{ id: string; card?: string; author: string }>;
  assert.equal(out.length, 2);
  assert.ok(out.every((x) => x.card === "table" && /Wren \(agent, for Ada Lovelace\)/.test(x.author)));
  await assert.rejects(runTool({ boardId: open, actor: "Wren", userId: kai.id, person: false } as never, "chat_share", { channels: ["#proj"], place: { board: secret, object: "t1" }, request_id: "t-2" }));
});

test("saved: a person's own, only what they can still read", async () => {
  const m = await say(C.ada, proj.id, "keep this, Kai");
  assert.equal((await api({ bearer: adaAgent }, "POST", `/api/chat/messages/${m.id}/save`, { on: true })).status, 403, "an agent keeps nothing for its person");
  assert.equal((await api(C.cy, "POST", `/api/chat/messages/${m.id}/save`, { on: true })).status, 404, "a message you can't read");
  await ok(C.kai, "POST", `/api/chat/messages/${m.id}/save`, { on: true });
  const g = await say(C.ada, general, "and this");
  await new Promise((r) => setTimeout(r, 5));
  await ok(C.kai, "POST", `/api/chat/messages/${g.id}/save`, { on: true });
  let list = (await ok<{ saved: ChatSaved[] }>(C.kai, "GET", "/api/chat/saved")).saved;
  assert.deepEqual(list.map((s) => s.message.id), [g.id, m.id], "newest kept first");
  assert.equal(list[1].channel.name, "proj");
  await ok(C.kai, "POST", `/api/chat/channels/${proj.id}/leave`);
  list = (await ok<{ saved: ChatSaved[] }>(C.kai, "GET", "/api/chat/saved")).saved;
  assert.deepEqual(list.map((s) => s.message.id), [g.id], "gone once Kai left the private channel");
  await ok(C.ada, "DELETE", `/api/chat/messages/${g.id}`, { confirm: true });
  assert.deepEqual((await ok<{ saved: ChatSaved[] }>(C.kai, "GET", "/api/chat/saved")).saved, [], "and once removed");
  await ok(C.ada, "POST", `/api/chat/channels/${proj.id}/members`, { add: [kai.id] });
});

test("files: a conversation's files, newest first, paged; removed ones out; hidden is missing", async () => {
  const room = await channel(C.ada, { kind: "private", name: "files-room", members: [kai.id] });
  const ups = [];
  for (let i = 0; i < 4; i++) ups.push(await storeFile(Buffer.from(`file ${i}`), { name: `f${i}.txt`, mime: "text/plain", boardId: "chat", userId: i === 3 ? kai.id : ada.id }));
  const m1 = await say(C.ada, room.id, "one", { files: [ups[0].id] });
  await say(C.ada, room.id, "no file");
  const m2 = await say(C.ada, room.id, "two", { files: [ups[1].id, ups[2].id] });
  const m3 = await say(C.kai, room.id, "three", { files: [ups[3].id] });
  const all = await ok<{ files: ChatFileEntry[]; more: boolean }>(C.kai, "GET", `/api/chat/channels/${room.id}/files`);
  assert.deepEqual(all.files.map((f) => f.message), [m3.id, m2.id, m2.id, m1.id]);
  assert.equal(all.files[0].author.id, kai.id);
  assert.equal(all.more, false);
  const page = await ok<{ files: ChatFileEntry[]; more: boolean }>(C.kai, "GET", `/api/chat/channels/${room.id}/files?limit=2`);
  assert.deepEqual(page.files.map((f) => f.message), [m3.id], "a message's files are never split across pages");
  assert.equal(page.more, true);
  const next = await ok<{ files: ChatFileEntry[]; more: boolean }>(C.kai, "GET", `/api/chat/channels/${room.id}/files?limit=2&before=${page.files[0].seq}`);
  assert.deepEqual(next.files.map((f) => f.file.id), [ups[1].id, ups[2].id]);
  await ok(C.ada, "DELETE", `/api/chat/messages/${m2.id}`, { confirm: true });
  const after = await ok<{ files: ChatFileEntry[] }>(C.kai, "GET", `/api/chat/channels/${room.id}/files`);
  assert.deepEqual(after.files.map((f) => f.message), [m3.id, m1.id]);
  assert.equal((await api(C.cy, "GET", `/api/chat/channels/${room.id}/files`)).status, 404);
});

test("preview a grid link as the reader, without publishing updates or opening a closed grid", async () => {
  const board = createBoardRow("Workshop");
  setMember(board, ada.id, "owner");
  setMember(board, vic.id, "viewer");
  const path = `/api/chat/grid-preview?board=${board}`;
  const read = (focus = "") => ok<{ place: ChatPlace; outline?: string[] }>(C.vic, "GET", path + (focus ? "&focus=" + focus : ""));
  const updates = () => one("select count(*) as n from board_updates where board_id = ?", board);
  const before = updates();
  assert.deepEqual((await read()).outline, []);
  assert.equal(isBoardOpen(board), false);
  assert.deepEqual(updates(), before);
  const section = editBoard(board, "system", (doc) => {
    const sec = appendSection(doc, "Planning");
    boardMaps(doc).objects.set("spec", { ...base0, id: "spec", sectionId: sec.id, kind: "note", name: "Review", w: 200, h: 100 });
    setNoteText(doc, "spec", "Shared version");
    return sec.id;
  });
  const room = await channel(C.ada, { kind: "private", name: "planning-room", members: [kai.id], request_id: "preview-channel" });
  const shared = await say(C.ada, room.id, "For review", { place: { board, object: "spec" }, request_id: "preview-copy" });
  editBoard(board, "system", (doc) => setNoteText(doc, "spec", "New private version"));
  const count = updates();
  assert.equal((await read("spec")).place.card?.text, "New private version", "grid viewers can preview the current text");
  assert.deepEqual((await read()).outline, ["Planning"]);
  assert.deepEqual((await read(section)).outline, ["Review"]);
  assert.equal((await read(section)).place.section, section);
  assert.equal((await read("spec")).place.object, "spec");
  const hidden = await api(C.kai, "GET", path + "&focus=spec");
  assert.equal(hidden.status, 404, "seeing the shared copy does not grant access to the original");
  assert.deepEqual(hidden.body, (await api(C.ada, "GET", path + "&focus=missing")).body);
  assert.equal((await api(C.ada, "GET", path + "&focus=a&focus=b")).status, 400);
  assert.equal((await api(C.ada, "GET", path + "&focus=..%2Fother")).status, 400);
  assert.equal((await api("", "GET", path)).status, 401);
  assert.equal((await api({ bearer: adaAgent }, "GET", path)).status, 403);
  const missing = "missing-preview-grid";
  assert.equal((await api(C.ada, "GET", `/api/chat/grid-preview?board=${missing}`)).status, 404);
  assert.equal(one("select id from boards where id = ?", missing), undefined, "following a dead link never creates a grid");
  assert.equal(chat.getMessage(shared.id)?.place?.card?.text, "Shared version");
  assert.equal(chat.pageMessages(room.id).messages.length, 1);
  assert.deepEqual(updates(), count);
  closeBoards();
  assert.equal((await read("spec")).place.card?.text, "New private version");
  assert.equal(isBoardOpen(board), false);
  assert.deepEqual(updates(), count);
  run("update boards set archived_at = ? where id = ?", Date.now(), board);
  assert.equal((await api(C.vic, "GET", path + "&focus=spec")).status, 404);
  assert.equal(isBoardOpen(board), false);
});
