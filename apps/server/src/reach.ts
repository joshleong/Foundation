/**
 * Reaching someone who isn't looking (the rules: `packages/protocol/src/reach.ts`; docs/reach.md).
 *
 * A message that concerns someone is put on their list with when their devices are told and when it is emailed. A
 * timer works the list: what was read in the meantime goes quietly, and the rest is told. The list is the database's,
 * so a restart loses nothing and tells nothing twice.
 *
 *  - **Devices** (Web Push, RFC 8030 and 8292): a device is on a person's list by their own press on it, and stays
 *    while the session it was added from does: signing out there, or the session ending, takes it off. The push
 *    carries no words, only a wake-up; the device's service worker asks `GET /api/chat/reach/waiting` as its person.
 *  - **Email** (Resend, resend.com): only what a person wrote, only to the address its reader signs in with, and only
 *    when an admin has given a key and a from address and this server has an address a link can come back to.
 *  - Nothing here is an agent's to start: every route but the way out of the emails needs a person's own session.
 */

import { createHash, createHmac, createPrivateKey, generateKeyPairSync, randomBytes, sign, timingSafeEqual, type KeyObject } from "node:crypto";
import {
  asksIntoHuddle, chatTitle, noticeFor, pushAddressOk, reachMail, reachPlan, reachSentence, readReachPrefs, REACH_DEFAULTS, REACH_DEVICES_MAX,
  type ChatChannel, type ChatMessage, type ReachDevice, type ReachLine, type ReachMailState, type ReachNote, type ReachPrefs, type ReachTold, type ReachView, type ReachWhy, type UserInfo,
} from "@foundation/protocol";
import { audit } from "./audit.ts";
import { hashToken, isAllowed, requirePerson, tokenFrom } from "./auth.ts";
import { secretStates, setSecret, storedSecret } from "./bridgesecrets.ts";
import { sharedHttps } from "./calendar.ts";
import { canSeeChannel, channelView, chatHref, getChannel, getMessage, onChatMessage, onChatRead, onlineUsers, userOf } from "./chat.ts";
import { onChatAnswer } from "./chatagents.ts";
import { config } from "./config.ts";
import { all, db, one, run } from "./db.ts";
import { guardEgress } from "./egressguard.ts";
import { seal, unseal } from "./flowformlink.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";
import { huddleNamed } from "./huddles.ts";
import { meetingLink } from "./meetings.ts";
import { canSeeBoard } from "./members.ts";

db.exec(`
create table if not exists reach_prefs (user_id text primary key, prefs text not null, updated_at integer not null);
create table if not exists reach_devices (
  id text primary key,
  user_id text not null,
  -- the hash of the session it was added from: gone with it
  session text not null,
  address text not null unique,
  label text not null,
  created_at integer not null,
  told_at integer
);
create index if not exists reach_devices_user on reach_devices(user_id);
create table if not exists reach_queue (
  message_id text not null,
  user_id text not null,
  channel_id text not null,
  seq integer not null,
  why text not null,
  created_at integer not null,
  push_at integer,
  mail_at integer,
  pushed_at integer,
  mailed_at integer,
  tries integer not null default 0,
  push_tries integer not null default 0,
  -- they read it: said by their app, whether or not they are a member there
  read_at integer,
  -- nothing more to do: read, told every way there was, or no longer theirs to hear
  done_at integer,
  primary key (message_id, user_id)
);
create index if not exists reach_queue_due on reach_queue(done_at, push_at, mail_at);
create index if not exists reach_queue_user on reach_queue(user_id, created_at);
-- a colleague asked into a huddle by their address, before they have ever signed in
create table if not exists reach_asked (request_id text not null, user_id text not null, email text not null, board text not null, object text not null, at integer not null, sent_at integer, primary key (user_id, request_id));
create table if not exists reach_server (key text primary key, value text not null);
`);

