/**
 * What arrives over the chat socket while a page of its channel is on its way (src/chat/model.ts). The page was read
 * before it, so putting the page in place must not undo it: a message said meanwhile stays, an edit made meanwhile
 * wins over the page's older copy, and nothing is joined to the page with a hole between them.
 *
 * The store itself runs here, against a scripted server: a page is read when it is asked for and answered when the
 * test lets it go.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import type { ChatEvent, ChatMessage, ChatPage } from "@foundation/protocol";
import { loadNext } from "./loadHook.ts";

const hooks = registerHooks({
  load(url, ctx, next) {
    const r = loadNext(url, ctx, next);
    // Vite's own: nothing is set in this build
    return url.includes("/client/src/") && r.source ? { ...r, source: String(r.source).replaceAll("import.meta.env", "({})") } : r;
  },
});

const channel = (id: string) => ({ id, kind: "open", name: id, lastSeq: 0, memberCount: 2, me: { readSeq: 0, mentions: 0 }, unread: 0 });
const msg = (ch: string, seq: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id: `${ch}_${seq}`, channel: ch, seq, author: { kind: "person", id: "u_kai", name: "Kai Moreno" }, type: "text", text: `said ${seq}`, root: null, createdAt: seq * 1000, editedAt: null, deletedAt: null, files: [], reactions: [], replyCount: 0, lastReplyAt: null, pinned: false, mentions: [], ...extra });

/** the next page of messages asked for: `answer` lets it go */
let asked: { url: URL; answer: (page: ChatPage) => void }[] = [];
let channels: string[] = [];
let socket: { onmessage?: (e: { data: string }) => void; readyState: number };
class FakeSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  readyState = 1;
  onmessage?: (e: { data: string }) => void;
  constructor() {
    socket = this;
  }
  send() {}
  close() {}
}
const kept = new Map<string, string>();
const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
const page = Object.assign(new EventTarget(), { location: new URL("http://localhost:1430/"), localStorage: storage });
for (const [name, value] of Object.entries({
  window: page,
  location: page.location,
  localStorage: storage,
  WebSocket: FakeSocket,
  fetch: async (input: string) => {
    const url = new URL(input, "http://localhost:1430");
    if (url.pathname.endsWith("/messages")) return Response.json(await new Promise<ChatPage>((answer) => asked.push({ url, answer })));
    if (url.pathname === "/api/chat") return Response.json({ channels: channels.map(channel), people: [], agents: [], online: [] });
    return Response.json({});
  },
}))
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

const m = await import("../src/chat/model.ts");
hooks.deregister();
const settled = () => new Promise((ok) => setTimeout(ok, 5));

channels = ["open", "edit", "far", "gap", "newest", "foot", "around", "missed", "first", "thread", "long", "twice"];
m.startChat({ id: "u_ada", name: "Ada Lovelace" });
while (!socket!) await settled();
let rev = 0;
const hear = (ev: Record<string, unknown>, skip = 0) => socket.onmessage!({ data: JSON.stringify({ ...ev, rev: (rev += 1 + skip) } as unknown as ChatEvent) });
hear({ t: "hello", you: "u_ada" });
await settled();
after(() => m.signOutOfChat());

const said = (x: ChatMessage, skip = 0) => hear({ t: "message", message: x }, skip);
const edited = (x: ChatMessage) => hear({ t: "message-changed", message: x });
const nextPage = async () => {
  while (!asked.length) await settled();
  return asked.shift()!;
};
const held = (ch: string) => m.getChat().timelines[ch];
const seqs = (ch: string) => held(ch).messages.map((x) => x.seq);
/** a channel with this page in it */
async function holding(ch: string, p: ChatPage, load: () => Promise<unknown> = () => m.loadChannel(ch)) {
  const done = load();
  (await nextPage()).answer(p);
  await done;
}

test("a message said while a channel's first page is on its way stays, once", async () => {
  const done = m.loadChannel("open");
  const first = await nextPage();
  said(msg("open", 3));
  said(msg("open", 4));
  // the server had 3 by the time it read the page, and not 4
  first.answer({ messages: [msg("open", 1), msg("open", 2), msg("open", 3)], before: true, after: false });
  await done;
  assert.deepEqual(seqs("open"), [1, 2, 3, 4]);
  assert.deepEqual({ before: held("open").before, after: held("open").after, loading: held("open").loading }, { before: true, after: false, loading: false });
});

test("an edit made while the page is on its way wins over the page's older copy", async () => {
  const done = m.loadChannel("edit");
  const first = await nextPage();
  edited(msg("edit", 2, { text: "corrected" }));
  first.answer({ messages: [msg("edit", 1), msg("edit", 2)], before: false, after: false });
  await done;
  assert.deepEqual(held("edit").messages.map((x) => x.text), ["said 1", "corrected"]);
});

test("a change to a message older than the page is left for its own page", async () => {
  const done = m.loadChannel("far");
  const first = await nextPage();
  edited(msg("far", 4, { text: "corrected" }));
  first.answer({ messages: [msg("far", 10), msg("far", 11)], before: true, after: false });
  await done;
  // put in, 4 would be the first held: scrolling up asks before it, and 5 to 9 would never come
  assert.deepEqual(seqs("far"), [10, 11]);
});

test("a forced reload keeps what landed during it and nothing held from before", async () => {
  await holding("gap", { messages: [msg("gap", 1), msg("gap", 2)], before: false, after: false });
  const done = m.loadChannel("gap", true);
  const again = await nextPage();
  said(msg("gap", 62));
  again.answer({ messages: [msg("gap", 60), msg("gap", 61)], before: true, after: false });
  await done;
  assert.deepEqual(seqs("gap"), [60, 61, 62], "1 and 2 are not joined to it with 3 to 59 missing");
  assert.equal(held("gap").before, true);
});

