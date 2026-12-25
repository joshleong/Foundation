// The phone page's rules (src/phone/words.js) and its service worker, in node: node --test apps/chatserver/tests/phone.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as W from "../src/phone/words.js";

const here = (path) => new URL(path, import.meta.url);
const said = (parts) => parts.map((p) => (typeof p === "string" ? p : p.in ? said(p.in) : p.s)).join("");

test("an address is one of the page's own places, or the list", () => {
  assert.deepEqual(W.placeOf("/m"), { view: "list" });
  assert.deepEqual(W.placeOf("/m/c/general"), { view: "talk", channel: "general" });
  assert.deepEqual(W.placeOf("/m/c/ch_9/12"), { view: "talk", channel: "ch_9", seq: 12 });
  assert.deepEqual(W.placeOf("/m/c/ch_9/t/m_1"), { view: "talk", channel: "ch_9", root: "m_1" });
  assert.deepEqual(W.placeOf("/m/settings"), { view: "settings" });
  for (const no of ["/", "/mm/c/a", "/m/c/..", "/m/c/a/0", "/m/c/a/01", "/m/c/a/1x", "/m/c/a/t/", "/m/c/a%2f", "/m/settings/x", `/m/c/${"a".repeat(81)}`]) assert.deepEqual(W.placeOf(no), { view: "list" }, no);
  assert.deepEqual(W.placeOf(W.talkPath("general", "m_1")), { view: "talk", channel: "general", root: "m_1" });
});

test("words become marks and checked addresses, never anything else", () => {
  assert.deepEqual(W.inline("a **bold** *lean* _too_ ~~gone~~ `x < y`"), ["a ", { t: "strong", in: ["bold"] }, " ", { t: "em", in: ["lean"] }, " ", { t: "em", in: ["too"] }, " ", { t: "s", in: ["gone"] }, " ", { t: "code", s: "x < y" }]);
  assert.deepEqual(W.inline("snake_case_name and 2*3*4"), ["snake_case_name and 2", { t: "em", in: ["3"] }, "4"]);
  const [, url] = W.inline("see https://a.example/x_(y)?q=1).");
  assert.equal(url.url, "https://a.example/x_(y)?q=1");
  assert.equal(said(W.inline("see https://a.example/b.")), "see a.example/b.");
  assert.deepEqual(W.inline("[here](https://a.example/x)"), [{ t: "link", url: "https://a.example/x", in: ["here"] }]);
  for (const s of ["[x](javascript:alert(1))", "[x](data:text/html,1)", "<img src=x onerror=alert(1)>", "a@b.co", "x#y"]) assert.deepEqual(W.inline(s), [s]);
  assert.deepEqual(W.inline("hi @Ada.Lovelace. (@bob) #general"), ["hi ", { t: "mention", handle: "ada.lovelace", s: "@Ada.Lovelace" }, ". (", { t: "mention", handle: "bob", s: "@bob" }, ") ", { t: "channel", name: "general", s: "#general" }]);
  // a wall of marks is read in a moment
  const began = Date.now();
  W.blocks("**a".repeat(7000));
  W.blocks("_@#*~`[h".repeat(2500));
  assert.ok(Date.now() - began < 1500, `${Date.now() - began} ms`);
});

test("lines become paragraphs, lists, quotes and code", () => {
  const b = W.blocks("# Plan\nfirst\nsecond\n\n- one\n- two\n3. three\n> said\n```js\nlet a = '**b**';\n```\nafter");
  assert.deepEqual(b.map((x) => x.t), ["h", "p", "ul", "ol", "quote", "pre", "p"]);
  assert.equal(b[1].lines.length, 2);
  assert.equal(b[3].from, 3);
  assert.equal(b[5].s, "let a = '**b**';");
  assert.deepEqual(W.blocks(""), []);
});

test("a conversation has its days, what is new, and runs of one person's messages", () => {
  const day = 86_400_000, at = new Date(2026, 11, 24, 12).getTime();
  const m = (seq, who, createdAt, more) => ({ id: `m${seq}`, seq, type: "text", author: { id: who }, createdAt, ...more });
  const list = [m(1, "ada", at - day), m(2, "ada", at), m(3, "ada", at + 60_000), m(4, "bob", at + 70_000), m(5, "bob", at + 80_000), m(6, "bob", at + 10 * 60_000)];
  const out = W.layout(list, { read: 3, me: "ada", now: at + day / 4, pending: [{ id: "p" }] });
  assert.deepEqual(out.map((x) => (x.kind === "message" ? `${x.m.seq}${x.continued ? "+" : ""}` : x.kind === "day" ? x.label : x.kind)), ["Yesterday", "1", "Today", "2", "3+", "new", "4", "5+", "6", "pending"]);
  assert.ok(!W.layout(list, { read: null }).some((x) => x.kind === "new"));
  assert.ok(!W.layout([m(9, "ada", at)], { read: 3, me: "ada" }).some((x) => x.kind === "new"), "my own words are not new to me");
  assert.deepEqual(W.merge(list, [{ ...list[2], text: "edited" }, m(7, "ada", at + day)]).map((x) => x.text ?? x.seq), [1, 2, "edited", 4, 5, 6, 7]);
});

