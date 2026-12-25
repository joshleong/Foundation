// The phone page's rules, with no page in them, so tests/phone.test.mjs runs them in node: where an address leads,
// how a conversation is laid out, what words become, what an @ asks for, and what this device can be told.
// Message text is untrusted: `blocks` gives parts to build elements from, never markup.

const ID = /^[A-Za-z0-9_-]{1,80}$/;

/** the place an address names; anything else is the list. src/phone.rs `is_place` answers the same for coming back from Google */
export function placeOf(path) {
  const p = path.split("/");
  if (p[0] !== "" || p[1] !== "m") return { view: "list" };
  if (p.length === 3 && (p[2] === "new" || p[2] === "settings")) return { view: p[2] };
  if (p[2] !== "c" || !ID.test(p[3] ?? "")) return { view: "list" };
  if (p.length === 4) return { view: "talk", channel: p[3] };
  if (p.length === 5 && /^[1-9][0-9]{0,14}$/.test(p[4])) return { view: "talk", channel: p[3], seq: Number(p[4]) };
  if (p.length === 6 && p[4] === "t" && ID.test(p[5])) return { view: "talk", channel: p[3], root: p[5] };
  return { view: "list" };
}
export const talkPath = (channel, root) => `/m/c/${channel}${root ? `/t/${root}` : ""}`;

// ---------- names ----------

export const handleOf = (name) => name.trim().toLowerCase().replace(/\s+/g, ".").replace(/[^\p{L}\p{N}._-]/gu, "") || "someone";
export const isDirect = (c) => c.kind === "dm" || c.kind === "group";
export function titleOf(c, me) {
  if (c.name) return isDirect(c) ? c.name : `#${c.name}`;
  const others = (c.members ?? []).filter((m) => m.id !== me);
  return others.length ? others.map((m) => m.name).join(", ") : ((c.members ?? [])[0]?.name ?? "Just you");
}
export function initials(name) {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}
/** what waits in a conversation, and whether it is for me: a mention, or anything said to me directly */
export function waiting(c) {
  if (!c.me) return { n: 0, mine: false };
  if (isDirect(c)) return { n: c.unread, mine: c.unread > 0 };
  return c.me.mentions ? { n: c.me.mentions, mine: true } : { n: c.unread, mine: false };
}

// ---------- time ----------

const dayKey = (at) => new Date(at).toDateString();
export function dayLabel(at, now = Date.now()) {
  if (dayKey(at) === dayKey(now)) return "Today";
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (dayKey(at) === y.toDateString()) return "Yesterday";
  const d = new Date(at);
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}
export const timeOf = (at) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
/** in the list: the time today, the weekday this week, the date before that */
export function shortTime(at, now = Date.now()) {
  if (!at) return "";
  if (dayKey(at) === dayKey(now)) return timeOf(at);
  return new Date(at).toLocaleDateString("en-GB", now - at < 6 * 86_400_000 ? { weekday: "short" } : { day: "numeric", month: "short" });
}

// ---------- a conversation, laid out ----------

export function merge(list, more) {
  const by = new Map(list.map((m) => [m.id, m]));
  for (const m of more) by.set(m.id, m);
  return [...by.values()].sort((a, b) => a.seq - b.seq);
}

/** oldest first: a rule at each new day, one above the first message I hadn't read, then what this page is still sending */
export function layout(messages, { read = null, me = null, pending = [], now = Date.now() } = {}) {
  const out = [];
  let prev = null, ruled = read === null;
  for (const m of messages) {
    let broke = false;
    if (!prev || dayKey(prev.createdAt) !== dayKey(m.createdAt)) {
      out.push({ kind: "day", key: `day-${dayKey(m.createdAt)}`, label: dayLabel(m.createdAt, now) });
      broke = true;
    }
    if (!ruled && m.seq > read && m.author.id !== me) {
      out.push({ kind: "new", key: "new" });
      ruled = broke = true;
    }
    const gap = prev ? m.createdAt - prev.createdAt : 0;
    const continued = !broke && prev.type === "text" && m.type === "text" && !prev.deletedAt && prev.author.id === m.author.id && gap >= 0 && gap < 5 * 60_000;
    out.push({ kind: "message", key: m.id, m, continued });
    prev = m;
  }
  for (const p of pending) out.push({ kind: "pending", key: p.id, p });
  return out;
}