/** a call is about now: a huddle's invitation this old is not told any more */
const HUDDLE_STALE_MS = 30 * 60_000;
/** what a device woken now may still show */
const WAITING_MS = 24 * 3600_000;
const KEEP_MS = 30 * 864e5;
const TICK_MS = 2_000;
const MAIL_TRIES = 4;
const PUSH_TRIES = 4;
const ASKED_AN_HOUR = 20;

type Row = {
  message_id: string; user_id: string; channel_id: string; seq: number; why: ReachWhy; created_at: number;
  push_at: number | null; mail_at: number | null; pushed_at: number | null; mailed_at: number | null; tries: number; push_tries: number; read_at: number | null; done_at: number | null;
};

// ---------- what a person chose ----------

export function prefsOf(userId: string): ReachPrefs {
  const row = one<{ prefs: string }>("select prefs from reach_prefs where user_id = ?", userId);
  if (!row) return { ...REACH_DEFAULTS };
  try {
    return readReachPrefs(JSON.parse(row.prefs));
  } catch {
    return { ...REACH_DEFAULTS };
  }
}

function setPrefs(userId: string, raw: unknown): ReachPrefs {
  const next = readReachPrefs(raw, prefsOf(userId));
  run("insert into reach_prefs (user_id, prefs, updated_at) values (?, ?, ?) on conflict(user_id) do update set prefs = excluded.prefs, updated_at = excluded.updated_at", userId, JSON.stringify(next), Date.now());
  return next;
}

// ---------- this server's own keys ----------

function kept(key: string, make: () => string): string {
  const had = one<{ value: string }>("select value from reach_server where key = ?", key);
  if (had) {
    try {
      return unseal(had.value);
    } catch { /* data/secret.key was replaced: a new one below, and devices ask to be told again */ }
  }
  const value = make();
  run("insert into reach_server (key, value) values (?, ?) on conflict(key) do update set value = excluded.value", key, seal(value));
  return value;
}

let push: { key: KeyObject; pub: string } | null = null;
/** the key this server signs its wake-ups with (VAPID), made once and kept sealed */
function pushKey() {
  if (push) return push;
  const jwk = JSON.parse(kept("push", () => JSON.stringify(generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" })))) as { x: string; y: string };
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]).toString("base64url");
  push = { key: createPrivateKey({ key: jwk as never, format: "jwk" }), pub };
  return push;
}

/** the signed claim a push service checks (RFC 8292): for this push service, for the next twelve hours */
export function pushClaim(address: string, now = Date.now()): string {
  const { key, pub } = pushKey();
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const head = `${b64({ typ: "JWT", alg: "ES256" })}.${b64({ aud: new URL(address).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: new URL(config.publicUrl).origin })}`;
  return `vapid t=${head}.${sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}, k=${pub}`;
}

const offKey = (userId: string) => createHmac("sha256", kept("off", () => randomBytes(32).toString("base64url"))).update(`off:${userId}`).digest("base64url");
const offUrl = (userId: string) => page(`/api/chat/reach/off?who=${encodeURIComponent(userId)}&key=${offKey(userId)}`);

// ---------- where a link comes back to ----------

const page = (path: string) => `${config.clientUrl.replace(/\/$/, "")}${path}`;

/** a check's own mail and push services, on this computer only and only while dev sign-in is on */
function standIn(): string {
  const u = process.env.FOUNDATION_TEST_REACH_URL ?? "";
  return config.devLogin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(u) ? u : "";
}

const mailKey = (k: string) => storedSecret(k) || (process.env[k] ?? "").trim();

export function mailState(): ReachMailState {
  if (!mailKey("RESEND_API_KEY") || !mailKey("REACH_MAIL_FROM")) return "needs-setup";
  return sharedHttps(config.clientUrl) || standIn() ? "ready" : "needs-address";
}

// ---------- going out ----------

export type PushSaid = "told" | "gone" | "failed";

/** what leaves this server, in one place, so a test can stand in for the push services and for the mail service */
export const wires = {
  async push(address: string, o: { ttl: number; urgent: boolean }): Promise<PushSaid> {
    guardEgress("push");
    const to = standIn();
    const res = await fetch(to ? `${to}/push?to=${encodeURIComponent(address)}` : address, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: { authorization: pushClaim(address), ttl: String(o.ttl), urgency: o.urgent ? "high" : "normal", "content-length": "0" },
    });
    await res.body?.cancel();
    return res.ok ? "told" : res.status === 404 || res.status === 410 ? "gone" : "failed";
  },
  async mail(to: string, m: { subject: string; text: string; html: string; off: string }, once: string): Promise<{ ok: boolean; again: boolean }> {
    guardEgress("mail");
    const res = await fetch(`${standIn() || "https://api.resend.com"}/emails`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${mailKey("RESEND_API_KEY")}`, "content-type": "application/json", "idempotency-key": once },
      body: JSON.stringify({
        from: `ChatForm <${mailKey("REACH_MAIL_FROM")}>`, to: [to], subject: m.subject, text: m.text, html: m.html,
        ...(m.off ? { headers: { "List-Unsubscribe": `<${m.off}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
      }),
    });
    await res.body?.cancel();
    // refused for good (a bad key, an unverified address) or for now (busy, down)
    return { ok: res.ok, again: res.status === 429 || res.status >= 500 };
  },
};