test("an @ asks for people, and a pick replaces it", () => {
  const people = [{ id: "1", name: "Ada Lovelace" }, { id: "2", name: "Bob Stone" }, { id: "3", name: "Mada K" }];
  assert.equal(W.asking("mail a@b", 8), null);
  assert.deepEqual(W.asking("hi @ad", 6), { query: "ad", start: 3 });
  assert.deepEqual(W.matching("ad", people, "9").map((x) => x.handle), ["ada.lovelace", "mada.k"]);
  assert.deepEqual(W.matching("cha", people, "9").map((x) => x.handle), ["channel"]);
  assert.ok(!W.matching("", people, "1").some((x) => x.handle === "ada.lovelace"), "not oneself");
  assert.deepEqual(W.complete("hi @ad there", { start: 3 }, 6, "ada.lovelace"), { text: "hi @ada.lovelace there", caret: 17 });
  assert.equal(W.firstEmoji("ok 👩‍👩‍👧 x"), "👩‍👩‍👧");
  assert.equal(W.firstEmoji("🇳🇿"), "🇳🇿");
  assert.equal(W.firstEmoji("12 words"), null);
});

test("what waits for me is told from what is only new", () => {
  assert.deepEqual(W.waiting({ kind: "dm", me: { mentions: 0 }, unread: 2 }), { n: 2, mine: true });
  assert.deepEqual(W.waiting({ kind: "open", me: { mentions: 1 }, unread: 9 }), { n: 1, mine: true });
  assert.deepEqual(W.waiting({ kind: "open", me: { mentions: 0 }, unread: 9 }), { n: 9, mine: false });
  assert.equal(W.titleOf({ kind: "dm", name: "", members: [{ id: "1", name: "Ada" }, { id: "2", name: "Bob" }] }, "1"), "Bob");
  assert.equal(W.titleOf({ kind: "open", name: "general" }), "#general");
});

test("a photo too large for the server is made smaller; a moving picture is left alone", () => {
  const max = 4 * 1024 * 1024;
  assert.deepEqual(W.smaller({ type: "image/jpeg", size: max * 2, w: 4032, h: 3024 }, max), { w: 2048, h: 1536 });
  assert.deepEqual(W.smaller({ type: "image/heic", size: 10, w: 100, h: 50 }, max), { w: 100, h: 50 });
  assert.equal(W.smaller({ type: "image/png", size: 10, w: 100, h: 50 }, max), null);
  assert.equal(W.smaller({ type: "image/gif", size: max * 2, w: 4000, h: 50 }, max), null);
});

// ---------- held alike with the app's own copies ----------

// the app's files: in this checkout, or where another branch has them (APP_PUBLIC, APP_CHAT: folders ending in /)
const theirs = (env, folder, name) => {
  const at = process.env[env] ? new URL(name, new URL(`file:///${process.env[env].replaceAll("\\", "/")}`)) : here(`../../client/${folder}${name}`);
  return existsSync(at) ? at : null;
};

const workerOf = (source, { waiting, trying = false, signedOut, up = [], windows = [] }) => {
  const on = {}, shown = [], opened = [];
  const self = {
    location: { origin: "https://chat.example" },
    addEventListener: (t, f) => (on[t] = f),
    skipWaiting() {},
    registration: { showNotification: async (title, o) => void shown.push({ title, ...o }), getNotifications: async () => up.map((tag) => ({ tag })) },
    clients: { claim: async () => {}, matchAll: async () => windows, openWindow: async (url) => void opened.push(url) },
  };
  const fetch = async () => {
    if (!waiting && !signedOut) throw new Error("no network");
    return { ok: !signedOut, json: async () => ({ notes: waiting, trying }) };
  };
  vm.runInNewContext(source, { self, fetch, URL, Set, Array });
  const fire = async (t, e = {}) => {
    let done;
    on[t]({ ...e, waitUntil: (p) => (done = p) });
    await done;
  };
  return { on, shown, opened, fire };
};
const mine = readFileSync(here("../src/phone/sw.js"), "utf8").replaceAll("\r\n", "\n");

