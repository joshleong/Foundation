/**
 * Reaching someone who isn't looking (2026-12-24, Josh: "its ability to tag people create desktop and mobile
 * notifications … reach out to people through notifications and email, I'd like for the huddles to be part of that
 * system and send emails for people to join and make sure it reaches them").
 *
 * ChatForm says a thing in a window that is open. This is the rest of it: the devices a person asked to be told on
 * (a phone's or a browser's own push), and their email. The rules are here, pure, and both chat servers keep them:
 * Foundation's (`apps/server/src/reach.ts`) runs these functions, and the team's (`apps/chatserver/src/reach.rs`) is
 * held to the same table of cases (`apps/chatserver/tests/reach.json`), as is this file's own test.
 *
 *  - **Who**: the people a message concerns, as the bell counts them (named, @channel or @here where they are a
 *    member, or written to in a direct message or a group), unless they muted the conversation.
 *  - **A window first.** Someone with ChatForm open gets a moment to see it there before a device is told.
 *  - **Read is read.** Reading the conversation anywhere, before a device or an email is due, stops it.
 *  - **A push carries nothing.** The push service is told only to wake the device; the device asks its own server, as
 *    the person signed in on it, what was said.
 *  - **An email goes only for what a person wrote**, to the address a colleague signs in with. An agent's message
 *    never leaves as an email: nothing leaves Foundation without a person.
 *  - **A huddle can't wait**: the person asked in is told at once, and emailed within a minute if they haven't come.
 */

import type { ChatChannelView, ChatMessage } from "./chat.ts";

/** answer: an agent finished what I asked it, or asks me something */
export type NoticeWhy = "mention" | "everyone" | "direct" | "answer";
export type ReachWhy = NoticeWhy | "huddle";

/** a message older than this when it arrives is history being brought in, not something just said */
export const NOTICE_FRESH_MS = 5 * 60_000;

/**
 * Does a message that just arrived concern this person, and how: the one rule for the bell, a window's own
 * notification, a device and an email. `channel` is their view of where it was said (their membership and how they
 * asked to hear about it); without it nothing is told.
 */
export function noticeFor(m: ChatMessage, channel: Pick<ChatChannelView, "kind" | "me" | "archivedAt"> | null | undefined, meId: string | undefined, now = Date.now()): NoticeWhy | null {
  if (!meId || !channel) return null;
  if (m.deletedAt || m.type === "system" || m.type === "draft") return null;
  // an agent's words for a bridged conversation are a draft until a person sends them
  if (m.outbound && m.outbound.state !== "sent") return null;
  if (m.author.kind === "system") return null;
  if (m.author.kind === "person" && m.author.id === meId) return null;
  // brought in from elsewhere (Slack's history), or old when it lands: not news
  if (m.origin?.service === "slack") return null;
  // an agent's reply is news when it is finished, not at its first words
  if (m.turn?.state === "working") return null;
  if (now - (m.turn?.endedAt ?? m.createdAt) > NOTICE_FRESH_MS) return null;
  if (channel.archivedAt) return null;
  if (channel.me?.notify === "none") return null;
  if (m.ask?.of === meId || (m.turn?.by === meId && m.turn.state !== "stopped")) return "answer";
  if (m.mentions.includes(meId)) return "mention";
  if (!channel.me) return null;
  if (channel.kind === "dm" || channel.kind === "group") return "direct";
  if (m.mentions.includes("channel") || m.mentions.includes("here")) return "everyone";
  return null;
}

/** is it asking someone into a huddle: one started where they are written to, or a link to one's card on a grid */
export function asksIntoHuddle(m: Pick<ChatMessage, "type" | "place">): boolean {
  return m.type === "huddle" || (m.type === "link" && m.place?.card?.kind === "panel" && m.place.card.panel === "huddle");
}

/** the hours a person isn't told on their devices, in minutes of their own day; `offset`: their clock, minutes east of UTC, as their app last said it */
export interface ReachQuiet {
  from: number;
  to: number;
  offset: number;
}

/** what a person chose. A device is told when it is on the person's list, which only their own press on it does */
export interface ReachPrefs {
  /** email me about what I haven't read */
  email: boolean;
  /** put the words themselves in the email (else: who and where, and a way back) */
  words: boolean;
  quiet: ReachQuiet | null;
  /** nothing on my devices until then (ms) */
  pausedUntil: number | null;
}

export const REACH_DEFAULTS: ReachPrefs = { email: true, words: false, quiet: null, pausedUntil: null };

