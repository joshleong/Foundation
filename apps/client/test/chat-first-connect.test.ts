/**
 * What is said between a window's first page and its first connection to the chat socket (src/chat/model.ts). No event
 * brings it, so the first hello asks for it: the list again, and what changed in every conversation and thread held.
 * The store itself runs here, against a scripted server whose messages are read when a page is asked for.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import type { ChatMessage, ChatPage } from "@foundation/protocol";
import { loadNext } from "./loadHook.ts";

const hooks = registerHooks({
  load(url, ctx, next) {
    const r = loadNext(url, ctx, next);
    // Vite's own: nothing is set in this build
    return url.includes("/client/src/") && r.source ? { ...r, source: String(r.source).replaceAll("import.meta.env", "({})") } : r;
  },
});

/** the server: what is said, and when it was said or changed */
const said: Record<string, (ChatMessage & { at: number })[]> = { open: [], card: [], elsewhere: [] };
const put = (ch: string, seq: number, extra: Partial<ChatMessage> = {}) => {
  const x = { id: `${ch}_${seq}`, channel: ch, seq, author: { kind: "person", id: "u_kai", name: "Kai Moreno" }, type: "text", text: `said ${seq}`, root: null, createdAt: Date.now(), editedAt: null, deletedAt: null, files: [], reactions: [], replyCount: 0, lastReplyAt: null, pinned: false, mentions: [], at: Date.now(), ...extra } as ChatMessage & { at: number };
  said[ch] = [...said[ch].filter((y) => y.seq !== seq), x].sort((a, b) => a.seq - b.seq);
};
const channel = (id: string) => ({ id, kind: "open", name: id, lastSeq: said[id].at(-1)?.seq ?? 0, memberCount: 2, me: { readSeq: 0, mentions: 0 }, unread: 0 });
function read(url: URL): ChatPage {
  const all = said[url.pathname.split("/")[4]];
  const root = url.searchParams.get("root"), since = url.searchParams.get("since");
  const messages = root ? all.filter((x) => x.id === root || x.root === root) : all.filter((x) => !x.root && (since === null || x.at > Number(since)));
  return { messages, before: false, after: false };
}

let asked: URL[] = [];
/** run as the next ask for one channel is answered: what lands while that answer is on its way */
let whileAsked: (() => void) | null = null;
let sockets: FakeSocket[] = [];
class FakeSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  readyState = 1;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor() {
    sockets.push(this);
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
    if (url.pathname.startsWith("/api/chat")) asked.push(url);
    if (url.pathname.endsWith("/messages")) return Response.json(read(url));
    if (url.pathname === "/api/chat") return Response.json({ channels: Object.keys(said).map(channel), people: [], agents: [], online: [] });
    const one = url.pathname.match(/^\/api\/chat\/channels\/(\w+)$/)?.[1];
    if (one) {
      const answer = Response.json({ channel: channel(one) });
      whileAsked?.();
      whileAsked = null;
      return answer;
    }
    return Response.json({});
  },
}))
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

const m = await import("../src/chat/model.ts");
hooks.deregister();
const settled = () => new Promise((ok) => setTimeout(ok, 5));
const until = async (ok: () => unknown, what: string) => {
  for (let i = 0; i < 200; i++) if (ok()) return;
    else await settled();
  assert.fail(`timed out: ${what}`);
};
const seqs = (ch: string) => m.getChat().timelines[ch]?.messages.map((x) => x.seq);
after(() => m.signOutOfChat());

test("what is said after the first page is read and before the first connection is asked for on its hello", async () => {
  put("open", 1);
  put("open", 2, { replyCount: 1 });
  put("open", 3, { root: "open_2" });
  put("card", 1);
  // all of that is old: a server that only told "since" would leave it out
  for (const ch of Object.values(said)) for (const x of ch) x.at -= 60_000;
  m.setOpen("open", "open_2");
  m.startChat({ id: "u_ada", name: "Ada Lovelace" });
  await until(() => m.getChat().loaded && sockets.length, "the list, and a socket on its way");
  // ChatForm's own conversation with its thread, and a chat card on the grid
  await Promise.all([m.loadChannel("open"), m.loadThread("open", "open_2"), m.loadChannel("card")]);
  assert.deepEqual([seqs("open"), seqs("card")], [[1, 2], [1]]);

  put("open", 1, { text: "corrected" });
  put("open", 4);
  put("open", 5, { root: "open_2" });
  put("card", 2);
  put("elsewhere", 1);
  asked = [];
  sockets[0].onmessage!({ data: JSON.stringify({ t: "hello", you: "u_ada", rev: 0 }) });
  await until(() => seqs("open")?.length === 3 && seqs("card")?.length === 2 && m.getChat().threads.open_2?.replies.length === 2, "what was missed");
  assert.deepEqual(seqs("open"), [1, 2, 4]);
  assert.equal(m.getChat().timelines.open.messages[0].text, "corrected");
  assert.deepEqual(m.getChat().threads.open_2.replies.map((x) => x.seq), [3, 5]);
  assert.equal(m.getChat().channels.elsewhere.lastSeq, 1, "and the list says a conversation nobody opened has something new");
  assert.equal(m.getChat().timelines.open.loading, false);
  assert.equal(m.getChat().timelines.card.loading, false);
  assert.ok(asked.length <= 4, `one list, one ask a conversation, one a thread: ${asked.map(String).join(" ")}`);
});

test("a reconnect still lets go of what isn't open, and asks from before the drop", async () => {
  asked = [];
  sockets[0].onclose!();
  put("open", 6);
  await until(() => sockets.length === 2, "another socket");
  sockets[1].onmessage!({ data: JSON.stringify({ t: "hello", you: "u_ada", rev: 0 }) });
  await until(() => seqs("open")?.length === 4, "what was said during the drop");
  assert.equal(seqs("card"), undefined);
});

test("a message that lands while its channel is being asked about still counts as waiting", async () => {
  const was = m.getChat().channels.elsewhere.lastSeq;
  whileAsked = () => {
    put("elsewhere", was + 1);
    const { at, ...message } = said.elsewhere.at(-1)!;
    sockets[1].onmessage!({ data: JSON.stringify({ t: "message", rev: 1, message }) });
  };
  asked = [];
  await m.refreshChannel("elsewhere");
  assert.equal(m.getChat().channels.elsewhere.lastSeq, was + 1);
  assert.equal(m.getChat().channels.elsewhere.unread, was + 1);
  assert.equal(asked.length, 2, "asked once more, and no more than that");
});