test("the service worker is the app's, but for where this page is", (t) => {
  const at = theirs("APP_PUBLIC", "public/", "sw.js");
  if (!at) return t.skip("apps/client/public/sw.js isn't in this checkout yet");
  const app = readFileSync(at, "utf8").replaceAll("\r\n", "\n");
  const moved = app.replaceAll('"/#/chat"', '"/m"').replace('new URL(c.url).pathname === "/"', "/^\\/m(\\/|$)/.test(new URL(c.url).pathname)");
  assert.equal(mine, moved);
});

test("woken, it always shows something, keeps nothing and answers no request", async () => {
  const note = { id: "m1", title: "Ada wrote to you", body: "hi", url: "https://chat.example/m/c/d/4", why: "direct", at: 5 };
  const call = { ...note, id: "m2", why: "huddle", url: "https://chat.example/grid/huddle/b/p" };
  for (const [state, titles] of [[{}, ["ChatForm"]], [{ signedOut: true }, ["ChatForm"]], [{ waiting: [] }, ["ChatForm"]], [{ waiting: [], trying: true }, ["Foundation can reach you here"]], [{ waiting: [call, note] }, [note.title, note.title]], [{ waiting: [note], up: ["chatform:m1"] }, [note.title]]]) {
    const w = workerOf(mine, state);
    assert.deepEqual(Object.keys(w.on).sort(), ["activate", "install", "notificationclick", "push"]);
    await w.fire("push");
    assert.deepEqual(w.shown.map((x) => x.title), titles);
  }
  const w = workerOf(mine, { waiting: [call] });
  await w.fire("push");
  assert.equal(w.shown[0].requireInteraction, true);
  assert.equal(w.shown[0].data.url, call.url);
  assert.ok(!/caches|importScripts|indexedDB/.test(mine));
});

test("a press on a note opens its conversation in the window that is there, or a new one", async () => {
  const press = (url) => ({ notification: { close() {}, data: { url } } });
  const posted = [], win = (url) => ({ url, focused: false, postMessage: (m) => posted.push(m), focus: async () => {} });
  const there = workerOf(mine, { waiting: [], windows: [win("https://chat.example/meet/a/b"), win("https://chat.example/m/c/x")] });
  await there.fire("notificationclick", press("https://chat.example/m/c/d/4"));
  assert.deepEqual([JSON.stringify(posted), there.opened], [JSON.stringify([{ t: "foundation:open", url: "https://chat.example/m/c/d/4" }]), []]);
  const none = workerOf(mine, { waiting: [], windows: [win("https://chat.example/meet/a/b")] });
  await none.fire("notificationclick", press("https://chat.example/m/c/d/4"));
  assert.deepEqual(none.opened, ["https://chat.example/m/c/d/4"]);
});

test("the settings say what the app's settings say", async (t) => {
  const at = theirs("APP_CHAT", "src/chat/", "reachLogic.ts");
  if (!at) return t.skip("apps/client/src/chat/reachLogic.ts isn't in this checkout yet");
  const A = await import(at.href);
  const agents = ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile Safari/604", "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537 Chrome/140 Mobile Safari/537", "Mozilla/5.0 (Macintosh; Intel Mac OS X) Version/18 Safari/605", "Mozilla/5.0 (Windows NT 10.0) Chrome/140 Edg/140", "x"];
  for (const agent of agents)
    for (const touch of [0, 5]) {
      assert.equal(W.deviceLabel(agent, touch), A.deviceLabel(agent, touch));
      for (const permission of ["default", "granted", "denied", "unsupported"])
        for (const flags of [[true, true, true], [true, true, false], [false, true, true], [true, false, false]]) {
          const b = { secure: flags[0], worker: flags[1], push: flags[1], installed: flags[2], permission, agent, touch };
          assert.equal(W.pushHere(b), A.pushHere(b));
        }
    }
  for (const can of ["yes", "install", "blocked", "no"]) for (const on of [true, false]) assert.equal(W.hereDetail(can, on), A.hereDetail(can, on));
  assert.deepEqual(W.quietHere(1, 2), A.quietHere(1, 2));
  assert.equal(W.minutesOf("23:59"), A.minutesOf("23:59"));
  assert.equal(W.clock(65), A.timeOf(65));
});