/** with a window open somewhere: how long it has before a device is told */
export const REACH_WINDOW_MS = 45_000;
/** how long a message waits unread before it is emailed */
export const REACH_MAIL_MS = 10 * 60_000;
/** a huddle's invitation, to someone with a window open: how long before the email goes anyway */
export const REACH_HUDDLE_MAIL_MS = 60_000;
/** one email about unread messages an hour at most; a huddle's invitation is its own */
export const REACH_MAIL_GAP_MS = 60 * 60_000;
/** the same person calling again this soon wakes the devices, and isn't another email */
export const REACH_CALL_GAP_MS = 10 * 60_000;
export const REACH_DEVICES_MAX = 10;
const DAY = 1440;

/** when a device may next be told: now, or when the pause and the quiet hours are over */
export function heldUntil(p: Pick<ReachPrefs, "quiet" | "pausedUntil">, now: number): number {
  let at = Math.max(now, p.pausedUntil ?? 0);
  const q = p.quiet;
  if (q && q.from !== q.to) {
    const minute = (((Math.floor(at / 60_000) + q.offset) % DAY) + DAY) % DAY;
    const inside = q.from < q.to ? minute >= q.from && minute < q.to : minute >= q.from || minute < q.to;
    if (inside) at = (Math.floor(at / 60_000) + ((q.to - minute + DAY) % DAY)) * 60_000;
  }
  return at;
}

export interface ReachAsk {
  why: ReachWhy;
  /** who wrote it: only a person's words are emailed */
  by: "person" | "agent" | "ghost" | "system";
  /** they have ChatForm open in some window */
  online: boolean;
  prefs: ReachPrefs;
  now: number;
  /** when their last email about unread messages went */
  lastMail?: number | null;
  /** when the last email about a huddle from the same person went, or is to go */
  lastCall?: number | null;
}

/** when their devices are told, and when it is emailed (ms); null: not that way */
export interface ReachPlan {
  push: number | null;
  mail: number | null;
}

export function reachPlan(a: ReachAsk): ReachPlan {
  if (a.by === "system") return { push: null, mail: null };
  const soon = a.now + (a.online && a.why !== "huddle" ? REACH_WINDOW_MS : 0);
  const held = heldUntil(a.prefs, soon);
  // a call is about now: one that lands in the quiet hours isn't told in the morning
  const push = a.why === "huddle" && held > soon ? null : held;
  if (a.by !== "person" || !a.prefs.email || a.why === "everyone") return { push, mail: null };
  if (a.why === "huddle") return { push, mail: a.lastCall && a.lastCall > a.now - REACH_CALL_GAP_MS ? null : a.now + (a.online ? REACH_HUDDLE_MAIL_MS : 0) };
  return { push, mail: Math.max(a.now + REACH_MAIL_MS, a.lastMail ? a.lastMail + REACH_MAIL_GAP_MS : 0) };
}

/** prefs as a request or a stored row says them: known fields only, each in range */
export function readReachPrefs(raw: unknown, was: ReachPrefs = REACH_DEFAULTS): ReachPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: ReachPrefs = { ...was };
  if (typeof r.email === "boolean") out.email = r.email;
  if (typeof r.words === "boolean") out.words = r.words;
  if (r.pausedUntil === null) out.pausedUntil = null;
  else if (typeof r.pausedUntil === "number" && Number.isFinite(r.pausedUntil)) out.pausedUntil = Math.max(0, Math.floor(r.pausedUntil));
  if (r.quiet === null) out.quiet = null;
  else if (r.quiet && typeof r.quiet === "object") {
    const q = r.quiet as Record<string, unknown>;
    const whole = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null);
    const from = whole(q.from, 0, DAY - 1), to = whole(q.to, 0, DAY - 1), offset = whole(q.offset, -14 * 60, 14 * 60);
    if (from !== null && to !== null && offset !== null) out.quiet = { from, to, offset };
  }
  return out;
}

// ---------- devices ----------

/** a device that asked to be told, as its person's settings list it */
export interface ReachDevice {
  id: string;
  /** "Chrome on Android", as the device named itself */
  label: string;
  createdAt: number;
  /** when it was last told something */
  toldAt: number | null;
  /** the one asking: it was added from this session */
  here?: boolean;
}

/**
 * The push services a device's address may be on: the browsers' own. The address comes from the device, and the
 * server calls it, so anything else is refused (it would be a way to make the server call an address of someone's
 * choosing).
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

export function pushAddressOk(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && !u.hash && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

/** one thing a device shows (`GET /api/chat/reach/waiting`, asked by the device's own service worker) */
export interface ReachNote {
  /** the message's id: the same one told twice replaces itself */
  id: string;
  title: string;
  body: string;
  /** a path on this server that opens it */
  url: string;
  why: ReachWhy;
  at: number;
}

// ---------- the settings ----------

/** ready: emails go · needs-setup: an admin hasn't given the server a mail key and a from address · needs-address: this server has no address a colleague's email could link back to */
export type ReachMailState = "ready" | "needs-setup" | "needs-address";

