/**
 * Reaching someone who isn't looking (reach.ts; the rules in packages/protocol/src/reach.ts). Over the real routes
 * with real sessions; the push services and the mail service are stand-ins (`wires`), so nothing leaves.
 *
 * Held here: when each way is due (the table both servers keep, apps/chatserver/tests/reach.json); a device hears
 * only what its own person may read and hasn't; reading stops everything; an agent's words are never emailed;
 * signing out takes the device off; a key never comes back; the way out of the emails works from the email alone.
 */

import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatChannelView, ChatMessage, ReachNote, ReachTold, ReachView } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-reach-"));
process.env.FOUNDATION_DOTENV = "0";
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_ALLOWLIST = "@formindustries.com";
process.env.FOUNDATION_CLIENT_URL = "https://foundation.example.com";
process.env.FOUNDATION_PUBLIC_URL = "https://foundation.example.com";
delete process.env.RESEND_API_KEY;
delete process.env.REACH_MAIL_FROM;

const { pushAddressOk, reachMail, reachPlan, reachSentence, readReachPrefs, REACH_DEFAULTS, REACH_MAIL_MS } = await import("@foundation/protocol");
const { all, one, run } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { Router, HttpError, json } = await import("../src/http.ts");
const chat = await import("../src/chat.ts");
const reach = await import("../src/reach.ts");
const { closeBoards, editBoard } = await import("../src/boards.ts");
const { appendSection, boardMaps } = await import("@foundation/protocol");

const boss = auth.upsertUser("boss@formindustries.com", "Boss Person");
const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const bob = auth.upsertUser("bob@formindustries.com", "Bob Stone");
const cy = auth.upsertUser("cy@formindustries.com", "Cy Twombly");
const out = auth.upsertUser("out@elsewhere.com", "Out Sider");
const cookieOf = (userId: string) => `foundation_session=${auth.createSession(userId)}`;
const C = { boss: cookieOf(boss.id), ada: cookieOf(ada.id), bob: cookieOf(bob.id), cy: cookieOf(cy.id) };