const said = (user: Pick<UserInfo, "id">, action: string, ok: boolean, service: string, target: string) =>
  audit({ actor_kind: "service", actor_id: "reach", actor_name: "ChatForm", for_person: user.id, door: "route", action, target, service, provenance: "external", decision: "allowed", result: ok ? "ok" : "error" });

// ---------- the list ----------

let nextDue = 0;

const devicesOf = (userId: string) =>
  all<{ id: string; session: string; address: string; label: string; created_at: number; told_at: number | null }>(
    "select d.id, d.session, d.address, d.label, d.created_at, d.told_at from reach_devices d join sessions s on s.token = d.session and s.expires_at > ? where d.user_id = ? order by d.created_at", Date.now(), userId);

function put(m: ChatMessage, channel: ChatChannel) {
  if (m.author.kind === "system") return;
  const online = new Set(onlineUsers());
  const ids = new Set([...m.mentions, ...(m.turn ? [m.turn.by] : []), ...(m.ask ? [m.ask.of] : []), ...(channel.members ?? []).filter((x) => x.kind === "person").map((x) => x.id)]);
  const now = Date.now();
  for (const id of ids) {
    const user = userOf(id);
    if (!user || !canSeeChannel(user, channel)) continue;
    const notice = noticeFor(m, channelView(user, channel), id, now);
    if (!notice) continue;
    // a huddle calls the people it was started for; in a channel, @channel is a notice, not a call
    const why: ReachWhy = asksIntoHuddle(m) && notice !== "everyone" ? "huddle" : notice;
    const lastMail = one<{ at: number | null }>("select max(mailed_at) at from reach_queue where user_id = ? and why != 'huddle'", id)?.at;
    const lastCall = why !== "huddle" ? null : one<{ at: number | null }>(
      "select max(coalesce(q.mailed_at, q.mail_at)) at from reach_queue q join chat_messages c on c.id = q.message_id where q.user_id = ? and q.why = 'huddle' and (q.mailed_at is not null or q.done_at is null) and c.author_id = ?", id, m.author.id)?.at;
    const plan = reachPlan({ why, by: m.author.kind, online: online.has(id), prefs: prefsOf(id), now, lastMail, lastCall });
    const pushAt = devicesOf(id).length ? plan.push : null;
    const mailAt = mailState() === "ready" && isAllowed(user.email) ? plan.mail : null;
    run(
      "insert or ignore into reach_queue (message_id, user_id, channel_id, seq, why, created_at, push_at, mail_at, done_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      m.id, id, channel.id, m.seq, why, now, pushAt, mailAt, pushAt === null && mailAt === null ? now : null,
    );
    for (const at of [pushAt, mailAt]) if (at !== null) nextDue = Math.min(nextDue, at);
  }
}

onChatRead((channel, user, seq) => run("update reach_queue set read_at = ? where user_id = ? and channel_id = ? and seq <= ? and read_at is null", Date.now(), user, channel, seq));