/** `GET /api/chat/reach` */
export interface ReachView {
  prefs: ReachPrefs;
  /** what a browser needs to subscribe (the server's public key) */
  pushKey: string;
  devices: ReachDevice[];
  mail: { state: ReachMailState; address: string };
}

/** how someone asked into a huddle was told, for the person who asked them (`GET /api/chat/messages/:id/reach`) */
export interface ReachTold {
  id: string;
  name: string;
  /** seen: they opened it · window: it is in a ChatForm they have open · device, mail: told there · waiting: on its way · none: no way to reach them but here */
  state: "seen" | "window" | "device" | "mail" | "waiting" | "none";
}

export function toldWords(t: Pick<ReachTold, "state">): string {
  return { seen: "Seen", window: "In their window", device: "Told on their device", mail: "Emailed", waiting: "On its way", none: "Waiting in ChatForm" }[t.state];
}

// ---------- the words ----------

export interface ReachLine {
  who: string;
  /** "#general", a group's name, or "" for a direct message */
  where: string;
  why: ReachWhy;
  /** an agent's question, not its answer */
  asks?: boolean;
  /** a huddle's name, when that is what they were asked into */
  huddle?: string;
  /** the message's first line, only when the person asked for the words */
  words?: string;
  url: string;
}

const one = (s: string, max: number) => {
  const t = s.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/** what happened, in a sentence: a notification's title and an email's line */
export function reachSentence(l: Pick<ReachLine, "who" | "where" | "why" | "huddle" | "asks">): string {
  const who = one(l.who, 80) || "Someone", where = one(l.where, 80);
  if (l.why === "huddle") return `${who} is asking you into ${l.huddle ? one(l.huddle, 80) : "a huddle"}`;
  if (l.why === "mention") return `${who} mentioned you${where ? ` in ${where}` : ""}`;
  if (l.why === "answer") return `${who} ${l.asks ? "asks you something" : "answered you"}${where ? ` in ${where}` : ""}`;
  if (l.why === "everyone") return `${who} wrote to everyone${where ? ` in ${where}` : ""}`;
  return `${who} wrote to you${where ? ` in ${where}` : ""}`;
}

export const mailEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface ReachMail {
  subject: string;
  text: string;
  html: string;
}

export const REACH_MAIL_LINES = 6;

/**
 * The email: one thing said, or several in one. Plain enough for any mail program: a sentence each, one button, and
 * where to turn it off. Nobody's words are in it unless the person asked for them.
 */
export function reachMail(lines: ReachLine[], o: { name: string; settingsUrl: string; offUrl: string }): ReachMail {
  const first = lines[0];
  const huddle = first.why === "huddle";
  const subject = lines.length === 1 ? reachSentence(first) : `${lines.length} messages are waiting for you in ChatForm`;
  const shown = lines.slice(0, REACH_MAIL_LINES);
  const more = lines.length - shown.length;
  const go = huddle ? "Join the huddle" : lines.length === 1 ? "Open the conversation" : "Open ChatForm";
  const why = "You get this because you haven't read it yet. Only you can see what it opens: you sign in as yourself.";
  const text = [
    ...shown.flatMap((l) => [`${reachSentence(l)}${l.words ? `:\n  ${one(l.words, 280)}` : "."}`, l.url, ""]),
    ...(more ? [`And ${more} more.`, ""] : []),
    why,
    `Choose what reaches you: ${o.settingsUrl}`,
    `Stop these emails: ${o.offUrl}`,
  ].join("\n");
  const rows = shown
    .map((l, i) => `<p style="margin:${i ? 16 : 0}px 0 0;font-size:16px;line-height:24px;color:#1c1b19">${lines.length > 1 ? `<a href="${mailEscape(l.url)}" style="color:#1c1b19">${mailEscape(reachSentence(l))}</a>` : mailEscape(reachSentence(l))}</p>${l.words ? `<p style="margin:6px 0 0;padding-left:12px;border-left:2px solid #d8d5cf;font-size:15px;line-height:22px;color:#4b4945">${mailEscape(one(l.words, 280))}</p>` : ""}`)
    .join("");
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#f5f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px"><tr><td style="padding:28px"><p style="margin:0 0 16px;font-size:13px;color:#6d6a64">ChatForm · ${mailEscape(one(o.name, 80))}</p>${rows}${more ? `<p style="margin:16px 0 0;font-size:15px;color:#4b4945">And ${more} more.</p>` : ""}<p style="margin:24px 0 0"><a href="${mailEscape(first.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1c1b19;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${go}</a></p><p style="margin:28px 0 0;font-size:12px;line-height:18px;color:#6d6a64">${why} <a href="${mailEscape(o.settingsUrl)}" style="color:#6d6a64">Choose what reaches you</a> · <a href="${mailEscape(o.offUrl)}" style="color:#6d6a64">Stop these emails</a></p></td></tr></table></td></tr></table></body></html>`;
  return { subject: one(subject, 160), text, html };
}
