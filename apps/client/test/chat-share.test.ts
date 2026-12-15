/**
 * ChatForm's third pass, the pure parts (2026-12-12; src/chat/logic.ts, serverLogic.ts):
 *  - whom a share can go to: mine and open channels, recent first, never archived and never a portal;
 *  - what a message dragged back onto a grid becomes: a picture card, a note with its name, or a note with who said it;
 *  - on a chat server of its own, sharing, Saved and a conversation's Files only when it says so.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChatChannelView, ChatMessage } from "@foundation/protocol";
import { draggedOf, landingOf, shareTargets } from "../src/chat/logic.ts";
import { chatCan } from "../src/chat/serverLogic.ts";

const view = (id: string, kind: ChatChannelView["kind"], name: string, extra: Partial<ChatChannelView> = {}, member = true): ChatChannelView => ({
  id, kind, name, topic: "", purpose: "", createdBy: "u_me", createdAt: 0, archivedAt: null, lastSeq: 1, lastPostAt: 0, memberCount: 2, unread: 0,
  me: member ? { channel: id, readSeq: 1, mentions: 0, notify: "all", starred: false, joinedAt: 0 } : null, ...extra,
});

test("a share goes to my conversations and open channels, recent first; never an archived one, a portal or a private one I'm not in", () => {
  const list = [
    view("a", "open", "general", { lastPostAt: 10 }),
    view("b", "open", "print-farm", { lastPostAt: 30 }),
    view("c", "open", "random", { lastPostAt: 50 }, false),
    view("d", "private", "secret", { lastPostAt: 60 }, false),
    view("e", "open", "old", { lastPostAt: 70, archivedAt: 5 }),
    view("f", "portal", "WhatsApp: Mei", { lastPostAt: 80 }),
    view("g", "dm", "", { lastPostAt: 20, members: [{ kind: "person", id: "u_me", name: "Me" }, { kind: "person", id: "u_kai", name: "Kai Moreno" }] }),
  ];
  assert.deepEqual(shareTargets(list, "u_me", "").map((c) => c.id), ["b", "g", "a", "c"]);
  assert.deepEqual(shareTargets(list, "u_me", "kai").map((c) => c.id), ["g"]);
  assert.deepEqual(shareTargets(list, "u_me", "print").map((c) => c.id), ["b"]);
});

const msg = (extra: Partial<ChatMessage>): ChatMessage => ({
  id: "m1", channel: "ch", seq: 3, author: { kind: "person", id: "u_ada", name: "Ada" }, type: "text", text: "", root: null, createdAt: Date.UTC(2026, 11, 12, 9), editedAt: null, deletedAt: null, files: [], reactions: [], replyCount: 0, lastReplyAt: null, pinned: false, mentions: [], ...extra,
});

test("a picture card's copy lands as a picture card of the same archive file", () => {
  const m = msg({ type: "link", place: { board: "b", label: "render", object: "o", card: { kind: "image", name: "render.png", image: "/files/f_1", at: 1 } } });
  assert.deepEqual(landingOf(draggedOf(m)), { kind: "picture", src: "/files/f_1", name: "render.png" });
});

test("a note's copy lands as a note with its words and its name", () => {
  const m = msg({ type: "link", text: "for you", place: { board: "b", label: "Plan", object: "o", card: { kind: "note", name: "Plan", text: "# Rev C\n- thicker lip", at: 1 } } });
  assert.deepEqual(landingOf(draggedOf(m)), { kind: "note", name: "Plan", text: "# Rev C\n- thicker lip" });
});

test("anything else is a note with who said it, and where its card is", () => {
  const m = msg({ type: "link", text: "the queue", place: { board: "b", boardName: "Fan shroud", label: "Print queue", object: "o", card: { kind: "table", name: "Print queue", table: { columns: ["A"], rows: [["1"]], total: 1 }, at: 1 } } });
  const l = landingOf(draggedOf(m));
  assert.equal(l.kind, "message");
  assert.match(l.kind === "message" ? l.body : "", /^\*\*Ada · .+\*\*\n\nthe queue\n\n📍 Print queue · on Fan shroud$/);
});

test("a forwarded message carries who said it first, and its card copy lands as that card", () => {
  const plain = msg({ text: "see this", forwarded: { message: "m0", channel: "c0", channelName: "#print-farm", author: { kind: "person", id: "u_kai", name: "Kai" }, text: "Spool low\nOrder more", createdAt: 1 } });
  const l = landingOf(draggedOf(plain));
  assert.equal(l.kind, "message");
  assert.match(l.kind === "message" ? l.body : "", /> Forwarded from #print-farm · Kai\n>\n> Spool low\n> Order more/);
  const withNote = msg({ forwarded: { message: "m0", channel: "c0", channelName: "#x", author: { kind: "person", id: "u_kai", name: "Kai" }, text: "", createdAt: 1, place: { board: "b", label: "N", object: "o", card: { kind: "note", name: "N", text: "words", at: 1 } } } });
  assert.deepEqual(landingOf(draggedOf(withNote)), { kind: "note", name: "N", text: "words" });
});

test("a copy that isn't an archive picture, or a note with no words, stays a message", () => {
  const web = msg({ type: "link", place: { board: "b", label: "x", object: "o", card: { kind: "image", name: "x", image: "https://example.com/x.png", at: 1 } } });
  assert.equal(landingOf(draggedOf(web)).kind, "message");
  const empty = msg({ type: "link", place: { board: "b", label: "x", object: "o", card: { kind: "note", name: "x", text: "  ", at: 1 } } });
  assert.equal(landingOf(draggedOf(empty)).kind, "message");
});

test("sharing, Saved and a conversation's Files: Foundation's always; a chat server's only when it says so", () => {
  for (const f of ["share", "saved", "files-list"] as const) {
    assert.equal(chatCan(false, null, f), true);
    assert.equal(chatCan(true, null, f), false);
    assert.equal(chatCan(true, ["files", "pins"], f), false);
    assert.equal(chatCan(true, ["exact", "write"], f), false);
    assert.equal(chatCan(true, [f], f), true);
  }
  // agent accounts ride on "agents": Foundation's own only
  assert.equal(chatCan(true, ["agents"], "agents"), false);
});