/** the message, if it still concerns them and they haven't read it */
function unread(row: Pick<Row, "message_id" | "user_id" | "channel_id" | "seq" | "why" | "read_at">): { m: ChatMessage; channel: ChatChannel; user: UserInfo } | null {
  if (row.read_at) return null;
  const m = getMessage(row.message_id), channel = getChannel(row.channel_id), user = userOf(row.user_id);
  if (!m || m.deletedAt || !channel || !user || !canSeeChannel(user, channel)) return null;
  const me = channelView(user, channel).me;
  if (me?.notify === "none") return null;
  // an answer is news when it ends: someone who saw its first words and left hasn't read it, until their app says so
  const left = row.why === "answer" && !onlineUsers().includes(user.id);
  if (me && me.readSeq >= row.seq && !left) return null;
  return { m, channel, user };
}

const whereOf = (c: ChatChannel, user: UserInfo) => (c.kind === "dm" ? "" : c.kind === "open" || c.kind === "private" ? `#${c.name}` : chatTitle(c, user.id));

/** where its button goes: a huddle on a grid they can open is entered itself; anything else opens at the message */
function linkOf(m: ChatMessage, user: UserInfo, why: ReachWhy): string {
  const p = m.place;
  if (why === "huddle" && p?.object && canSeeBoard(user, p.board)) return meetingLink(p.board, p.object, m.author.id);
  return page(`/${chatHref(m.channel, { seq: m.seq, root_id: m.root ?? null })}`);
}

const lineOf = (x: { m: ChatMessage; channel: ChatChannel; user: UserInfo }, why: ReachWhy, words: boolean): ReachLine => ({
  who: x.m.author.name,
  where: whereOf(x.channel, x.user),
  why,
  ...(x.m.ask ? { asks: true } : {}),
  ...(why === "huddle" && x.m.place ? { huddle: x.m.place.label } : {}),
  ...(words && x.m.text ? { words: x.m.text } : {}),
  url: linkOf(x.m, x.user, why),
});

/** what a device woken for this person shows: what it was woken for and they still haven't read, newest first */
export function waitingFor(user: UserInfo): ReachNote[] {
  const rows = all<Row>("select * from reach_queue where user_id = ? and pushed_at > ? order by created_at desc limit 20", user.id, Date.now() - WAITING_MS);
  const out: ReachNote[] = [];
  for (const row of rows) {
    const x = unread(row);
    if (!x || (row.why === "huddle" && row.created_at < Date.now() - HUDDLE_STALE_MS)) continue;
    const l = lineOf(x, row.why, true);
    out.push({ id: x.m.id, title: reachSentence(l), body: row.why === "huddle" ? "Tap to join" : (l.words ?? (x.m.files.length ? x.m.files[0].name : "")).replace(/\s+/g, " ").slice(0, 180), url: l.url, why: row.why, at: row.created_at });
    if (out.length === 5) break;
  }
  return out;
}

async function wake(user: Pick<UserInfo, "id">, urgent: boolean): Promise<{ told: number; failed: number }> {
  let told = 0, failed = 0;
  for (const d of devicesOf(user.id)) {
    const how = await wires.push(d.address, { ttl: urgent ? 600 : 24 * 3600, urgent }).catch((): PushSaid => "failed");
    if (how === "gone") run("delete from reach_devices where id = ?", d.id);
    if (how === "failed") failed++;
    if (how !== "told") continue;
    told++;
    run("update reach_devices set told_at = ? where id = ?", Date.now(), d.id);
  }
  return { told, failed };
}

let working: Promise<void> | null = null;
/** work what is due. One pass at a time; a pass that finds nothing costs one indexed read */
export function reachPass(now = Date.now()): Promise<void> {
  working ??= pass(now).catch((e) => console.error("reach:", (e as Error).message)).finally(() => {
    working = null;
  });
  return working;
}

