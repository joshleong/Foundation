// ChatForm on a phone (/m), served by the team's server: the conversations, one conversation or thread, a new direct
// message, and settings. No framework and no build step; the rules and the words' grammar are words.js.
//
// Everything a person or another server wrote is untrusted: it reaches the page as text nodes and checked addresses,
// never as markup. The page is "here" only while it is on the screen: hidden, it hangs up, so its person counts as
// away and is told on their devices; shown again, it catches up. What is read is marked only when it was in view.
import * as W from "./words.js";

const FILE_MAX = 4 * 1024 * 1024;
const QUICK = ["👍", "❤️", "😂", "🎉", "👀", "✅"];
const $ = (id) => document.getElementById(id);
const s = { me: null, channels: new Map(), people: [], online: new Set(), reach: null, talks: new Map(), view: null, touched: 0 };

// ---------- drawing ----------

function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k === "value") e.value = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat(2).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const PATHS = {
  back: "M12.5 4 6.5 10l6 6",
  write: "M11 4H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 16h9a1.5 1.5 0 0 0 1.5-1.5V9M8 12l.6-2.6L15 3l2 2-6.4 6.4z",
  settings: "M3 6h8m4 0h2M3 14h2m4 0h8M13 4v4M7 12v4",
  plus: "M10 4v12M4 10h12",
  camera: "M3 7h3l1.5-2h5L14 7h3v9H3zM10 14a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  send: "M10 16V4m-5 5 5-5 5 5",
  close: "m5 5 10 10M15 5 5 15",
  more: "M5 10h.01M10 10h.01M15 10h.01",
  thread: "M4 4h12v9H9l-4 3v-3H4z",
  copy: "M7 7h9v9H7zM4 13V4h9",
  edit: "m4 16 .8-3.4L13.5 4 16 6.5 7.4 15.2z",
  remove: "M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6",
  down: "M10 4v12m-5-5 5 5 5-5",
  file: "M6 3h5l4 4v10H6zM11 3v4h4",
  huddle: "M3 6h9v8H3zM12 9l5-2.5v7L12 11",
  out: "M8 5H5v10h10v-3M11 4h5v5M16 4l-7 7",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", PATHS[name]);
  svg.append(p);
  return svg;
}
const iconButton = (name, label, onclick, more) => el("button", { type: "button", class: "icon", "aria-label": label, onclick, ...more }, icon(name));
function face(p, online) {
  const e = el("span", { class: "face" + (online ? " is-online" : ""), "aria-hidden": "true" }, W.initials(p.name));
  if (p.color) e.style.backgroundColor = p.color;
  return e;
}
let saidTimer;
function say(words) {
  $("said").textContent = words;
  clearTimeout(saidTimer);
  saidTimer = setTimeout(() => ($("said").textContent = ""), 5000);
}
const failed = (e) => say(e.message);
/** redraw a list without losing the row a keyboard is on */
function redraw(box, kids) {
  const at = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  box.replaceChildren(...kids);
  if (at) [...box.querySelectorAll("[data-key]")].find((x) => x.dataset.key === at)?.focus({ preventScroll: true });
}

// ---------- the server ----------