// ---------- words ----------

const edge = (before) => before === "" || /[\s(>*~]/.test(before);
const MARKS = [
  { on: "`", re: /`([^`\n]{1,2000})`/y, as: (m) => ({ t: "code", s: m[1] }) },
  { on: "[", re: /\[([^\]\n]{1,500})\]\((https?:\/\/[^\s)]{1,2000})\)/y, as: (m) => ({ t: "link", url: m[2], in: [m[1]] }) },
  { on: "h", re: /https?:\/\/[^\s<>"`]{1,2000}/y, as: address },
  { on: "*", re: /\*\*(?=\S)([^\n]{1,2000}?)\*\*/y, as: (m) => ({ t: "strong", in: inline(m[1]) }) },
  { on: "~", re: /~~(?=\S)([^\n]{1,2000}?)~~/y, as: (m) => ({ t: "s", in: inline(m[1]) }) },
  { on: "*", re: /\*(?=\S)([^*\n]{1,2000})\*/y, as: (m) => ({ t: "em", in: inline(m[1]) }) },
  { on: "_", re: /_(?=\S)([^_\n]{1,2000})_(?![\p{L}\p{N}])/uy, edge: true, as: (m) => ({ t: "em", in: inline(m[1]) }) },
  { on: "@", re: /@[\p{L}\p{N}][\p{L}\p{N}._-]{0,63}/uy, edge: true, as: (m) => cut(m[0], /[.]+$/, (s) => ({ t: "mention", handle: s.slice(1).toLowerCase(), s })) },
  { on: "#", re: /#[\p{L}\p{N}][\p{L}\p{N}_-]{0,79}/uy, edge: true, as: (m) => ({ t: "channel", name: m[0].slice(1).toLowerCase(), s: m[0] }) },
];
/** the part without an ending that is the sentence's, not its own */
function cut(all, ending, as) {
  const s = all.replace(ending, "");
  return { ...as(s), took: s.length };
}
function address(m) {
  let url = m[0].replace(/[.,;:!?'*_~\]}]+$/, "");
  // a bracket it closes but never opened belongs to the sentence round it
  while (url.endsWith(")") && url.split(")").length > url.split("(").length) url = url.slice(0, -1);
  return { t: "link", url, in: [url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")], took: url.length };
}

/** a line's words as strings and marks */
export function inline(s) {
  const out = [];
  let from = 0, i = 0;
  while (i < s.length) {
    const c = s[i];
    let hit = null, took = 0;
    for (const k of MARKS) {
      if (k.on !== c || (k.edge && !edge(s.slice(Math.max(0, i - 1), i)))) continue;
      k.re.lastIndex = i;
      const m = k.re.exec(s);
      if (!m) continue;
      hit = k.as(m);
      took = hit.took ?? m[0].length;
      delete hit.took;
      break;
    }
    if (!hit) {
      i++;
      continue;
    }
    if (i > from) out.push(s.slice(from, i));
    out.push(hit);
    from = i += took;
  }
  if (from < s.length) out.push(s.slice(from));
  return out;
}

/** a message's words as blocks: { t: "p" | "h" | "quote" | "ul" | "ol", lines: [inline…] } or { t: "pre", s } */
export function blocks(text) {
  const out = [];
  text.split(/^```[^\n`]*\n([\s\S]*?)\n?```[^\S\n]*$/m).forEach((part, n) => {
    if (n % 2) return out.push({ t: "pre", s: part });
    let last = null;
    for (const line of part.split("\n")) {
      const [, mark, rest] = /^(#{1,6} |> ?|[-*•] |\d{1,3}[.)] )?(.*)$/.exec(line);
      const t = !mark ? "p" : mark[0] === "#" ? "h" : mark[0] === ">" ? "quote" : /\d/.test(mark) ? "ol" : "ul";
      if (!mark && !rest.trim()) {
        last = null;
        continue;
      }
      if (last?.t !== t || t === "h") out.push((last = { t, lines: [], ...(t === "ol" ? { from: parseInt(mark, 10) } : {}) }));
      last.lines.push(inline(rest));
    }
  });
  return out;
}

// ---------- the composer ----------

/** the @word being written at the caret */
export function asking(text, caret) {
  const m = /(?:^|[\s(])@([\p{L}\p{N}._-]*)$/u.exec(text.slice(0, caret));
  return m ? { query: m[1].toLowerCase(), start: caret - m[1].length - 1 } : null;
}
export function matching(query, people, me, limit = 5) {
  const rank = (...names) => Math.max(...names.map((n) => (!query ? 1 : n.startsWith(query) ? 3 : n.split(/[\s._-]+/).some((w) => w.startsWith(query)) ? 2 : n.includes(query) ? 1 : 0)));
  const all = people.filter((p) => p.id !== me).map((p) => ({ name: p.name, handle: handleOf(p.name), color: p.color, score: rank(p.name.toLowerCase(), handleOf(p.name)) }));
  for (const [handle, name] of [["channel", "Everyone in here"], ["here", "Everyone here now"]]) all.push({ name, handle, score: rank(handle) - 0.5 });
  return all.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit);
}
export function complete(text, ask, caret, handle) {
  return { text: `${text.slice(0, ask.start)}@${handle} ${text.slice(caret).replace(/^ /, "")}`, caret: ask.start + handle.length + 2 };
}

/** the first emoji typed, whole (a flag or a family is several characters) */
export function firstEmoji(typed) {
  const each = typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter().segment(typed)].map((x) => x.segment) : [...typed];
  return each.find((c) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(c)) ?? null;
}

export function bytes(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** how much smaller a picture is sent: 2048 px on its long side at most; null: as it is. A GIF would stop moving */
export function smaller({ type, size, w, h }, max) {
  if (type === "image/gif" || !w || !h) return null;
  const k = Math.min(1, 2048 / Math.max(w, h));
  return k < 1 || size > max || /hei[cf]/.test(type) ? { w: Math.round(w * k), h: Math.round(h * k) } : null;
}

// ---------- being told (apps/client/src/chat/reachLogic.ts, the same words) ----------

const isApplePhone = (agent, touch) => /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touch > 1);

/** yes · install: an iPhone or iPad tells only what is on its Home Screen · blocked: its person said no · no: it can't */
export function pushHere(b) {
  if (!b.secure) return "no";
  if (isApplePhone(b.agent, b.touch) && !b.installed) return "install";
  if (!b.worker || !b.push || b.permission === "unsupported") return "no";
  return b.permission === "denied" ? "blocked" : "yes";
}
export function deviceLabel(agent, touch = 0) {
  const on = /iPad/.test(agent) || (/Macintosh/.test(agent) && touch > 1) ? "iPad" : /iPhone/.test(agent) ? "iPhone" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Macintosh/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "this device";
  const what = /Edg\//.test(agent) ? "Edge" : /Firefox\/|FxiOS/.test(agent) ? "Firefox" : /Chrome\/|CriOS/.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Browser";
  return `${what} on ${on}`;
}
export function hereDetail(can, on) {
  if (on) return "On. This device tells you even while Foundation is closed. Signing out here turns it off.";
  if (can === "install") return "On an iPhone or iPad, put Foundation on your Home Screen first: press Share, then Add to Home Screen. Open it from there and turn this on.";
  if (can === "blocked") return "Notifications are blocked for Foundation in this device's settings. Allow them there, then turn this on.";
  if (can === "no") return "This window can't be told while it's closed. Open Foundation in your phone's or your computer's browser, at its https address, and turn this on there.";
  return "Off. Turned on, this device tells you about mentions, direct messages and huddles even while Foundation is closed.";
}
const two = (n) => String(n).padStart(2, "0");
export const clock = (minutes) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
export function minutesOf(time) {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
}
export const NIGHT = { from: 22 * 60, to: 7 * 60 };
/** quiet hours are kept with this device's own clock */
export const quietHere = (from, to, at = new Date()) => ({ from, to, offset: -at.getTimezoneOffset() });