async function pass(now: number) {
  const due = all<Row>("select * from reach_queue where done_at is null and ((pushed_at is null and push_at <= ?) or (mailed_at is null and mail_at <= ?)) order by created_at limit 200", now, now);
  const wakes = new Map<string, { user: UserInfo; rows: Row[]; urgent: boolean }>();
  const mails = new Map<string, { user: UserInfo; rows: Array<Row & { line: ReachLine }>; huddle: boolean }>();
  for (const row of due) {
    const x = unread(row);
    if (!x || (row.why === "huddle" && row.created_at < now - HUDDLE_STALE_MS)) {
      run("update reach_queue set done_at = ? where message_id = ? and user_id = ?", now, row.message_id, row.user_id);
      continue;
    }
    if (row.pushed_at === null && row.push_at !== null && row.push_at <= now) {
      const w = wakes.get(x.user.id) ?? { user: x.user, rows: [], urgent: false };
      w.rows.push(row);
      w.urgent ||= row.why === "huddle";
      wakes.set(x.user.id, w);
    }
    if (row.mailed_at === null && row.mail_at !== null && row.mail_at <= now) {
      const prefs = prefsOf(x.user.id);
      if (!prefs.email || mailState() !== "ready" || !isAllowed(x.user.email)) {
        run("update reach_queue set mail_at = null where message_id = ? and user_id = ?", row.message_id, row.user_id);
        continue;
      }
      const key = row.why === "huddle" ? `${x.user.id}:${row.message_id}` : x.user.id;
      const m = mails.get(key) ?? { user: x.user, rows: [], huddle: row.why === "huddle" };
      m.rows.push({ ...row, line: lineOf(x, row.why, prefs.words) });
      mails.set(key, m);
    }
  }

  for (const w of wakes.values()) {
    // before the wake-up leaves: the device asks at once, and is told only what is marked
    for (const r of w.rows) run("update reach_queue set pushed_at = ? where message_id = ? and user_id = ?", now, r.message_id, r.user_id);
    const { told, failed } = await wake(w.user, w.urgent);
    // no device took it: again in a while when a push service was busy or down, as an email is
    if (!told) for (const r of w.rows) run("update reach_queue set pushed_at = null, push_at = ?, push_tries = push_tries + 1 where message_id = ? and user_id = ?", failed && r.push_tries + 1 < PUSH_TRIES ? now + 60_000 * 2 ** r.push_tries : null, r.message_id, r.user_id);
    said(w.user, "reach.push", told > 0, "push", `${told} device${told === 1 ? "" : "s"}`);
  }

  for (const m of mails.values()) {
    // everything else of theirs still waiting goes in the same email, so ten messages are one
    if (!m.huddle) {
      const words = prefsOf(m.user.id).words;
      for (const row of all<Row>("select * from reach_queue where user_id = ? and done_at is null and mailed_at is null and mail_at > ? and why != 'huddle' order by created_at", m.user.id, now)) {
        const x = unread(row);
        if (x) m.rows.push({ ...row, line: lineOf(x, row.why, words) });
      }
    }
    const once = `reach-${createHash("sha256").update(m.rows.map((r) => `${r.message_id}:${r.user_id}`).join(" ")).digest("hex").slice(0, 40)}`;
    const off = offUrl(m.user.id);
    const body = reachMail(m.rows.map((r) => r.line), { name: "Foundation", settingsUrl: page("/#/settings/notifications"), offUrl: off });
    const how = await wires.mail(m.user.email, { ...body, off }, once).catch(() => ({ ok: false, again: true }));
    for (const r of m.rows) {
      if (how.ok) run("update reach_queue set mailed_at = ? where message_id = ? and user_id = ?", now, r.message_id, r.user_id);
      else if (how.again && r.tries + 1 < MAIL_TRIES) run("update reach_queue set tries = tries + 1, mail_at = ? where message_id = ? and user_id = ?", now + 60_000 * 2 ** r.tries, r.message_id, r.user_id);
      else run("update reach_queue set mail_at = null where message_id = ? and user_id = ?", r.message_id, r.user_id);
    }
    said(m.user, "reach.mail", how.ok, "mail", `${m.rows.length} message${m.rows.length === 1 ? "" : "s"}`);
  }

  run("update reach_queue set done_at = ? where done_at is null and (push_at is null or pushed_at is not null) and (mail_at is null or mailed_at is not null)", now);
  run("delete from reach_queue where created_at < ?", now - KEEP_MS);
  run("delete from reach_devices where session not in (select token from sessions where expires_at > ?)", now);
  const next = one<{ p: number | null; m: number | null }>("select min(case when pushed_at is null then push_at end) p, min(case when mailed_at is null then mail_at end) m from reach_queue where done_at is null");
  nextDue = Math.min(next?.p ?? Infinity, next?.m ?? Infinity);
}