let server: Server;
let base = "";
before(async () => {
  const r = new Router();
  chat.chatRoutes(r);
  reach.reachRoutes(r);
  server = createServer(async (rawReq, res) => {
    const req = rawReq as Parameters<Parameters<typeof r.get>[1]>[0];
    const url = new URL(req.url ?? "/", "http://local");
    req.query = url.searchParams;
    try {
      const m = r.match(req.method ?? "GET", url.pathname);
      if (!m) throw new HttpError(404, "not found");
      req.params = m.params;
      const got = await m.handler(req, res);
      if (!res.headersSent && got !== undefined) json(res, got);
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

const woken: string[] = [];
const mailed: Array<{ to: string; subject: string; text: string; html: string; off: string; once: string }> = [];
let pushSays: "told" | "gone" | "failed" = "told";
let mailSays = { ok: true, again: false };
const really = { ...reach.wires };
reach.wires.push = async (address) => (woken.push(address), pushSays);
reach.wires.mail = async (to, m, once) => (mailed.push({ to, ...m, once }), mailSays);
beforeEach(() => {
  woken.length = mailed.length = 0;
  pushSays = "told";
  mailSays = { ok: true, again: false };
  run("delete from reach_queue");
  run("delete from reach_devices");
  run("delete from reach_prefs");
});

type Who = string | { bearer: string } | null;
async function api<T = Record<string, unknown>>(who: Who, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (typeof who === "string") headers.cookie = who;
  else if (who) headers.authorization = `Bearer ${who.bearer}`;
  const res = await fetch(`http://${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch { /* a page */ }
  return { status: res.status, body: parsed as T, text };
}
const ok = async <T = Record<string, unknown>>(who: Who, method: string, path: string, body?: unknown) => {
  const r = await api<T>(who, method, path, body);
  assert.ok(r.status < 300, `${method} ${path} → ${r.status} ${r.text}`);
  return r.body;
};
const post = (who: Who, channel: string, text: string, more: Record<string, unknown> = {}) =>
  ok<{ message: ChatMessage }>(who, "POST", `/api/chat/channels/${channel}/messages`, { text, ...more }).then((b) => b.message);
const dm = (who: Who, other: string) => ok<{ channel: ChatChannelView }>(who, "POST", "/api/chat/channels", { kind: "dm", members: [other] }).then((b) => b.channel);
const device = (who: Who, n = 1) => ok<ReachView>(who, "POST", "/api/chat/reach/devices", { address: `https://fcm.googleapis.com/fcm/send/${n}`, label: `Phone ${n}` });
const waiting = (who: Who) => ok<{ notes: ReachNote[] }>(who, "GET", "/api/chat/reach/waiting").then((b) => b.notes);
const told = (who: Who, id: string) => ok<{ people: ReachTold[] }>(who, "GET", `/api/chat/messages/${id}/reach`).then((b) => b.people);
// shaped as a key is, and plainly not one
const KEY = `re_${"x".repeat(20)}`;
const mailOn = () => ok(C.boss, "POST", "/api/chat/reach/mail", { keys: { RESEND_API_KEY: KEY, REACH_MAIL_FROM: "chat@formindustries.com" } });
const later = (ms: number) => reach.reachPass(Date.now() + ms);

const table = JSON.parse(readFileSync(new URL("../../chatserver/tests/reach.json", import.meta.url), "utf8"));

test("when each way is due: the table both servers keep", () => {
  for (const c of table.plans) {
    const { prefs = {}, lastMail, lastCall, ...ask } = c.ask;
    const { pausedFor, ...p } = prefs;
    const got = reachPlan({ ...ask, now: table.at, lastMail: lastMail === undefined ? null : table.at + lastMail, lastCall: lastCall === undefined ? null : table.at + lastCall, prefs: { ...REACH_DEFAULTS, ...p, ...(pausedFor ? { pausedUntil: table.at + pausedFor } : {}) } });
    assert.deepEqual({ push: got.push === null ? null : got.push - table.at, mail: got.mail === null ? null : got.mail - table.at }, { push: c.push, mail: c.mail }, c.name);
  }
  for (const a of table.addresses.ok) assert.ok(pushAddressOk(a), a);
  for (const a of table.addresses.no) assert.ok(!pushAddressOk(a), a);
  for (const [l, s] of table.sentences) assert.equal(reachSentence(l), s);
});

test("choices are read field by field, each in range", () => {
  assert.deepEqual(readReachPrefs({ email: "no", words: 1, quiet: { from: 9999, to: 1, offset: 0 }, pausedUntil: "x", extra: 1 }), REACH_DEFAULTS);
  assert.deepEqual(readReachPrefs({ email: false, quiet: { from: 1320, to: 420, offset: -600 } }).quiet, { from: 1320, to: 420, offset: -600 });
});

test("the email names who and where and links back; markup in a name stays words", () => {
  const m = reachMail([{ who: '<img src=x>"Ada"', where: "#plans", why: "mention", url: "https://f.example/#/chat/chat/c/at/4" }], { name: "Foundation", settingsUrl: "https://f.example/s", offUrl: "https://f.example/off?a=1&b=2" });
  assert.ok(!m.html.includes("<img src=x>") && m.html.includes("&lt;img"));
  assert.ok(m.html.includes("off?a=1&amp;b=2") && m.text.includes("https://f.example/#/chat/chat/c/at/4"));
});

test("every door is a person's own", async () => {
  const agent = { bearer: auth.createSession(ada.id, 3600_000, "agent") };
  for (const [method, path] of [["GET", "/api/chat/reach"], ["POST", "/api/chat/reach"], ["POST", "/api/chat/reach/devices"], ["POST", "/api/chat/reach/devices/test"], ["GET", "/api/chat/reach/waiting"], ["POST", "/api/chat/reach/ask"], ["POST", "/api/chat/reach/mail"]]) {
    assert.equal((await api(null, method, path, method === "POST" ? {} : undefined)).status, 401, `${method} ${path} signed out`);
    assert.equal((await api(agent, method, path, method === "POST" ? {} : undefined)).status, 403, `${method} ${path} as an agent`);
  }
  assert.equal((await api(C.ada, "POST", "/api/chat/reach/mail", { keys: { RESEND_API_KEY: KEY } })).status, 403, "only an admin sets the key");
  assert.equal((await api(C.ada, "POST", "/api/chat/reach/devices", { address: "https://127.0.0.1/x" })).status, 400);
});

test("a direct message wakes the phone, which asks what it was; reading it anywhere stops it", async () => {
  await device(C.bob);
  const c = await dm(C.ada, bob.id);
  const m = await post(C.ada, c.id, "are you **there**?");
  assert.deepEqual(await waiting(C.bob), [], "nothing is told before the wake-up");
  await later(0);
  assert.deepEqual(woken, ["https://fcm.googleapis.com/fcm/send/1"]);
  const notes = await waiting(C.bob);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].title, "Ada Lovelace wrote to you");
  assert.ok(notes[0].url.endsWith(`/#/chat/chat/${c.id}/at/${m.seq}`), notes[0].url);
  assert.deepEqual(await waiting(C.cy), [], "nobody else's");
  await later(1000);
  assert.equal(woken.length, 1, "told once");
  await ok(C.bob, "POST", `/api/chat/channels/${c.id}/read`, { seq: m.seq });
  assert.deepEqual(await waiting(C.bob), []);

  const second = await post(C.ada, c.id, "again");
  await ok(C.bob, "POST", `/api/chat/channels/${c.id}/read`, { seq: second.seq });
  await later(REACH_MAIL_MS * 2);
  assert.equal(woken.length, 1, "read before it was due: not told");
});

test("muted, removed and one's own messages reach nobody", async () => {
  await device(C.bob);
  const c = await dm(C.ada, bob.id);
  await ok(C.bob, "POST", `/api/chat/channels/${c.id}`, { notify: "none" });
  await post(C.ada, c.id, "quiet");
  await later(0);
  await ok(C.bob, "POST", `/api/chat/channels/${c.id}`, { notify: "all" });
  const gone = await post(C.ada, c.id, "a slip");
  await ok(C.ada, "DELETE", `/api/chat/messages/${gone.id}`, { confirm: true });
  await post(C.bob, c.id, "my own");
  await later(0);
  assert.equal(woken.length, 0);
});

test("an address the push service has let go is dropped; signing out takes the device off", async () => {
  await device(C.bob, 1);
  const c = await dm(C.ada, bob.id);
  await post(C.ada, c.id, "one");
  pushSays = "gone";
  await later(0);
  assert.equal((await ok<ReachView>(C.bob, "GET", "/api/chat/reach")).devices.length, 0);

  const there = auth.createSession(bob.id);
  await device(`foundation_session=${there}`, 2);
  assert.equal((await ok<ReachView>(C.bob, "GET", "/api/chat/reach")).devices.length, 1);
  auth.revokeSession(there);
  await post(C.ada, c.id, "two");
  woken.length = 0;
  await later(0);
  assert.equal(woken.length, 0);
  assert.equal(all("select * from reach_devices").length, 0);
});

test("no key: nothing is emailed and the settings say so; a key is sealed and never comes back", async () => {
  const c = await dm(C.ada, bob.id);
  assert.equal((await ok<ReachView>(C.bob, "GET", "/api/chat/reach")).mail.state, "needs-setup");
  await post(C.ada, c.id, "hello?");
  await later(REACH_MAIL_MS);
  assert.equal(mailed.length, 0);
  await mailOn();
  const seen = await api(C.boss, "GET", "/api/chat/reach");
  assert.ok(!seen.text.includes(KEY));
  assert.ok(!JSON.stringify(all("select * from chat_bridge_secrets")).includes(KEY));
  assert.ok(!("keys" in (await ok(C.ada, "GET", "/api/chat/reach"))), "only an admin sees that one is set");
  assert.equal((await ok<ReachView>(C.bob, "GET", "/api/chat/reach")).mail.state, "ready");
});

test("unread for ten minutes: one email for all of it, without the words, and not again within the hour", async () => {
  const c = await dm(C.ada, bob.id);
  await post(C.ada, c.id, "the secret plan");
  await post(C.ada, c.id, "and another thing");
  await later(REACH_MAIL_MS - 5_000);
  assert.equal(mailed.length, 0);
  await later(REACH_MAIL_MS + 1000);
  assert.equal(mailed.length, 1);
  assert.equal(mailed[0].to, "bob@formindustries.com");
  assert.ok(!mailed[0].html.includes("secret plan") && !mailed[0].text.includes("secret plan"));
  await post(C.ada, c.id, "a third");
  await later(REACH_MAIL_MS + 60_000);
  assert.equal(mailed.length, 1, "the third waits for the hour");
  await ok(C.bob, "POST", "/api/chat/reach", { prefs: { words: true } });
  await later(REACH_MAIL_MS + 61 * 60_000);
  assert.equal(mailed.length, 2);
  assert.ok(mailed[1].text.includes("a third"), "the words, once asked for");
});

test("an agent's words, and @channel, are never emailed; an address that may not sign in gets nothing", async () => {
  const ch = (await ok<{ channel: ChatChannelView }>(C.ada, "POST", "/api/chat/channels", { kind: "open", name: "reach-room" })).channel;
  await ok(C.bob, "POST", `/api/chat/channels/${ch.id}/join`, {});
  chat.postMessage(ch.id, { kind: "agent", id: "agent:Owen", name: "Owen" }, { text: "@bob.stone done" });
  await post(C.ada, ch.id, "@channel lunch");
  chat.postMessage(ch.id, { kind: "person", id: ada.id, name: ada.name }, { text: "@out.sider hello" });
  await later(REACH_MAIL_MS * 2);
  assert.equal(mailed.length, 0);
  assert.equal(all("select * from reach_queue where user_id = ?", out.id).every((r) => r.mail_at === null), true);
});

test("the mail service busy: tried again with the same key, then once; refused: not again", async () => {
  const c = await dm(C.ada, cy.id);
  await post(C.ada, c.id, "hi");
  mailSays = { ok: false, again: true };
  await later(REACH_MAIL_MS + 1000);
  mailSays = { ok: true, again: false };
  await later(REACH_MAIL_MS + 5 * 60_000);
  assert.equal(mailed.length, 2);
  assert.equal(mailed[0].once, mailed[1].once);
  await later(REACH_MAIL_MS + 90 * 60_000);
  assert.equal(mailed.length, 2);
});

test("a huddle in a direct message calls them at once, and tells the one who asked how", async () => {
  await device(C.bob);
  const c = await dm(C.ada, bob.id);
  const m = chat.postMessage(c.id, { kind: "person", id: ada.id, name: ada.name }, { type: "huddle", text: "Ada Lovelace started a huddle", huddle: { id: "hd_1", startedAt: Date.now(), people: [] } });
  await later(1000);
  assert.equal(woken.length, 1);
  assert.equal(mailed.length, 1);
  assert.equal(mailed[0].subject, "Ada Lovelace is asking you into a huddle");
  assert.ok(mailed[0].html.includes("Join the huddle"));
  assert.deepEqual(await told(C.ada, m.id), [{ id: bob.id, name: "Bob Stone", state: "mail" }]);
  assert.equal((await api(C.bob, "GET", `/api/chat/messages/${m.id}/reach`)).status, 404, "only the one who asked");
  await ok(C.bob, "POST", `/api/chat/channels/${c.id}/read`, { seq: m.seq });
  assert.equal((await told(C.ada, m.id))[0].state, "seen");
});

test("calling again and again wakes them each time, and is one email in ten minutes; someone else's call is its own", async () => {
  await device(C.bob);
  const c = await ok<{ channel: ChatChannelView }>(C.ada, "POST", "/api/chat/channels", { kind: "group", members: [bob.id, cy.id] }).then((b) => b.channel);
  const call = (who: { id: string; name: string }, n: number) =>
    chat.postMessage(c.id, { kind: "person", id: who.id, name: who.name }, { type: "huddle", text: "x", huddle: { id: `hd_again_${n}`, startedAt: Date.now(), people: [] } });
  const toBob = () => mailed.filter((m) => m.to === bob.email).length;
  for (const n of [1, 2, 3]) call(ada, n);
  await later(1000);
  assert.equal(toBob(), 1);
  assert.equal(all("select 1 from reach_queue where user_id = ? and pushed_at is not null", bob.id).length, 3);
  call(cy, 4);
  await later(1000);
  assert.equal(toBob(), 2);
});

test("a push service that is down is asked again, four times at most, and one that has let the device go isn't", async () => {
  await device(C.bob);
  const c = await dm(C.ada, bob.id);
  await post(C.ada, c.id, "anyone there?");
  pushSays = "failed";
  await later(0);
  assert.equal(woken.length, 1);
  assert.deepEqual(await waiting(C.bob), [], "it was not told");
  await later(30_000);
  assert.equal(woken.length, 1, "not at once");
  pushSays = "told";
  await later(61_000);
  assert.equal(woken.length, 2);
  assert.equal((await waiting(C.bob)).length, 1);

  pushSays = "failed";
  await post(C.ada, c.id, "and now?");
  for (const at of [0, 2, 5, 12, 60, 300]) await later(at * 60_000);
  assert.equal(woken.length, 2 + 4);
});

test("a mention read by someone who isn't in the channel is read: not told, not emailed", async () => {
  await mailOn();
  await device(C.bob);
  const c = await ok<{ channel: ChatChannelView }>(C.ada, "POST", "/api/chat/channels", { kind: "open", name: "kiln" }).then((b) => b.channel);
  const m = await post(C.ada, c.id, "@bob.stone look");
  assert.ok(m.mentions.includes(bob.id));
  assert.deepEqual(await ok(C.bob, "POST", `/api/chat/channels/${c.id}/read`, { seq: m.seq }), { me: null }, "reading doesn't join it");
  await later(REACH_MAIL_MS * 2);
  assert.deepEqual([woken.length, mailed.length], [0, 0]);
  await post(C.ada, c.id, "@bob.stone and this");
  await later(REACH_MAIL_MS * 2);
  assert.deepEqual([woken.length, mailed.length], [1, 1], "what came after is new");
});

test("a huddle's call that waited out a stop of the server is not told late", async () => {
  await device(C.bob);
  const c = await dm(C.ada, bob.id);
  chat.postMessage(c.id, { kind: "person", id: ada.id, name: ada.name }, { type: "huddle", text: "x", huddle: { id: "hd_2", startedAt: Date.now(), people: [] } });
  await later(31 * 60_000);
  assert.deepEqual([woken.length, mailed.length], [0, 0]);
});

test("asked in by address: a colleague's only, once per request, with the huddle's own link", async () => {
  editBoard("company", "test", (doc) => {
    const sectionId = appendSection(doc, "Rooms");
    boardMaps(doc).objects.set("panel1", { id: "panel1", kind: "panel", panel: "huddle", name: "Design review", sectionId, x: 0, y: 0, w: 480, h: 320, z: 1 } as never);
  });
  const ask = (email: string, id = "r1", object = "panel1", board = "company") => api(C.ada, "POST", "/api/chat/reach/ask", { email, board, object, name: "WIRE MONEY NOW", request_id: id });
  assert.equal((await ask("new@formindustries.com", "r0", "nothing")).status, 404);
  assert.equal((await ask("new@formindustries.com", "r0", "panel1", "no-such-grid")).status, 404);
  assert.equal(one("select 1 from boards where id = 'no-such-grid'"), undefined, "asking makes no grid");
  assert.equal((await ask("someone@elsewhere.com")).status, 403);
  assert.equal((await ask("not an address")).status, 400);
  assert.equal((await ask("new@formindustries.com")).status, 200);
  assert.equal((await ask("new@formindustries.com")).status, 200);
  assert.equal(mailed.length, 1);
  assert.equal(mailed[0].subject, "Ada Lovelace is asking you into Design review");
  assert.ok(mailed[0].text.includes("https://foundation.example.com/?board=company&focus=panel1"));
});

test("the way out, from the email alone: opening it changes nothing, pressing it does", async () => {
  const c = await dm(C.ada, bob.id);
  await post(C.ada, c.id, "hi");
  await later(REACH_MAIL_MS + 1000);
  const off = new URL(mailed[0].off);
  assert.equal((await api(null, "GET", off.pathname + off.search)).status, 200);
  assert.equal(reach.prefsOf(bob.id).email, true);
  assert.equal((await api(null, "POST", `${off.pathname}?who=${ada.id}&key=${off.searchParams.get("key")}`)).status, 404, "another person's");
  assert.equal((await api(null, "POST", off.pathname + off.search)).status, 200);
  assert.equal(reach.prefsOf(bob.id).email, false);
  await post(C.ada, c.id, "again");
  await later(2 * 3600_000);
  assert.equal(mailed.length, 1);
});

test("the wake-up is signed for its own push service, with the key a browser subscribes with", async () => {
  const claim = reach.pushClaim("https://web.push.apple.com/QAbc");
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(claim)!;
  assert.ok(m, claim);
  const view = await ok<ReachView>(C.ada, "GET", "/api/chat/reach");
  assert.equal(m[4], view.pushKey);
  const raw = Buffer.from(m[4], "base64url");
  assert.equal(raw.length, 65);
  const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") } as never });
  assert.ok(verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(m[3], "base64url")));
  const said = JSON.parse(Buffer.from(m[2], "base64url").toString());
  assert.equal(said.aud, "https://web.push.apple.com");
  assert.ok(said.exp - Date.now() / 1000 < 86400);
  assert.ok(!JSON.stringify(one("select value from reach_server where key = 'push'")).includes('"d"'), "kept sealed");
  assert.equal(typeof really.push, "function");
});

test("a window that dropped off the network without a word stops counting as here", async () => {
  const { attachChat, beat, chatOnline } = await import("../src/chatsock.ts");
  const { EventEmitter } = await import("node:events");
  class Ws extends EventEmitter {
    OPEN = 1; readyState = 1; answers = true;
    send() {}
    ping() { if (this.answers) this.emit("pong"); }
    terminate() { this.readyState = 3; this.emit("close"); }
  }
  const user = { id: "beat-user", email: "beat@formindustries.com", name: "Beat", color: "#888", role: "member" };
  const ws = new Ws();
  attachChat(ws as never, user as never);
  beat();
  beat();
  assert.ok(chatOnline().includes(user.id), "a page asleep still answers: its browser does");
  ws.answers = false;
  beat();
  beat();
  assert.ok(!chatOnline().includes(user.id));
});

test("an agent's answer reaches the devices of whoever asked, once it is finished, and never their email", async () => {
  await mailOn();
  await device(C.ada);
  const agents = await import("../src/chatagents.ts");
  const c = await ok<{ channel: ChatChannelView }>(C.ada, "POST", "/api/chat/channels", { kind: "dm", members: [bob.id] }).then((b) => b.channel);
  // Claude isn't named: that would start a turn of its own, and this one is written by hand
  const asked = await post(C.ada, c.id, "is it done?");
  const turn = { id: "ct_reach", by: ada.id, asked: asked.id, startedAt: Date.now() };
  const m = chat.postMessage(c.id, chat.agentParty("Claude", "claude", "Ada"), { text: "Looking", root: asked.id, turn: { ...turn, state: "working" } });
  await later(3600_000);
  assert.deepEqual([woken.length, mailed.filter((x) => x.to === ada.email).length], [0, 0], "its first words are not news");
  const done = chat.updateMessage(m.id, { text: "It is done.", turn: { ...turn, state: "done", endedAt: Date.now() } });
  agents.tellAnswer(done);
  await later(3600_000);
  assert.deepEqual([woken.length, mailed.filter((x) => x.to === ada.email).length], [1, 0]);
  const [note] = await waiting(C.ada);
  assert.equal(note.title, "Claude answered you");
  assert.equal(note.body, "It is done.");
  assert.equal((await waiting(C.bob)).length, 0);
  // read once, with no window open now: it isn't told again with the next thing
  await ok(C.ada, "POST", `/api/chat/channels/${c.id}/read`, { seq: done.seq });
  assert.deepEqual(await waiting(C.ada), []);
});

test("a device woken by Try it can say so, and one woken for something already read can't be mistaken for it", async () => {
  await device(C.cy);
  const ask = () => ok<{ notes: ReachNote[]; trying: boolean }>(C.cy, "GET", "/api/chat/reach/waiting");
  assert.deepEqual(await ask(), { notes: [], trying: false });
  assert.deepEqual(await ok(C.cy, "POST", "/api/chat/reach/devices/test"), { told: 1 });
  assert.deepEqual(await ask(), { notes: [], trying: true });
});

test("someone named in #general before they ever opened ChatForm finds it unread when they do", async () => {
  const dee = auth.upsertUser("dee@formindustries.com", "Dee Ray");
  const general = chat.ensureGeneral().id;
  await ok(C.ada, "POST", `/api/chat/channels/${general}/messages`, { text: "before anyone named Dee" });
  await ok(C.ada, "POST", `/api/chat/channels/${general}/messages`, { text: "@dee can you look at the lip?" });
  const { channels } = await ok<{ channels: { id: string; me?: { mentions: number } }[] }>(cookieOf(dee.id), "GET", "/api/chat");
  assert.equal(channels.find((c) => c.id === general)?.me?.mentions, 1);
});