class Said extends Error {
  constructor(words, status) {
    super(words);
    this.status = status;
  }
}
async function ask(path, init, wait = 20_000) {
  let res;
  try {
    res = await fetch(path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(wait), ...init });
  } catch {
    throw new Said("Couldn't reach Foundation. Check your connection.", 0);
  }
  const got = await res.json().catch(() => null);
  if (res.ok) return got;
  if (res.status === 401 && s.me) signedOut();
  throw new Said(res.status === 401 ? "You're signed out." : got?.error ?? "That didn't work. Try again.", res.status);
}
const api = (path, body, method = body ? "POST" : "GET") => ask(path, body ? { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { method });
const requestId = () => `rq_${crypto.randomUUID()}`;
const channelApi = (id, rest = "") => `/api/chat/channels/${id}${rest}`;

async function load() {
  const [me, all] = await Promise.all([api("/api/me"), api("/api/chat")]);
  s.me = me.user;
  s.channels = new Map(all.channels.map((c) => [c.id, c]));
  s.people = all.people;
  s.online = new Set(all.online);
}

// ---------- the live line ----------

const line = { ws: null, tries: 0, timer: 0, heard: 0, fresh: false };
function connect() {
  clearTimeout(line.timer);
  if (!s.me || document.hidden || line.ws) return;
  const ws = (line.ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/chat`));
  ws.onmessage = (e) => {
    if (line.ws === ws) hear(JSON.parse(e.data));
  };
  ws.onclose = () => {
    if (line.ws !== ws) return;
    line.ws = null;
    if (line.tries) offline(true);
    line.timer = setTimeout(connect, Math.min(1000 * 2 ** line.tries++, 20_000));
  };
}
function hangUp() {
  const ws = line.ws;
  line.ws = null;
  clearTimeout(line.timer);
  ws?.close();
}
/** the server's clock, as last heard, is where catching up starts from */
let skew = 0;
const serverNow = () => Date.now() + skew;
function hear(ev) {
  if (ev.t === "hello") {
    const was = skew;
    skew = ev.at - Date.now();
    line.heard += skew - was;
    line.tries = 0;
    line.fresh = true;
    return offline(false);
  }
  if (ev.t === "presence") {
    s.online = new Set(ev.online);
    // from here on nothing is missed; what came while the line was down is asked for
    if (line.fresh) {
      line.fresh = false;
      const since = line.heard;
      line.heard = serverNow();
      return void catchUp(since);
    }
  }
  line.heard = serverNow();
  if (ev.t === "channel") s.channels.set(ev.channel.id, ev.channel);
  if (ev.t === "channel-gone") s.channels.delete(ev.channel);
  if (ev.t === "read") {
    const c = s.channels.get(ev.channel);
    if (c?.me) Object.assign(c, { me: { ...c.me, readSeq: ev.readSeq, mentions: ev.mentions }, unread: ev.readSeq >= c.lastSeq ? 0 : c.unread });
  }
  if (ev.t === "message" || ev.t === "message-changed") return s.view?.message?.(ev.message, ev.requestId, ev.t === "message");
  s.view?.changed?.();
}
async function catchUp(since) {
  try {
    await load();
    s.view?.changed?.();
    await s.view?.catchUp?.(since);
  } catch {
    /* the line comes back by itself, and asks again */
  }
}
function offline(is) {
  $("offline").hidden = !is;
}
setInterval(() => {
  if (line.ws?.readyState === 1) line.ws.send('{"t":"ping"}');
}, 30_000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return hangUp();
  connect();
  s.view?.look?.();
});
addEventListener("pagehide", hangUp);
addEventListener("online", () => ((line.tries = 0), connect()));
addEventListener("focus", () => s.view?.look?.());
addEventListener("pointerdown", () => ((s.touched = Date.now()), s.view?.look?.()), { passive: true });
/** really looking: on the screen, and either focused or just touched (a phone's page isn't always "focused") */
const looking = () => !document.hidden && (document.hasFocus() || Date.now() - s.touched < 60_000);

// ---------- getting about ----------

let first = null;
function moved() {
  first?.destroy();
  first = null;
}
function go(path, replace = false) {
  const n = history.state?.n ?? 0;
  if (replace) history.replaceState({ n }, "", path);
  else moved(), history.pushState({ n: n + 1 }, "", path);
  show();
}
const back = (to) => (history.state?.n ? history.back() : go(to, true));
addEventListener("popstate", () => (moved(), show()));
/** opened at a place from outside (a note, an email): the list is put under it, so the phone's own Back leads there */
function underneath() {
  const path = location.pathname, at = W.placeOf(path);
  if (history.state || at.view === "list") return;
  history.replaceState({ n: 0 }, "", "/m");
  if (at.root) history.pushState({ n: 1 }, "", W.talkPath(at.channel));
  history.pushState({ n: at.root ? 2 : 1 }, "", path);
  // Chrome's Back passes over what a page put in its history before it was touched: that first Back is heard here
  if (!("CloseWatcher" in window)) return;
  first = new CloseWatcher();
  first.onclose = () => ((first = null), history.back());
}
/** a note's place, over the list whatever was open */
async function goFromList(path) {
  const n = history.state?.n ?? 0;
  if (n) {
    const there = new Promise((done) => addEventListener("popstate", done, { once: true }));
    history.go(-n);
    await there;
  }
  go(path);
}
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin || !/^\/m(\/|$)/.test(url.pathname)) return;
  e.preventDefault();
  go(url.pathname);
});
function show() {
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  s.view?.leave?.();
  const at = W.placeOf(location.pathname);
  if (!s.me) return signIn();
  s.view = at.view === "talk" ? talkView(at) : at.view === "new" ? newView() : at.view === "settings" ? settingsView() : listView();
  $("view").replaceChildren(s.view.node);
  document.title = s.view.title ? `${s.view.title} · ChatForm` : "ChatForm";
  s.view.enter?.();
  // a screen reader starts at the new place's name
  $("view").querySelector("h1")?.focus({ preventScroll: true });
}
const heading = (words, props) => el("h1", { tabindex: "-1", ...props }, words);

async function signIn() {
  s.view = null;
  const signed = el("div", { class: "door" }, el("img", { src: "/icons/foundation-192.png", width: "64", height: "64", alt: "" }), heading("ChatForm"), el("p", {}, "Sign in with your company's Google account."));
  $("view").replaceChildren(signed);
  document.title = "Sign in · ChatForm";
  const to = W.placeOf(location.pathname).view === "list" ? "/m" : location.pathname;
  const config = await api("/auth/config").catch(() => null);
  signed.append(
    config?.google ? el("a", { class: "button is-primary", href: `/auth/google/start?to=${to}` }, "Sign in with Google")
    : el("p", { class: "quiet" }, config ? "Google sign-in isn't set up on this server yet. An admin sets it up." : "Couldn't reach Foundation. Check your connection and open this again."),
  );
}
function signedOut() {
  hangUp();
  s.me = null;
  s.talks.clear();
  show();
}

// ---------- the conversations ----------

function badge(c) {
  const w = W.waiting(c);
  return w.n ? el("span", { class: "count" + (w.mine ? " is-mine" : "") }, w.n > 99 ? "99+" : String(w.n)) : null;
}
function channelMark(c) {
  if (!W.isDirect(c)) return el("span", { class: "face is-channel", "aria-hidden": "true" }, "#");
  const others = (c.members ?? []).filter((m) => m.id !== s.me.id);
  return face(others[0] ?? s.me, others.length === 1 && s.online.has(others[0].id));
}
function listView() {
  const rows = el("ul", { class: "rows" });
  const open = el("ul", { class: "rows" });
  const openPart = el("section", { "aria-labelledby": "open-title" }, el("h2", { id: "open-title" }, "Open channels"), open);
  const none = el("p", { class: "quiet pad" }, "No conversations yet. Write to someone to start one.");
  const offer = el("div", { class: "offer" });
  const row = (c) => {
    const w = W.waiting(c), title = W.titleOf(c, s.me.id);
    // with one other person the row already says who
    const last = c.kind === "dm" && c.lastText?.startsWith(`${title}: `) ? c.lastText.slice(title.length + 2) : c.lastText;
    const said = c.me ? (w.n ? `, ${w.n} ${w.mine ? "for you" : "new"}` : "") : ", not joined";
    return el("li", {}, el("a", { href: W.talkPath(c.id), "data-key": c.id, "aria-label": `${title}${said}${last ? `. ${last}` : ""}`, class: w.n ? "has-new" : null },
      channelMark(c),
      el("span", { class: "row-name" }, title),
      el("time", {}, c.me ? W.shortTime(c.lastPostAt) : ""),
      el("span", { class: "row-last" }, last ?? c.topic ?? ""),
      badge(c)));
  };
  const changed = () => {
    const all = [...s.channels.values()].filter((c) => !c.archivedAt).sort((a, b) => (b.lastPostAt ?? 0) - (a.lastPostAt ?? 0));
    const mine = all.filter((c) => c.me), others = all.filter((c) => !c.me);
    redraw(rows, mine.map(row));
    redraw(open, others.map(row));
    none.hidden = mine.length > 0;
    openPart.hidden = !others.length;
    const can = canTell();
    const offered = s.reach && !hereNow() && (can === "yes" || can === "install") && !keep.get("not-now");
    offer.replaceChildren(...(offered ? [
      el("p", {}, `This ${DEVICE} can tell you when someone needs you, even with ChatForm closed.`),
      el("div", {}, el("a", { class: "button is-primary", href: "/m/settings" }, "Set it up"), el("button", { type: "button", class: "button", onclick: () => (keep.set("not-now", "1"), changed()) }, "Not now")),
    ] : []));
  };
  changed();
  return {
    changed,
    node: el("div", { class: "screen" },
      el("header", {}, heading("ChatForm", { class: "is-home" }), el("a", { class: "icon", href: "/m/new", "aria-label": "New message" }, icon("write")), el("a", { class: "icon", href: "/m/settings", "aria-label": "Settings" }, icon("settings"))),
      el("div", { class: "scroll" }, offer, none, rows, openPart)),
  };
}

function newView() {
  const list = el("ul", { class: "rows" });
  const find = el("input", { type: "search", class: "field", placeholder: "Find a person", "aria-label": "Find a person", autocomplete: "off", oninput: () => changed() });
  let busy = false;
  const start = async (p) => {
    if (busy) return;
    busy = true;
    try {
      const { channel } = await api("/api/chat/channels", { kind: "dm", members: [p.id], request_id: requestId() });
      s.channels.set(channel.id, channel);
      go(W.talkPath(channel.id), true);
    } catch (e) {
      busy = false;
      failed(e);
    }
  };
  const changed = () => {
    const q = find.value.trim().toLowerCase();
    const people = s.people.filter((p) => p.id !== s.me.id && p.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    redraw(list, people.length ? people.map((p) => el("li", {}, el("button", { type: "button", "data-key": p.id, onclick: () => start(p) }, face(p, s.online.has(p.id)), el("span", { class: "row-name" }, p.name), el("span", { class: "row-last" }, s.online.has(p.id) ? "Here now" : "")))) : [el("li", { class: "quiet pad" }, q ? "Nobody by that name has signed in here." : "Nobody else has signed in here yet.")]);
  };
  changed();
  return {
    changed,
    title: "New message",
    node: el("div", { class: "screen" }, el("header", {}, iconButton("back", "Back", () => back("/m")), heading("New message")), el("div", { class: "pad" }, find), el("div", { class: "scroll" }, list)),
  };
}

// ---------- words ----------

const link = (url, kids) => el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, kids);
function inline(parts, inLink) {
  return parts.map((p) => {
    if (typeof p === "string") return p;
    if (p.t === "code") return el("code", {}, p.s);
    if (p.t === "link") return inLink ? inline(p.in, true) : link(p.url, inline(p.in, true));
    if (p.t === "mention") return el("span", { class: "mention" + ([W.handleOf(s.me.name), "channel", "here"].includes(p.handle) ? " is-me" : "") }, p.s);
    if (p.t === "channel") {
      const c = inLink ? null : [...s.channels.values()].find((x) => !W.isDirect(x) && x.name === p.name);
      return c ? el("a", { href: W.talkPath(c.id) }, p.s) : p.s;
    }
    return el(p.t, {}, inline(p.in, inLink));
  });
}
function words(text) {
  const lines = (b) => b.lines.map((l, i) => [i ? el("br") : null, inline(l)]).flat();
  return W.blocks(text).map((b) => {
    if (b.t === "pre") return el("pre", { tabindex: "0" }, el("code", {}, b.s));
    if (b.t === "ul" || b.t === "ol") return el(b.t, { start: b.from }, b.lines.map((l) => el("li", {}, inline(l))));
    if (b.t === "quote") return el("blockquote", {}, lines(b));
    return el("p", { class: b.t === "h" ? "is-title" : null }, lines(b));
  });
}

const ownFile = (url) => (/^\/files\/[A-Za-z0-9_-]{1,80}$/.test(url ?? "") ? url : null);
function fileNode(f) {
  const url = f.local ?? ownFile(f.url ?? `/files/${f.id}`);
  if (!url) return null;
  const tier = (w) => (f.local ? url : `${url}?w=${w}`);
  if (f.mime.startsWith("image/") && f.mime !== "image/svg+xml") {
    return el("button", { type: "button", class: "photo", "aria-label": `Picture: ${f.name}. Open it full size`, onclick: () => picture(tier(2048), f.name) }, el("img", { src: tier(512), alt: "", loading: "lazy", width: f.w, height: f.h }));
  }
  if (f.mime.startsWith("video/")) return el("video", { src: url, controls: true, playsinline: true, preload: "metadata", "aria-label": f.name });
  if (f.mime.startsWith("audio/")) return el("audio", { src: url, controls: true, preload: "none", "aria-label": f.name });
  return el("a", { class: "file", href: url, download: f.name }, icon("file"), el("span", {}, f.name), el("small", {}, W.bytes(f.size)));
}
function picture(src, name) {
  const d = $("picture");
  d.setAttribute("aria-label", name);
  d.replaceChildren(iconButton("close", "Close the picture", () => d.close()), el("img", { src, alt: name }));
  d.showModal();
}
/** what a link says of itself. Its picture stays on its own server: loading it would tell that server who is reading */
function preview(p) {
  if (!/^https?:\/\//.test(p.url ?? "") || !(p.title || p.description || p.image)) return null;
  return el("a", { class: "link-card", href: p.url, target: "_blank", rel: "noopener noreferrer" }, el("small", {}, p.site ?? ""), el("strong", {}, p.title ?? "Open the picture"), p.description ? el("span", {}, p.description) : null);
}
const ID = /^[A-Za-z0-9_-]{1,80}$/;
function placeNode(p) {
  const card = p.card ?? {};
  const huddle = card.kind === "panel" && card.panel === "huddle" && ID.test(p.board) && ID.test(p.object ?? "");
  const where = [p.boardName ?? p.board, p.section].filter(Boolean).join(" · ");
  return el("div", { class: "place" }, el("strong", {}, card.name || p.label), el("small", {}, where), card.kind === "note" && card.text ? el("p", {}, card.text) : null,
    huddle ? el("a", { class: "button is-primary", href: `/grid/huddle/${p.board}/${p.object}` }, icon("huddle"), "Join the huddle") : null);
}

// ---------- one conversation, or one thread in it ----------

const drafts = { key: (t) => `draft:${s.me.id}:${t.channel}${t.root ? `:${t.root}` : ""}` };
function talkView({ channel, seq, root }) {
  const id = root ? `${channel}/${root}` : channel;
  const t = s.talks.get(id) ?? { channel, root: root ?? null, messages: [], before: false, after: false, pending: [], loaded: false, marked: 0 };
  s.talks.set(id, t);
  const c = () => s.channels.get(channel);
  const read = c()?.me?.readSeq ?? null;
  let gone = null, busy = false, stuck = true, flash = seq ?? null, unseen = 0, left = false;

  const items = el("ol", { class: "talk", role: "log", "aria-label": "Messages", "aria-busy": "true" });
  const box = el("div", { class: "scroll", tabindex: "-1", onscroll: () => scrolled() }, items);
  const latest = el("button", { type: "button", class: "button latest", hidden: true, onclick: () => toLatest() });
  const title = heading("");
  const sub = el("p", { class: "sub" });
  const desktop = el("a", { class: "button desktop" }, "Open in Foundation", icon("out"));
  const foot = el("footer");
  const composer = makeComposer(t, { sent: (p) => (t.pending.push(p), (unseen = 0), t.after ? void toLatest() : (draw(), toEnd()), deliver(p)), edited: (m) => put([m]) });

  const drawn = new Map();
  function draw() {
    const end = stuck && !t.after;
    const next = t.loaded || t.messages.length ? W.layout(t.messages, { read, me: s.me.id, pending: t.after ? [] : t.pending }) : [];
    const nodes = next.map((x) => {
      const sign = x.kind === "message" ? JSON.stringify([x.m, x.continued]) : x.kind === "pending" ? JSON.stringify([x.p.text, x.p.state, x.p.error]) : x.label;
      const had = drawn.get(x.key);
      if (had && had.sign === sign) return had;
      return { key: x.key, sign, node: x.kind === "day" ? el("li", { class: "day" }, el("span", {}, x.label)) : x.kind === "new" ? el("li", { class: "new" }, el("span", {}, "New")) : x.kind === "message" ? messageNode(x.m, x.continued, t) : pendingNode(x.p) };
    });
    drawn.clear();
    for (const n of nodes) drawn.set(n.key, n);
    // only what is new is put in, so a screen reader hears that and nothing else, and a video goes on playing
    const keepers = new Set(nodes.map((n) => n.node));
    for (const n of [...items.children]) if (!keepers.has(n)) n.remove();
    nodes.forEach((n, i) => items.children[i] !== n.node && items.insertBefore(n.node, items.children[i] ?? null));
    if (end) toEnd();
  }
  function changed() {
    const ch = c();
    const name = ch ? W.titleOf(ch, s.me.id) : "";
    title.textContent = root ? "Thread" : name;
    sub.textContent = !ch ? "" : root ? name : W.isDirect(ch) ? (ch.kind === "dm" && ch.members?.some((m) => m.id !== s.me.id && s.online.has(m.id)) ? "Here now" : "") : ch.topic || `${ch.memberCount} ${ch.memberCount === 1 ? "person" : "people"}`;
    sub.hidden = !sub.textContent;
    desktop.href = `foundation://chat/${channel}/${seq ?? Math.max(1, ch?.lastSeq ?? 1)}`;
    desktop.hidden = !ch;
    const why = !ch ? "" : ch.archivedAt ? "This channel is archived." : s.me.role === "viewer" && !ch.me ? "View only: your account can't write here." : null;
    if (why !== null) foot.replaceChildren(el("p", { class: "quiet pad" }, why));
    else if (!foot.contains(composer.node)) foot.replaceChildren(composer.node);
    if (gone || (t.loaded && !ch)) items.replaceChildren(el("li", { class: "empty" }, el("p", {}, gone ?? "This conversation isn't open to you any more."), el("a", { class: "button", href: "/m" }, "All conversations")));
    else if (t.loaded && !t.messages.length && !t.pending.length) items.replaceChildren(el("li", { class: "empty" }, el("p", {}, "Nothing has been said here yet.")));
  }

  // ---- where the reader is ----
  const toEnd = () => {
    box.scrollTop = box.scrollHeight;
  };
  async function toLatest() {
    stuck = true;
    unseen = 0;
    if (t.after) Object.assign(t, await get("limit=50", true));
    draw();
    toEnd();
    scrolled();
  }
  function scrolled() {
    const under = box.scrollHeight - box.scrollTop - box.clientHeight;
    stuck = under < 64;
    if (stuck && !t.after) unseen = 0;
    latest.hidden = !t.after && under < box.clientHeight && !unseen;
    latest.replaceChildren(icon("down"), unseen ? `${unseen} new` : "Latest");
    if (box.scrollTop < 400 && t.before) void older();
    if (under < 400 && t.after) void newer();
    look();
  }
  let looked;
  /** in view for half a second, by someone looking: read */
  function look() {
    clearTimeout(looked);
    if (!left) looked = setTimeout(mark, 500);
  }
  async function mark() {
    const ch = c();
    if (left || !ch || !t.loaded || !looking()) return;
    const last = t.messages.at(-1)?.seq ?? 0;
    let body;
    if (!root) {
      const bottom = box.getBoundingClientRect().bottom + 8;
      const upTo = stuck && !t.after ? ch.lastSeq : Number([...items.querySelectorAll("[data-seq]")].reverse().find((x) => x.getBoundingClientRect().bottom <= bottom)?.dataset.seq ?? 0);
      body = { seq: upTo };
    } else {
      if (!stuck || last <= t.marked) return;
      // a thread read is a thread read: what else is new in the channel stays new
      const here = t.messages.filter((m) => m.seq > ch.me?.readSeq).length;
      body = ch.me && here === ch.lastSeq - ch.me.readSeq ? { seq: ch.lastSeq } : { seq: last, root };
    }
    // someone who isn't in this channel has no mark here: they say once how far they read, so nothing in it is told again
    if (ch.me ? body.seq <= ch.me.readSeq && !(body.seq >= ch.lastSeq && ch.me.mentions) : body.seq <= t.marked) return;
    t.marked = ch.me ? last : body.seq;
    try {
      const { me } = await api(channelApi(channel, "/read"), body);
      if (me) Object.assign(ch, { me, unread: me.readSeq >= ch.lastSeq ? 0 : Math.min(ch.unread, ch.lastSeq - me.readSeq) });
    } catch {
      t.marked = 0;
    }
  }

  // ---- what is loaded ----
  async function get(query, whole) {
    const got = await api(channelApi(channel, `/messages?${query}`));
    t.messages = whole ? got.messages : W.merge(t.messages, got.messages);
    t.loaded = true;
    return got;
  }
  const once = (f) => async () => {
    if (busy) return;
    busy = true;
    try {
      await f();
    } catch (e) {
      failed(e);
    }
    busy = false;
  };
  const older = once(async () => {
    const got = await get(`before=${t.messages[0].seq}&limit=50`);
    t.before = got.before;
    const from = box.scrollHeight - box.scrollTop;
    quietly(draw);
    box.scrollTop = box.scrollHeight - from;
  });
  const newer = once(async () => {
    const got = await get(`after=${t.messages.at(-1).seq}&limit=50`);
    t.after = got.after;
    const at = box.scrollTop;
    quietly(draw);
    box.scrollTop = at;
  });
  /** history being brought in is not news: a screen reader isn't told of it */
  function quietly(f) {
    items.setAttribute("aria-busy", "true");
    f();
    requestAnimationFrame(() => items.removeAttribute("aria-busy"));
  }
  async function enter() {
    changed();
    composer.enter();
    // what was here before is shown at once, and brought up to date
    if (t.loaded && !seq && !t.after) {
      draw();
      toEnd();
    }
    try {
      if (root) await get(`root=${root}`, true);
      else if (seq) {
        const { messages } = await api(channelApi(channel, `/messages?seq=${seq}`));
        // what was linked to is a reply: it is read in its thread
        if (messages[0]?.root) return left || go(`${W.talkPath(channel, messages[0].root)}`, true);
        Object.assign(t, await get(`around=${seq}&limit=50`, true));
      } else {
        const ch = c(), far = ch?.me && ch.unread > 40;
        Object.assign(t, await get(far ? `around=${ch.me.readSeq + 1}&limit=80` : "limit=50", true));
        if (!far) t.after = false;
      }
      if (root && !t.messages.length) gone = "This thread isn't here any more.";
    } catch (e) {
      if (left) return;
      if (e.status === 403 || e.status === 404) gone = "This conversation isn't open to you. Someone in it can add you.";
      else if (!t.messages.length) gone = e.message;
      return changed();
    }
    if (left) return;
    quietly(draw);
    changed();
    const to = (flash && items.querySelector(`[data-seq="${Number(flash)}"]`)) || (!root && items.querySelector(".new"));
    if (to) {
      stuck = false;
      to.scrollIntoView({ block: flash ? "center" : "start" });
      if (flash) to.classList.add("is-found");
      if (!flash) box.scrollTop -= 24;
    } else toEnd();
    flash = null;
    scrolled();
  }

  function put(messages) {
    const last = t.messages.at(-1)?.seq ?? 0;
    const here = messages.filter((m) => m.channel === channel && (root ? m.id === root || m.root === root : !m.root) && (!t.after || m.seq <= last));
    if (!here.length || !t.loaded) return;
    if (!stuck) unseen += here.filter((m) => m.seq > last && m.author.id !== s.me.id).length;
    t.messages = W.merge(t.messages, here);
    draw();
    scrolled();
  }
  function settle(rid, m) {
    for (const p of t.pending) if (p.id === rid) p.files.forEach((f) => URL.revokeObjectURL(f.local));
    t.pending = t.pending.filter((p) => p.id !== rid);
    put([m]);
  }
  async function deliver(p) {
    Object.assign(p, { state: "sending", error: null });
    if (!left) draw();
    try {
      const files = await Promise.all(p.files.map((f) => f.sent()));
      const { message } = await api(channelApi(channel, "/messages"), { text: p.text, files, request_id: p.id, ...(root ? { root } : {}) });
      settle(p.id, message);
    } catch (e) {
      Object.assign(p, { state: "failed", error: e.message });
      if (!left) draw();
    }
  }
  function pendingNode(p) {
    const failed = p.state === "failed";
    return el("li", { class: "msg is-pending" + (failed ? " is-failed" : "") }, face(s.me), el("div", { class: "msg-main" }, el("div", { class: "msg-head" }, el("strong", {}, s.me.name), el("small", {}, failed ? "Not sent" : "Sending…")), el("div", { class: "words" }, words(p.text)), p.files.map((f) => fileNode(f.view())),
      failed ? el("div", { class: "again" }, el("p", {}, p.error), el("button", { type: "button", class: "button", onclick: () => deliver(p) }, "Send again"), el("button", { type: "button", class: "button", onclick: () => ((t.pending = t.pending.filter((x) => x !== p)), draw(), changed()) }, "Discard")) : null));
  }
  function messageNode(m, continued) {
    if (m.type === "system") return el("li", { class: "line", "data-seq": m.seq }, m.text);
    const open = () => sheet(m, t, { edit: () => composer.edit(m), put: (x) => put([x]) });
    const mine = (r) => r.by.includes(s.me.name);
    const main = el("div", { class: "msg-main" },
      continued ? null : el("div", { class: "msg-head" }, el("strong", {}, m.author.name), el("time", { datetime: new Date(m.createdAt).toISOString() }, W.timeOf(m.createdAt)), m.pinned ? el("small", {}, "Pinned") : null),
      m.deletedAt ? el("p", { class: "quiet" }, "This message was removed.") : [
        m.text ? el("div", { class: "words" }, words(m.text), m.editedAt ? el("small", {}, "Edited") : null) : null,
        m.place ? placeNode(m.place) : null,
        m.files.map(fileNode),
        (m.previews ?? []).map(preview),
      ],
      m.reactions.length ? el("div", { class: "reactions" }, m.reactions.map((r) => el("button", { type: "button", "aria-pressed": String(mine(r)), "aria-label": `${r.emoji} from ${r.by.join(", ")}`, onclick: () => react(m, r.emoji, (x) => put([x])) }, r.emoji, el("span", {}, String(r.by.length))))) : null,
      !root && m.replyCount ? el("a", { class: "replies", href: W.talkPath(channel, m.id) }, `${m.replyCount} ${m.replyCount === 1 ? "reply" : "replies"}`, m.lastReplyAt ? el("time", {}, W.shortTime(m.lastReplyAt)) : null) : null,
      m.deletedAt ? null : iconButton("more", `More for ${m.author.name}'s message`, open, { "data-more": true }));
    return el("li", { class: "msg" + (continued ? " is-continued" : ""), "data-seq": m.seq, onclick: (e) => {
      if (m.deletedAt || e.target.closest("a, button, video, audio, pre") || String(getSelection())) return;
      open();
    } }, continued ? null : face(m.author), main);
  }

  const size = new ResizeObserver(() => stuck && !t.after && toEnd());
  size.observe(items);
  size.observe(box);
  return {
    enter, changed, look,
    title: c() ? W.titleOf(c(), s.me.id) : "",
    message: (m, rid) => {
      if (rid && t.pending.some((p) => p.id === rid)) settle(rid, m);
      else put([m]);
    },
    catchUp: async (since) => {
      if (!t.loaded || !since) return;
      if (root) return void (await get(`root=${root}`, true), draw());
      const got = await api(channelApi(channel, `/messages?since=${Math.max(0, Math.round(since) - 10_000)}&limit=200`));
      if (got.after && !t.after) return void (Object.assign(t, await get("limit=50", true)), draw());
      put(got.messages);
    },
    leave: () => {
      left = true;
      clearTimeout(looked);
      size.disconnect();
      composer.leave();
    },
    node: el("div", { class: "screen" }, el("header", {}, iconButton("back", "Back", () => back(root ? W.talkPath(channel) : "/m")), el("div", { class: "head-main" }, title, sub), desktop), box, latest, foot),
  };
}

const mineIn = (m, emoji) => m.reactions.some((r) => r.emoji === emoji && r.by.includes(s.me.name));
async function react(m, emoji, done) {
  try {
    done((await api(`/api/chat/messages/${m.id}/react`, { emoji, on: !mineIn(m, emoji) })).message);
  } catch (e) {
    failed(e);
  }
}

/** what can be done with a message */
function sheet(m, t, on) {
  const d = $("sheet");
  const mine = m.author.id === s.me.id;
  const row = (name, words, run) => el("button", { type: "button", class: "sheet-row", onclick: run }, icon(name), words);
  const pick = (emoji) => (d.close(), react(m, emoji, on.put));
  const any = el("input", { class: "field", type: "text", placeholder: "Another emoji, from your keyboard", "aria-label": "React with another emoji", autocomplete: "off", oninput: () => {
    const e = W.firstEmoji(any.value);
    if (e) pick(e);
  } });
  const remove = () => d.replaceChildren(
    el("h2", {}, "Remove this message?"),
    el("p", {}, "It goes for everyone here. Its files stay in the archive."),
    el("div", { class: "sheet-foot" }, el("button", { type: "button", class: "button", onclick: () => d.close() }, "Keep it"), el("button", { type: "button", class: "button is-bad", onclick: async () => {
      d.close();
      try {
        on.put((await api(`/api/chat/messages/${m.id}`, { confirm: true }, "DELETE")).message);
      } catch (e) {
        failed(e);
      }
    } }, "Remove")));
  d.setAttribute("aria-label", `${m.author.name}'s message`);
  const offered = [
    el("div", { class: "quick" }, QUICK.map((e) => el("button", { type: "button", "aria-label": `React with ${e}`, "aria-pressed": String(mineIn(m, e)), onclick: () => pick(e) }, e))),
    any,
    t.root || m.root ? null : row("thread", "Reply in a thread", () => go(W.talkPath(m.channel, m.id))),
    m.text ? row("copy", "Copy the words", () => (d.close(), navigator.clipboard.writeText(m.text).then(() => say("Copied"), () => say("This browser didn't let ChatForm copy.")))) : null,
    mine && m.type === "text" ? row("edit", "Edit", () => (d.close(), on.edit())) : null,
    mine ? row("remove", "Remove", remove) : null,
  ];
  d.replaceChildren(...offered.filter(Boolean));
  d.showModal();
}
for (const id of ["sheet", "picture"]) $(id).addEventListener("click", (e) => e.target === $(id) && $(id).close());

// ---------- the composer ----------

/** a picture too large for this server is made smaller here; anything else goes as it is */
async function prepared(file) {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const to = W.smaller({ type: file.type, size: file.size, w: img.naturalWidth, h: img.naturalHeight }, FILE_MAX);
    if (!to) return file;
    const canvas = el("canvas", { width: to.w, height: to.h });
    const pen = canvas.getContext("2d");
    const made = async (type) => {
      if (type === "image/jpeg") {
        pen.fillStyle = "#fff";
        pen.fillRect(0, 0, to.w, to.h);
      }
      pen.drawImage(img, 0, 0, to.w, to.h);
      return new Promise((done) => canvas.toBlob(done, type, 0.86));
    };
    let blob = await made(file.type === "image/png" ? "image/png" : "image/jpeg");
    if (blob && blob.size > FILE_MAX) blob = await made("image/jpeg");
    return blob ? new File([blob], file.name.replace(/\.[^.]*$/, "") + (blob.type === "image/png" ? ".png" : ".jpg"), { type: blob.type }) : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
function attachment(file) {
  const a = { name: file.name || "photo.jpg", mime: file.type || "application/octet-stream", size: file.size, local: URL.createObjectURL(file), id: null, up: null };
  const upload = async () => {
    const f = await prepared(file);
    if (f.size > FILE_MAX) throw new Said(`${a.name} is ${W.bytes(f.size)}. A file here holds at most ${W.bytes(FILE_MAX)}.`, 413);
    const got = await ask(`/api/files?board=chat&name=${encodeURIComponent(f.name || a.name)}`, { method: "POST", headers: { "content-type": f.type || "application/octet-stream" }, body: f }, 120_000);
    return (a.id = got.file.id);
  };
  // on its way as soon as it is picked; one that failed is tried again with the message
  a.sent = () => (a.up ??= upload().catch((e) => {
    a.up = null;
    throw e;
  }));
  a.view = () => a;
  a.sent().catch(() => {});
  return a;
}

function makeComposer(t, on) {
  const key = drafts.key(t);
  let tray = [], editing = null, picks = [], at = 0;
  const list = el("ul", { class: "picks", id: "picks", role: "listbox", "aria-label": "People to mention", hidden: true });
  const files = el("ul", { class: "tray", hidden: true });
  const note = el("div", { class: "editing", hidden: true }, el("span", {}, "Editing your message"), el("button", { type: "button", class: "button", onclick: () => stop() }, "Cancel"));
  const field = el("textarea", { class: "field", rows: "1", placeholder: "Message", "aria-label": "Message", autocapitalize: "sentences", "aria-controls": "picks", "aria-autocomplete": "list" });
  const chooser = (more) => el("input", { type: "file", hidden: true, tabindex: "-1", onchange: (e) => (add([...e.target.files]), (e.target.value = "")), ...more });
  const any = chooser({ multiple: true }), photo = chooser({ accept: "image/*", capture: "environment" });
  const plus = iconButton("plus", "Add pictures or files", () => any.click());
  const camera = iconButton("camera", "Take a photo", () => photo.click());
  const send = el("button", { type: "submit", class: "icon send", "aria-label": "Send", onmousedown: (e) => e.preventDefault() }, icon("send"));
  const node = el("form", { class: "compose", onsubmit: (e) => (e.preventDefault(), void submit()) }, list, note, files, any, photo, el("div", { class: "bar" }, plus, camera, field, send));

  function add(more) {
    for (const f of more) {
      if (tray.length >= 12) return say("A message holds at most 12 files.");
      tray.push(attachment(f));
    }
    draw();
  }
  function draw() {
    files.hidden = !tray.length;
    files.replaceChildren(...tray.map((a) => el("li", {}, a.mime.startsWith("image/") ? el("img", { src: a.local, alt: "" }) : icon("file"), el("span", {}, a.name), iconButton("close", `Leave out ${a.name}`, () => ((tray = tray.filter((x) => x !== a)), draw())))));
    const words = field.value.trim();
    send.disabled = !words && !tray.length;
    camera.hidden = !!field.value || !!editing;
    plus.hidden = !!editing;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight + 2, 160)}px`;
  }
  function suggest() {
    const ask = W.asking(field.value, field.selectionStart);
    picks = ask ? W.matching(ask.query, s.people, s.me.id) : [];
    at = 0;
    list.hidden = !picks.length;
    list.replaceChildren(...picks.map((p, i) => el("li", { role: "option", id: `pick-${i}`, "aria-selected": String(i === at), onmousedown: (e) => e.preventDefault(), onclick: () => take(p) }, p.color ? face(p) : el("span", { class: "face is-channel", "aria-hidden": "true" }, "@"), el("strong", {}, p.name), el("small", {}, `@${p.handle}`))));
    mark();
  }
  function mark() {
    [...list.children].forEach((x, i) => x.setAttribute("aria-selected", String(i === at)));
    if (picks.length) field.setAttribute("aria-activedescendant", `pick-${at}`);
    else field.removeAttribute("aria-activedescendant");
  }
  function take(p) {
    const ask = W.asking(field.value, field.selectionStart);
    if (!ask) return;
    const next = W.complete(field.value, ask, field.selectionStart, p.handle);
    field.value = next.text;
    field.setSelectionRange(next.caret, next.caret);
    field.focus();
    typed();
  }
  function typed() {
    if (!editing) keep.set(key, field.value);
    draw();
    suggest();
  }
  function stop() {
    editing = null;
    note.hidden = true;
    field.value = keep.get(key) ?? "";
    draw();
    suggest();
  }
  async function submit() {
    const text = field.value.trim();
    if (editing) {
      const m = editing;
      if (text && text !== m.text) {
        try {
          on.edited((await api(`/api/chat/messages/${m.id}`, { text })).message);
        } catch (e) {
          return failed(e);
        }
      }
      return stop();
    }
    if (!text && !tray.length) return;
    const p = { id: requestId(), text, files: tray, state: "sending", error: null };
    tray = [];
    field.value = "";
    typed();
    on.sent(p);
  }
  field.addEventListener("input", typed);
  field.addEventListener("keydown", (e) => {
    if (picks.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      at = (at + (e.key === "ArrowDown" ? 1 : picks.length - 1)) % picks.length;
      return mark();
    }
    if (picks.length && (e.key === "Tab" || e.key === "Enter")) return e.preventDefault(), take(picks[at]);
    if (e.key === "Escape") return picks.length ? ((picks = []), (list.hidden = true), mark()) : editing && stop();
    // a phone's return key is a new line, as in its other apps; a keyboard's sends
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) (e.preventDefault(), void submit());
  });
  field.addEventListener("paste", (e) => {
    if (e.clipboardData.files.length) (e.preventDefault(), add([...e.clipboardData.files]));
  });
  return {
    node,
    enter: () => ((field.value = keep.get(key) ?? ""), draw()),
    leave: () => editing && stop(),
    edit: (m) => {
      editing = m;
      note.hidden = false;
      field.value = m.text;
      draw();
      field.focus();
    },
  };
}

// ---------- being told ----------

/** what this phone keeps for its person: drafts, and that this phone was turned on by them */
const keep = {
  get: (k) => {
    try {
      return localStorage.getItem(`chatform:${k}`);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      if (v) localStorage.setItem(`chatform:${k}`, v);
      else localStorage.removeItem(`chatform:${k}`);
    } catch {
      /* a private window keeps nothing */
    }
  },
  clear: () => {
    for (const k of Object.keys(localStorage)) if (k.startsWith("chatform:")) localStorage.removeItem(k);
  },
};
const DEVICE = /iPhone|Android.*Mobile/.test(navigator.userAgent) ? "phone" : "device";
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const canTell = () => W.pushHere({ secure: isSecureContext, worker: "serviceWorker" in navigator, push: "PushManager" in window, permission: "Notification" in window ? Notification.permission : "unsupported", agent: navigator.userAgent, touch: navigator.maxTouchPoints, installed: installed() });
const hereNow = () => s.reach?.devices.find((d) => d.here);
let install = null;
addEventListener("beforeinstallprompt", (e) => (e.preventDefault(), (install = e), s.view?.changed?.()));

async function subscribed(make) {
  const reg = make ? await navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready) : await navigator.serviceWorker?.getRegistration("/");
  let sub = await reg?.pushManager.getSubscription();
  const key = Uint8Array.from(atob(s.reach.pushKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const had = sub && new Uint8Array(sub.options.applicationServerKey ?? []);
  if (sub && (had.length !== key.length || had.some((b, i) => b !== key[i]))) {
    // made for another server's key: this one couldn't wake it
    await sub.unsubscribe();
    sub = null;
  }
  return sub ?? (make ? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
}
const addDevice = async (sub) => {
  s.reach = await api("/api/chat/reach/devices", { address: sub.endpoint, label: W.deviceLabel(navigator.userAgent, navigator.maxTouchPoints) });
  keep.set("told", s.me.id);
};
async function tellHere(on) {
  if (!on) {
    const sub = await subscribed(false), here = hereNow();
    s.reach = await api("/api/chat/reach/devices/remove", { id: here?.id, address: sub?.endpoint });
    await sub?.unsubscribe();
    return keep.set("told", "");
  }
  // asked first, while the press still counts
  if ((await Notification.requestPermission()) !== "granted") throw new Said(W.hereDetail("blocked", false), 0);
  await addDevice(await subscribed(true));
}
async function loadReach() {
  s.reach = await api("/api/chat/reach");
  // signed in again on a phone its person had turned on: it is on again, for them and nobody else
  if (!hereNow() && keep.get("told") === s.me.id && canTell() === "yes" && Notification.permission === "granted") {
    const sub = await subscribed(false);
    if (sub) await addDevice(sub);
  }
  s.view?.changed?.();
}
navigator.serviceWorker?.addEventListener("message", (e) => {
  if (e.data?.t !== "foundation:open") return;
  const url = new URL(e.data.url, location.origin);
  if (url.origin !== location.origin) return;
  if (/^\/m(\/|$)/.test(url.pathname)) void goFromList(url.pathname);
  else location.assign(url.pathname);
});

function settingsView() {
  const body = el("div", { class: "scroll settings" });
  let busy = false;
  const run = (what) => {
    if (busy) return;
    busy = true;
    void what().catch(failed).finally(() => ((busy = false), changed()));
  };
  const save = (prefs) => run(async () => (s.reach = await api("/api/chat/reach", { prefs })));
  const row = (name, detail, ...controls) => el("section", {}, el("h2", {}, name), detail ? el("p", {}, detail) : null, ...controls);
  const toggle = (label, on, change, disabled) => el("button", { type: "button", role: "switch", class: "switch", "data-key": label, "aria-checked": String(on), "aria-label": label, disabled, onclick: () => change(!on) }, el("span"));
  const button = (words, onclick, more) => el("button", { type: "button", class: "button", "data-key": words, onclick, ...more }, words);
  function changed() {
    const r = s.reach;
    // just signed out from here
    if (!s.me) return;
    if (!r) return body.replaceChildren(el("p", { class: "quiet pad" }, "Reading your settings…"));
    const can = canTell(), here = hereNow(), q = r.prefs.quiet, paused = r.prefs.pausedUntil > Date.now();
    const mail = r.mail.state === "needs-setup" ? "This server can't send email yet: an admin adds a mail key first."
      : r.mail.state === "needs-address" ? "This server has no address an email could bring you back to: it needs a public https one."
      : r.prefs.email ? `To ${r.mail.address}: when you're asked into a huddle and aren't here, and when a mention or a direct message has waited ten minutes. At most one an hour for messages.`
      : "Off. Nothing from ChatForm is emailed to you.";
    const time = (label, key) => el("input", { type: "time", class: "field", "aria-label": label, "data-key": label, value: W.clock(q[key]), onchange: (e) => {
      const m = W.minutesOf(e.target.value);
      if (m !== null) save({ quiet: key === "from" ? W.quietHere(m, q.to) : W.quietHere(q.from, m) });
    } });
    redraw(body, [
      row(`Tell me on this ${DEVICE}`, W.hereDetail(can, !!here),
        can === "yes" || here ? toggle(`Tell me on this ${DEVICE}`, !!here, (on) => run(() => tellHere(on))) : null,
        here ? button("Try it", () => run(async () => {
          const { told } = await api("/api/chat/reach/devices/test", {});
          say(told ? `Told ${told} device${told === 1 ? "" : "s"}. It shows in a moment.` : "No device could be reached. Turn it off and on again.");
        })) : null,
        install ? button("Put Foundation on your Home Screen", () => (install.prompt(), (install = null), changed())) : null),
      ...r.devices.filter((d) => !d.here).map((d) => row(d.label, d.toldAt ? `Last told ${W.dayLabel(d.toldAt)}, ${W.timeOf(d.toldAt)}` : `Added ${W.dayLabel(d.createdAt)}`, button("Stop", () => run(async () => (s.reach = await api("/api/chat/reach/devices/remove", { id: d.id }))), { "data-key": d.id, "aria-label": `Stop telling ${d.label}` }))),
      row("Email me", mail, toggle("Email me", r.mail.state === "ready" && r.prefs.email, (on) => save({ email: on }), r.mail.state !== "ready")),
      r.mail.state === "ready" && r.prefs.email ? row("Their words in the email", r.prefs.words ? "On. The words then also sit in your mailbox." : "Off. An email says who and where, with a link back.", toggle("Their words in the email", r.prefs.words, (on) => save({ words: on }))) : null,
      row("Quiet hours", q ? "Your devices wait until these are over. A huddle you're asked into then isn't shown late; it still goes to your email." : "Off. Your devices tell you at any hour.",
        toggle("Quiet hours", !!q, (on) => save({ quiet: on ? W.quietHere(W.NIGHT.from, W.NIGHT.to) : null })),
        q ? el("div", { class: "hours" }, time("Quiet from", "from"), el("span", {}, "to"), time("Quiet until", "to")) : null),
      row("Pause", paused ? `Your devices wait until ${W.dayLabel(r.prefs.pausedUntil) === "Today" ? "" : "tomorrow, "}${W.timeOf(r.prefs.pausedUntil)}.` : "Hold everything your devices tell you for an hour.",
        paused ? button("Resume", () => save({ pausedUntil: null })) : button("For an hour", () => save({ pausedUntil: Date.now() + 3_600_000 }))),
      row("Signed in", `${s.me.name}, ${s.me.email}`, button("Sign out", () => run(async () => {
        const sub = s.reach && "serviceWorker" in navigator ? await subscribed(false).catch(() => null) : null;
        await api("/auth/logout", {});
        await sub?.unsubscribe().catch(() => {});
        keep.clear();
        signedOut();
      }))),
    ].filter(Boolean));
  }
  changed();
  return {
    changed,
    title: "Settings",
    enter: () => void loadReach().catch(failed),
    node: el("div", { class: "screen" }, el("header", {}, iconButton("back", "Back", () => back("/m")), heading("Settings")), body),
  };
}

// ---------- the screen ----------

/** the page is as tall as what the keyboard leaves, so the composer sits on it */
function fit() {
  const v = visualViewport;
  if (!v || Math.abs(v.scale - 1) > 0.01) return;
  const root = document.documentElement;
  root.style.setProperty("--tall", `${Math.round(v.height)}px`);
  root.style.setProperty("--top", `${Math.round(v.offsetTop)}px`);
  root.classList.toggle("is-typing", document.activeElement?.matches("textarea, input") && screen.height - v.height > 240);
}
visualViewport?.addEventListener("resize", fit);
visualViewport?.addEventListener("scroll", fit);
fit();

async function start() {
  try {
    await load();
  } catch (e) {
    if (e.status === 401) return show();
    $("view").replaceChildren(el("div", { class: "door" }, heading("ChatForm"), el("p", {}, e.message), el("button", { type: "button", class: "button is-primary", onclick: () => void start() }, "Try again")));
    return;
  }
  line.heard = serverNow();
  underneath();
  show();
  connect();
  void loadReach().catch(() => {});
}
void start();