let timer: ReturnType<typeof setInterval> | null = null;
/** a steady timer of the server's own, never one an agent's call started: what it sends is this module's to say */
export function startReach() {
  if (timer) return;
  timer = setInterval(() => {
    if (Date.now() >= nextDue) void reachPass();
  }, TICK_MS);
  timer.unref();
}

onChatMessage(put);
onChatAnswer(put);

// ---------- how the people asked were told ----------

/** for who asked them, and nobody else: a huddle's invitation, and where each person asked stands with it */
export function toldOf(user: UserInfo, messageId: string): ReachTold[] {
  const m = getMessage(messageId);
  if (!m || m.author.kind !== "person" || m.author.id !== user.id || !asksIntoHuddle(m)) throw new HttpError(404, "no such invitation of yours");
  const online = new Set(onlineUsers());
  const channel = getChannel(m.channel);
  if (!channel) return [];
  return all<Row>("select * from reach_queue where message_id = ? order by user_id", messageId).flatMap((row): ReachTold[] => {
    const them = userOf(row.user_id);
    if (!them) return [];
    const me = channelView(them, channel).me;
    const state: ReachTold["state"] = row.read_at || (me && me.readSeq >= row.seq) ? "seen" : row.mailed_at ? "mail" : row.pushed_at ? "device" : online.has(them.id) ? "window" : !row.done_at ? "waiting" : "none";
    return [{ id: them.id, name: them.name, state }];
  });
}

/** ask a colleague into a huddle by their address, before they have ever opened Foundation: only an address that may sign in here */
async function askByMail(user: UserInfo, body: Record<string, unknown>): Promise<{ sent: boolean }> {
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const requestId = s(body.request_id, 100), email = s(body.email, 254).toLowerCase(), board = s(body.board, 64), object = s(body.object, 80);
  if (!requestId) throw new HttpError(400, "an invitation needs a request_id");
  if (user.role === "viewer") throw new HttpError(403, "View only: your account can't invite people");
  if (!/^[^@\s<>"',;]{1,64}@[a-z0-9.-]{3,190}$/.test(email)) throw new HttpError(400, "That isn't an email address");
  // its name is the grid's to say, not the request's: the words of this email are the server's own
  const name = board && object && canSeeBoard(user, board) ? huddleNamed(board, object) : null;
  if (!name) throw new HttpError(404, "no such huddle");
  if (!isAllowed(email)) throw new HttpError(403, "Only an address that can sign in to Foundation can be asked in. An admin adds it first.");
  if (mailState() !== "ready") throw new HttpError(409, "This server can't send email yet. An admin sets it up in Settings.");
  const had = one<{ sent_at: number | null }>("select sent_at from reach_asked where user_id = ? and request_id = ?", user.id, requestId);
  if (had?.sent_at) return { sent: true };
  const now = Date.now();
  if (!had) {
    if ((one<{ n: number }>("select count(*) n from reach_asked where user_id = ? and at > ?", user.id, now - 3600_000)?.n ?? 0) >= ASKED_AN_HOUR) throw new HttpError(429, "That's a lot of invitations. Try again in an hour.");
    run("insert into reach_asked (request_id, user_id, email, board, object, at) values (?, ?, ?, ?, ?, ?)", requestId, user.id, email, board, object, now);
  }
  const known = one<{ id: string }>("select id from users where lower(email) = ?", email);
  if (known && !prefsOf(known.id).email) throw new HttpError(409, "They've turned these emails off. Ask them in ChatForm.");
  const off = known ? offUrl(known.id) : "";
  const mail = reachMail([{ who: user.name, where: "", why: "huddle", huddle: name, url: meetingLink(board, object, user.id) }], { name: "Foundation", settingsUrl: page("/#/settings/notifications"), offUrl: off });
  const how = await wires.mail(email, { ...mail, off }, `ask-${createHash("sha256").update(`${user.id}:${requestId}`).digest("hex").slice(0, 40)}`).catch(() => ({ ok: false, again: true }));
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, board_id: board, door: "http", action: "reach.ask", target: object, service: "mail", provenance: "external", decision: "allowed", result: how.ok ? "ok" : "error" });
  if (!how.ok) throw new HttpError(502, "The email didn't go. Try again in a moment.");
  run("update reach_asked set sent_at = ? where user_id = ? and request_id = ?", Date.now(), user.id, requestId);
  return { sent: true };
}