test("jumping to the newest from a page around an old message keeps what is said meanwhile", async () => {
  await holding("newest", { messages: [msg("newest", 5)], before: true, after: true }, () => m.loadAround("newest", 5));
  const done = m.loadChannel("newest", true);
  const newest = await nextPage();
  said(msg("newest", 42));
  newest.answer({ messages: [msg("newest", 40), msg("newest", 41)], before: true, after: false });
  await done;
  assert.deepEqual(seqs("newest"), [40, 41, 42]);
});

test("reading on to the foot keeps what is said while the last page is on its way", async () => {
  await holding("foot", { messages: [msg("foot", 5)], before: true, after: true }, () => m.loadAround("foot", 5));
  let done = m.loadNewer("foot");
  let more = await nextPage();
  said(msg("foot", 9));
  more.answer({ messages: [msg("foot", 6)], before: true, after: true });
  await done;
  assert.deepEqual(seqs("foot"), [5, 6], "not the foot yet: 7 and 8 are between");
  done = m.loadNewer("foot");
  more = await nextPage();
  said(msg("foot", 10));
  more.answer({ messages: [msg("foot", 7), msg("foot", 8), msg("foot", 9)], before: true, after: false });
  await done;
  assert.deepEqual(seqs("foot"), [5, 6, 7, 8, 9, 10]);
});

test("a page around a message takes what is said meanwhile only when it reaches the newest", async () => {
  let done = m.loadAround("around", 5);
  let round = await nextPage();
  said(msg("around", 90));
  round.answer({ messages: [msg("around", 4), msg("around", 5)], before: true, after: true });
  await done;
  assert.deepEqual(seqs("around"), [4, 5]);
  done = m.loadAround("around", 89);
  round = await nextPage();
  said(msg("around", 91));
  round.answer({ messages: [msg("around", 88), msg("around", 89), msg("around", 90)], before: true, after: false });
  await done;
  assert.deepEqual(seqs("around"), [88, 89, 90, 91]);
});

test("a first page that answers after a catch-up doesn't undo what the catch-up brought", async () => {
  m.setOpen("missed", null);
  const done = m.loadChannel("missed");
  const first = await nextPage();
  said(msg("missed", 3), 1); // an event was skipped: 2 was missed
  const since = await nextPage();
  assert.ok(since.url.searchParams.has("since"));
  since.answer({ messages: [msg("missed", 2), msg("missed", 3)], before: false, after: false });
  await settled();
  first.answer({ messages: [msg("missed", 1)], before: false, after: false });
  await done;
  m.setOpen(null, null);
  assert.deepEqual(seqs("missed"), [1, 2, 3]);
});

test("the first message of an empty channel, said while its page is on its way, stays; a reply is its thread's, not the page's", async () => {
  const done = m.loadChannel("first");
  const empty = await nextPage();
  said(msg("first", 1));
  said(msg("first", 2, { root: "first_1" }));
  empty.answer({ messages: [], before: false, after: false });
  await done;
  assert.deepEqual(seqs("first"), [1]);
});

/** a thread opened from its channel, and the page of it that was asked for */
async function openingThread(ch: string, force = false) {
  const done = m.loadThread(ch, `${ch}_1`, force);
  const p = await nextPage();
  assert.equal(p.url.searchParams.get("root"), `${ch}_1`);
  return { done, answer: p.answer };
}
const reply = (ch: string, seq: number, extra: Partial<ChatMessage> = {}) => msg(ch, seq, { root: `${ch}_1`, ...extra });
const thread = (ch: string) => m.getChat().threads[`${ch}_1`];

test("what lands while a thread's page is on its way wins over the page: an edit, a removal, a new reply and its count", async () => {
  const t = await openingThread("thread");
  edited(reply("thread", 2, { text: "corrected" }));
  edited(reply("thread", 3, { text: "", deletedAt: 9_000 }));
  edited(msg("thread", 1, { text: "the first, corrected", replyCount: 2, lastReplyAt: 3_000 }));
  said(reply("thread", 4));
  t.answer({ messages: [msg("thread", 1, { replyCount: 2, lastReplyAt: 3_000 }), reply("thread", 2), reply("thread", 3)], before: false, after: false });
  await t.done;
  assert.deepEqual(thread("thread").replies.map((x) => [x.seq, x.text, x.deletedAt]), [[2, "corrected", null], [3, "", 9_000], [4, "said 4", null]]);
  assert.equal(thread("thread").root?.text, "the first, corrected");
  assert.equal(thread("thread").root?.replyCount, 3, "counted once");
  assert.equal(thread("thread").loading, false);
});

test("a change to a reply older than a long thread's page is not put in with a hole after it", async () => {
  const t = await openingThread("long");
  edited(reply("long", 2, { text: "corrected" }));
  t.answer({ messages: [msg("long", 1), reply("long", 300), reply("long", 301)], before: true, after: false });
  await t.done;
  assert.deepEqual(thread("long").replies.map((x) => x.seq), [300, 301]);
});

test("a thread's page that answers after a later one doesn't undo it", async () => {
  const slow = await openingThread("twice");
  const later = await openingThread("twice", true);
  later.answer({ messages: [msg("twice", 1, { text: "newer" }), reply("twice", 2, { text: "newer" }), reply("twice", 3)], before: false, after: false });
  await later.done;
  slow.answer({ messages: [msg("twice", 1), reply("twice", 2)], before: false, after: false });
  await slow.done;
  assert.deepEqual(thread("twice").replies.map((x) => x.text), ["newer", "said 3"]);
  assert.equal(thread("twice").root?.text, "newer");
});