// ---------- routes ----------

/** who pressed "Try it", and when: a device woken by that says so */
const tried = new Map<string, number>();
const sessionOf = (req: Req) => hashToken(tokenFrom(req)!);
const deviceView = (d: ReturnType<typeof devicesOf>[number], session: string): ReachDevice => ({ id: d.id, label: d.label, createdAt: d.created_at, toldAt: d.told_at, ...(d.session === session ? { here: true } : {}) });

function viewOf(user: UserInfo, req: Req): ReachView & { keys?: ReturnType<typeof secretStates> } {
  return { prefs: prefsOf(user.id), pushKey: pushKey().pub, devices: devicesOf(user.id).map((d) => deviceView(d, sessionOf(req))), mail: { state: mailState(), address: user.email }, ...(user.role === "admin" ? { keys: secretStates("mail") } : {}) };
}

function offPage(words: string, form: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>ChatForm's emails</title><body style="font:16px/1.5 system-ui;margin:16vh auto;max-width:28em;padding:0 20px;color-scheme:light dark"><h1 style="font-size:20px">ChatForm's emails</h1><p>${words}</p>${form}</body></html>`;
}

export function reachRoutes(r: Router) {
  r.get("/api/chat/reach", (req) => viewOf(requirePerson(req, "What reaches you"), req));

  r.post("/api/chat/reach", async (req) => {
    const user = requirePerson(req, "What reaches you");
    setPrefs(user.id, (await readJson<{ prefs?: unknown }>(req)).prefs);
    return viewOf(user, req);
  });

  // this device, by the person's own press on it
  r.post("/api/chat/reach/devices", async (req) => {
    const user = requirePerson(req, "Adding a device");
    const body = await readJson<{ address?: unknown; label?: unknown }>(req);
    if (!pushAddressOk(body.address)) throw new HttpError(400, "This browser's push service isn't one Foundation knows.");
    const label = (typeof body.label === "string" ? body.label : "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60) || "A browser";
    run(
      `insert into reach_devices (id, user_id, session, address, label, created_at) values (?, ?, ?, ?, ?, ?)
       on conflict(address) do update set user_id = excluded.user_id, session = excluded.session, label = excluded.label`,
      `rd_${randomBytes(8).toString("hex")}`, user.id, sessionOf(req), body.address, label, Date.now(),
    );
    for (const d of devicesOf(user.id).slice(0, -REACH_DEVICES_MAX)) run("delete from reach_devices where id = ?", d.id);
    return viewOf(user, req);
  });

  r.post("/api/chat/reach/devices/remove", async (req) => {
    const user = requirePerson(req, "Removing a device");
    const body = await readJson<{ id?: unknown; address?: unknown }>(req);
    run("delete from reach_devices where user_id = ? and (id = ? or address = ?)", user.id, typeof body.id === "string" ? body.id : "", typeof body.address === "string" ? body.address : "");
    return viewOf(user, req);
  });

  // "Try it": wakes the person's own devices with nothing waiting, and the device says so
  r.post("/api/chat/reach/devices/test", async (req) => {
    const user = requirePerson(req, "Trying a notification");
    tried.set(user.id, Date.now());
    return { told: (await wake(user, true)).told };
  });

  r.get("/api/chat/reach/waiting", (req) => {
    const user = requirePerson(req, "What is waiting for you");
    return { notes: waitingFor(user), trying: (tried.get(user.id) ?? 0) > Date.now() - 60_000 };
  });

  r.get("/api/chat/messages/:id/reach", (req) => ({ people: toldOf(requirePerson(req, "Who was told"), req.params.id) }));

  r.post("/api/chat/reach/ask", async (req) => askByMail(requirePerson(req, "Asking someone in by email"), await readJson(req)));

  // the mail service's key and from address: sealed, never sent back. An admin, in person, at the server's computer (network.ts)
  r.post("/api/chat/reach/mail", async (req) => {
    const user = requirePerson(req, "Setting up email");
    if (user.role !== "admin") throw new HttpError(403, "Only an admin sets up email.");
    const body = await readJson<{ keys?: Record<string, unknown> }>(req);
    const entries = Object.entries(body.keys && typeof body.keys === "object" ? body.keys : {});
    if (!entries.length || entries.some(([k, v]) => typeof v !== "string" || !["RESEND_API_KEY", "REACH_MAIL_FROM"].includes(k))) throw new HttpError(400, "keys: { RESEND_API_KEY, REACH_MAIL_FROM }");
    for (const [k, v] of entries) setSecret(user, k, v as string);
    return viewOf(user, req);
  });

  // one email to the admin's own address, by their press: does the key work
  r.post("/api/chat/reach/mail/test", async (req) => {
    const user = requirePerson(req, "Trying the email");
    if (user.role !== "admin") throw new HttpError(403, "Only an admin tries the email.");
    if (mailState() !== "ready") throw new HttpError(409, "Give the key and the from address first.");
    const off = offUrl(user.id);
    const body = reachMail([{ who: "ChatForm", where: "", why: "direct", words: "This is what an email from ChatForm looks like.", url: page("/#/chat") }], { name: "Foundation", settingsUrl: page("/#/settings/notifications"), offUrl: off });
    const how = await wires.mail(user.email, { ...body, subject: "ChatForm can email you", off }, `try-${randomBytes(12).toString("hex")}`).catch(() => ({ ok: false, again: true }));
    said(user, "reach.mail.test", how.ok, "mail", "one message");
    return how.ok ? { ok: true, said: `Sent to ${user.email}.` } : { ok: false, said: how.again ? "The mail service didn't answer. Try again in a moment." : "The mail service refused it: check the key, and that the from address's domain is verified there." };
  });

  // the way out of the emails, from an email: no sign-in, one person, one thing. Opening it changes nothing (mail programs open links on their own)
  const byLink = (q: URLSearchParams) => {
    const who = q.get("who") ?? "", key = Buffer.from(q.get("key") ?? ""), want = Buffer.from(offKey(who));
    if (key.length !== want.length || !timingSafeEqual(key, want) || !userOf(who)) throw new HttpError(404, "This link isn't one of ours.");
    return who;
  };
  const html = (res: import("node:http").ServerResponse, body: string) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": Buffer.byteLength(body), "cache-control": "no-store", "referrer-policy": "no-referrer", "x-frame-options": "DENY" });
    res.end(body);
  };
  r.get("/api/chat/reach/off", (req, res) => {
    byLink(req.query);
    html(res, offPage("Stop the emails about messages and huddles you haven't seen? You can turn them on again in Settings.", '<form method="post"><button style="font:inherit;font-weight:600;padding:12px 20px;border-radius:8px;border:1px solid;cursor:pointer">Stop these emails</button></form>'));
  });
  r.post("/api/chat/reach/off", (req, res) => {
    setPrefs(byLink(req.query), { email: false });
    html(res, offPage("Done. ChatForm won't email you. You can turn it on again in Settings.", ""));
  });
}
