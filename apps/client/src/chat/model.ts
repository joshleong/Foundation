/**
 * ChatForm's store: one per window, outside React (read with `useChat`), fed by `/api/chat` and by the one
 * `/chat` socket this window opens once someone is signed in. Everything that changes anything goes over
 * HTTP (docs/chatform.md §2.3); the socket says what's passing (protocol `ChatEvent`).
 *
 *  - **The list** (`/api/chat`): channels with my membership and unread, people, agents, who's online. The
 *    top bar's badge is worked out from it (logic `chatTotals`), so it's right even when ChatForm isn't open.
 *  - **Catch-up**: `rev` counts up by one per event on a connection. A gap, or a reconnect, means the list
 *    is fetched again and the open channel `since` the last event this window saw; other channels' pages
 *    are dropped and fetched again when opened.
 *  - **Sending**: a message is drawn at once as pending under its `request_id`; the POST's answer or the
 *    socket's echo (whichever comes first) takes its place (logic `settlePending`). A failure keeps it,
 *    marked, with Retry (the same request id: the server answers a retry with the first result).
 *  - **Reading**: `markRead` is called by the place when the channel is open, the window has focus and the
 *    newest message is in view; it moves my mark to the newest seq at once and tells the server.
 *  - The socket reconnects with backoff (1 s doubling to 30 s); a server without ChatForm (404) is
 *    *unavailable* and asked again a minute later.
 *  - **Which server**: Foundation's own, unless this device points ChatForm at a chat server (chat/server.ts).
 *    Then every call here goes there under that server's own sign-in: `remote` is true, `account` is who this
 *    device is there, `features` what that server has, and the status is *signin* until someone signs in.
 */

import { catchUpPlan, caughtUp, heard, type Heard, mergeCaught, neverHeard, owedSince, pageCovers, singleFlight } from "./catchUpLogic";
import { placeWords } from "./logic";
import { FLOWFORM } from "../backend/line";
import { placeHref } from "../today/noticesLogic";
import { chatCan, chatLimited } from "./serverLogic";
import { useSyncExternalStore } from "react";
import {
  CHAT_TYPING_MS,
  chatUnread,
  type ChatAgentRef,
  type ChatChannel,
  type ChatChannelKind,
  type ChatChannelView,
  type ChatEvent,
  type ChatFileEntry,
  type ChatSaved,
  type ChatMessage,
  type ChatPage,
  type ChatParty,
  type ChatSay,
  type WhereBoard,
} from "@foundation/protocol";
import { ApiError } from "../lib/api";
import { fetchCapabilities, onCapabilities } from "../lib/capabilities";
import { CHAT_FLOWFORM, CHAT_REMOTE, CHAT_SERVER_NAME, chatApi as api, chatAuthHeaders as authHeaders, chatBearer, chatConfig, chatSignOut, claimChatSession, chatUrl as serverUrl, chatWho, forgetChatBearer, openChatSocket as openSocket, type ChatAccount } from "./server";
import { loadWhereabouts, setChatWhereabouts, setWhereabouts } from "../lib/whereabouts";
import { clearImageCache } from "../lib/imageCache";
import { bumpRoot, failPending, mergeMessages, requestId, retryPending, settlePending, toggleReaction, upsertMessage, type PendingMessage } from "./logic";

export interface ChatTimeline {
  /** top-level messages, oldest first */
  messages: ChatMessage[];
  /** there are older / newer messages than these on the server */
  before: boolean;
  after: boolean;
  loading: boolean;
}

export interface ChatThread {
  channel: string;
  root: ChatMessage | null;
  replies: ChatMessage[];
  loading: boolean;
  loaded: boolean;
}

export interface Typist {
  channel: string;
  root: string | null;
  party: ChatParty;
  until: number;
}

export type ChatStatus = "off" | "connecting" | "live" | "offline" | "unavailable" | "signin";

export interface ChatState {
  status: ChatStatus;
  /** why it isn't live, in a sentence */
  why: string;
  /** the list has been fetched at least once */
  loaded: boolean;
  me: { id: string; name: string } | null;
  /** ChatForm is on a chat server of its own (chat/server.ts), not the Foundation server */
  remote: boolean;
  /** on a chat server: who this device is signed in as there */
  account: ChatAccount | null;
  /** on a chat server: what of ChatForm it says it has (null: it doesn't say) */
  features: string[] | null;
  channels: Record<string, ChatChannelView>;
  people: ChatParty[];
  agents: ChatAgentRef[];
  online: string[];
  timelines: Record<string, ChatTimeline>;
  /** by root message id */
  threads: Record<string, ChatThread>;
  pending: PendingMessage[];
  typing: Typist[];
  /** what I kept for later (message id → when), once the Saved list has been read; null until then */
  saved: Record<string, number> | null;
}

const EMPTY: ChatState = { status: "off", why: "", loaded: false, me: null, remote: CHAT_REMOTE, account: null, features: null, channels: {}, people: [], agents: [], online: [], timelines: {}, threads: {}, pending: [], typing: [], saved: null };

let state: ChatState = EMPTY;
const subs = new Set<() => void>();

function set(next: Partial<ChatState> | ((s: ChatState) => Partial<ChatState>)) {
  const patch = typeof next === "function" ? next(state) : next;
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}

export const getChat = () => state;

/** signing out of a chat server (or being signed out): the pictures this device kept from it go too */
function forgetChatPictures() {
  if (CHAT_REMOTE) void clearImageCache();
}

const eventSubs = new Set<(ev: ChatEvent) => void>();
/** hear every event once the store has taken it (the bell and "being told": chat/notify.ts) */
export function onChatEvent(fn: (ev: ChatEvent) => void): () => void {
  eventSubs.add(fn);
  return () => void eventSubs.delete(fn);
}

const bridgeSubs = new Set<(b: Extract<ChatEvent, { t: "bridge" }>["bridge"]) => void>();
/** hear a bridge's state as the server publishes it (`{t:"bridge"}` on the chat socket) */
export function onBridge(fn: (b: Extract<ChatEvent, { t: "bridge" }>["bridge"]) => void): () => void {
  bridgeSubs.add(fn);
  return () => void bridgeSubs.delete(fn);
}

function subscribe(fn: () => void) {
  subs.add(fn);
  return () => void subs.delete(fn);
}

/** follow the store outside React (chat/notify.ts) */
export const subscribeChat = subscribe;

export function useChat(): ChatState {
  return useSyncExternalStore(subscribe, getChat);
}

// ---------------------------------------------------------------- what this window shows

/** the channel and thread on screen (for catch-up and for marking read) */
let open: { channel: string | null; thread: string | null } = { channel: null, thread: null };
export function setOpen(channel: string | null, thread: string | null) {
  open = { channel, thread };
}
export const getOpen = () => open;

// ---------------------------------------------------------------- start: the list and the socket

let started = false;
let ws: WebSocket | null = null;
let rev = -1;
let everLive = false;
let tries = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let pingTimer: ReturnType<typeof setInterval> | undefined;
/** when this window last heard from the server, and from when it still owes a catch-up (catchUpLogic.ts) */
let heardState: Heard = neverHeard;
/** the first connection has been caught up with (`catchUp`): from then on it is gaps and reconnects */
let settled = false;

/** start once someone is signed in (the top bar's button does this, so the badge is live everywhere) */
export function startChat(me?: { id: string; name: string }) {
  // on a chat server, who I am is that server's to say (its own sign-in), not the Foundation session's
  if (!CHAT_REMOTE && me && (!state.me || state.me.id !== me.id || state.me.name !== me.name)) set({ me: { id: me.id, name: me.name } });
  if (started) return;
  if (CHAT_REMOTE && !chatBearer()) {
    // one sign-in: what the Foundation sign-in earned on the chat server is collected first, once (chat/server.ts)
    if (claiming) return;
    if (!claimTried) return claimOr(() => startChat());
    if (state.status !== "signin") set({ status: "signin", why: "", loaded: false });
    return;
  }
  started = true;
  set({ status: "connecting" });
  if (CHAT_REMOTE) void startRemote();
  else void startSame();
  if (!listening) {
    listening = true;
    window.addEventListener("online", () => {
      if (state.status === "offline") {
        tries = 0;
        clearTimeout(retryTimer);
        if (state.loaded) connect();
        else later();
      }
    });
  }
}
let listening = false;

/**
 * On the Foundation server itself: first what kind of server it says it is. One that shares only grids and ChatForm
 * (apps/chatserver) has only the parts of ChatForm it lists, at this address as at any other, so nothing it lacks
 * (huddles, agents, sharing, saved, exports) is offered or asked of it. Known before the list is drawn; and if the
 * server could not say yet, heard when it does.
 */
async function startSame() {
  if (!hearing) {
    hearing = true;
    onCapabilities((c) => void limitTo(c.grids));
  }
  await limitTo((await fetchCapabilities()).grids);
  if (await loadList()) connect();
}
let hearing = false;
async function limitTo(grids: "all" | "sync") {
  if (state.remote || !chatLimited(CHAT_REMOTE, grids)) return;
  set({ remote: true });
  await api<{ features?: string[] }>("/auth/config").then((c) => set({ features: c.features ?? null }), () => undefined);
}

/** on a chat server: who I am there and what it has, then the list and the socket */
async function startRemote() {
  if (!state.account) {
    try {
      const { user } = await chatWho();
      set({ account: user, me: { id: user.id, name: user.name } });
    } catch (e) {
      if (signedOut(e)) return;
      // unreachable: the list's own failure says so and tries again
    }
  }
  // flowform-server says exactly what it has: known before anything is drawn, so nothing it lacks shows for a moment
  if (!state.features && CHAT_FLOWFORM) await chatConfig().then((c) => set({ features: c.features ?? null }), () => undefined);
  if (!state.features) void chatConfig().then((c) => (set({ features: c.features ?? null }), tellWhere()), () => undefined);
  if (await loadList()) connect();
}

/** the Foundation sign-in's ChatForm session has been asked for (once a page, and once more when a sign-in there ends) */
let claimTried = false;
let claiming = false;
/** collect the chat session the Foundation sign-in earned and go in as that account, or do `otherwise` (the sign-in screen) */
function claimOr(otherwise: () => void) {
  claimTried = true;
  claiming = true;
  set({ status: "connecting", why: "" });
  void claimChatSession().then((user) => {
    claiming = false;
    if (user) chatSignedIn(user);
    else otherwise();
  });
}

/** a chat server that refuses the session: this device stops sending it and asks the person to sign in again */
function signedOut(e: unknown): boolean {
  if (!CHAT_REMOTE || !(e instanceof ApiError) || e.status !== 401) return false;
  const had = !!state.account;
  forgetChatBearer();
  forgetChatPictures();
  haltChat();
  const ended = () => set({ ...EMPTY, status: "signin", why: had ? `Your sign-in on ${CHAT_SERVER_NAME} ended. Sign in again.` : "" });
  // a newer Foundation sign-in may have earned a fresh one (an old bearer was still on this device): ask before asking the person
  if (claiming) return true;
  set(EMPTY);
  claimOr(ended);
  return true;
}

function haltChat() {
  started = false;
  clearTimeout(retryTimer);
  clearInterval(pingTimer);
  const sock = ws;
  ws = null;
  sock?.close();
  rev = -1;
  everLive = false;
  tries = 0;
  heardState = neverHeard;
  settled = false;
}

/** on a chat server: this device just signed in there (chat/ChatServer.tsx) */
export function chatSignedIn(user: ChatAccount) {
  haltChat();
  set({ ...EMPTY, account: user, me: { id: user.id, name: user.name } });
  startChat();
}

/** on a chat server: sign this device out of it (Foundation's own sign-in stays) */
export async function signOutOfChat() {
  haltChat();
  await chatSignOut();
  forgetChatPictures();
  set({ ...EMPTY, status: "signin" });
}

async function loadList(): Promise<boolean> {
  // the first thing read: until the socket says hello nothing tells this window what is said, so that is owed from here
  if (!everLive && !heardState.at) heardState = heard(heardState, Date.now(), false);
  try {
    const r = await api<{ channels: ChatChannelView[]; people: ChatParty[]; agents: ChatAgentRef[]; online: string[] }>("/api/chat");
    const channels: Record<string, ChatChannelView> = {};
    // what landed while the list was on its way is newer than the list
    for (const c of r.channels) channels[c.id] = (state.channels[c.id]?.lastSeq ?? 0) > c.lastSeq ? state.channels[c.id] : c;
    set({ channels, people: r.people ?? [], agents: r.agents ?? [], online: r.online ?? [], loaded: true, why: state.status === "unavailable" ? "" : state.why });
    if (state.status === "unavailable") set({ status: "connecting" });
    return true;
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    if (signedOut(e)) return false;
    if (status === 404) {
      set({ status: "unavailable", why: "This server doesn't have ChatForm yet.", loaded: true });
      retryTimer = setTimeout(() => void loadList().then((ok) => ok && connect()), 60_000);
      return false;
    }
    if (status === 401 || status === 403) {
      set({ status: "off", why: "Signed out." });
      started = false;
      return false;
    }
    set({ status: "offline", why: (e as Error).message });
    later();
    return false;
  }
}

function later() {
  clearTimeout(retryTimer);
  const wait = Math.min(30_000, 1000 * 2 ** tries++);
  retryTimer = setTimeout(() => {
    void (state.loaded && state.status !== "unavailable" ? Promise.resolve(true) : loadList()).then((ok) => ok && connect());
  }, wait);
}

function connect() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  if (state.status !== "live") set({ status: "connecting" });
  openSocket("/chat")
    .then((sock) => {
      ws = sock;
      sock.onmessage = (e) => {
        try {
          onEvent(JSON.parse(String(e.data)) as ChatEvent);
        } catch { /* not ours */ }
      };
      sock.onclose = () => {
        if (ws !== sock) return;
        ws = null;
        clearInterval(pingTimer);
        if (!started) return;
        set({ status: "offline", why: "The chat connection dropped; trying again." });
        later();
      };
      sock.onopen = () => {
        clearInterval(pingTimer);
        pingTimer = setInterval(() => say({ t: "ping" }), 25_000);
      };
    })
    .catch((e) => {
      if (signedOut(e)) return;
      set({ status: "offline", why: "Can't reach the chat server." });
      later();
    });
}

function say(m: ChatSay) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

// ---------------------------------------------------------------- events

function onEvent(ev: ChatEvent) {
  // the time it last heard is read BEFORE this event stamps it: a reconnect's hello owes everything since then, and
  // the first one everything since the list was asked for (`loadList`)
  const owes = ev.t === "hello" || (rev >= 0 && ev.rev !== rev + 1);
  heardState = heard(heardState, Date.now(), owes);
  if (ev.t === "hello") {
    everLive = true;
    tries = 0;
    rev = ev.rev;
    set((s) => ({ status: "live", why: "", me: s.me && s.me.id === ev.you ? s.me : { id: ev.you, name: s.me?.name ?? s.people.find((p) => p.id === ev.you)?.name ?? "" } }));
    // who is where on the grids (lib/whereabouts.ts): read now, then kept by this socket's `where`.
    // A chat server has no grids: there it stays as Foundation's own answer.
    void loadWhereabouts();
    // a chat server of its own has no grids to read: this window tells it which one it has open (again on every reconnect)
    tellWhere();
    void catchUp();
    return;
  }
  const gap = rev >= 0 && ev.rev !== rev + 1;
  rev = ev.rev;
  apply(ev);
  for (const fn of eventSubs) fn(ev);
  if (gap) void catchUp();
}

const mentionsMe = (m: ChatMessage, me: string | undefined) => !!me && (m.mentions.includes(me) || m.mentions.includes("channel") || m.mentions.includes("here"));

/**
 * The unread count. On flowform-server a message's seq is numbered across the whole server, so `lastSeq - readSeq`
 * would count other conversations' messages: there the count is the server's (`unread_count`, in the list and a
 * channel's view), counted on here as messages land (`land`), and nothing once it's read to the end.
 */
function withUnread(c: ChatChannelView): ChatChannelView {
  if (CHAT_FLOWFORM) return { ...c, unread: !c.me || c.me.readSeq >= c.lastSeq ? 0 : Math.max(0, c.unread ?? 0) };
  return { ...c, unread: chatUnread(c.lastSeq, c.me) };
}

/** a message landed (an event, or a POST's answer): wherever this window keeps it */
function land(m: ChatMessage, reqId?: string) {
  noteLanded(m);
  set((s) => {
    const out: Partial<ChatState> = { pending: settlePending(s.pending, reqId, m) };
    // the channel's list row
    const c = s.channels[m.channel];
    if (c && m.seq > c.lastSeq) {
      const mine = m.author.id === s.me?.id;
      const me = c.me ? { ...c.me, readSeq: mine ? m.seq : c.me.readSeq, mentions: c.me.mentions + (!mine && mentionsMe(m, s.me?.id) ? 1 : 0) } : null;
      const unread = CHAT_FLOWFORM && !mine ? (c.unread ?? 0) + 1 : c.unread;
      out.channels = { ...s.channels, [c.id]: withUnread({ ...c, lastSeq: m.seq, lastPostAt: m.createdAt, lastText: m.text.slice(0, 120), me, unread }) };
    }
    if (m.root) {
      const t = s.threads[m.root];
      if (t) out.threads = { ...s.threads, [m.root]: { ...t, replies: upsertMessage(t.replies, m) } };
      const tl = s.timelines[m.channel];
      if (tl) {
        const root = tl.messages.find((x) => x.id === m.root);
        if (root) out.timelines = { ...s.timelines, [m.channel]: { ...tl, messages: upsertMessage(tl.messages, bumpRoot(root, m)) } };
      }
      if (t?.root && t.root.id === m.root) out.threads = { ...(out.threads ?? s.threads), [m.root]: { ...(out.threads ?? s.threads)[m.root], root: bumpRoot(t.root, m) } };
    } else {
      const tl = s.timelines[m.channel];
      // a page around an old message doesn't take the newest: it knows there's more after it
      if (tl) out.timelines = { ...s.timelines, [m.channel]: tl.after ? tl : { ...tl, messages: upsertMessage(tl.messages, m) } };
    }
    return out;
  });
}

/** a message changed (edited, removed, reacted to, pinned, its thread moved on) */
function changed(m: ChatMessage) {
  noteLanded(m);
  set((s) => {
    const out: Partial<ChatState> = {};
    const tl = s.timelines[m.channel];
    if (tl && tl.messages.some((x) => x.id === m.id)) out.timelines = { ...s.timelines, [m.channel]: { ...tl, messages: upsertMessage(tl.messages, m) } };
    const threads = { ...s.threads };
    let touched = false;
    if (threads[m.id]) {
      threads[m.id] = { ...threads[m.id], root: m };
      touched = true;
    }
    if (m.root && threads[m.root]?.replies.some((x) => x.id === m.id)) {
      threads[m.root] = { ...threads[m.root], replies: upsertMessage(threads[m.root].replies, m) };
      touched = true;
    }
    if (touched) out.threads = threads;
    return out;
  });
}

let typingTimer: ReturnType<typeof setTimeout> | undefined;
function sweepTyping() {
  clearTimeout(typingTimer);
  const now = Date.now();
  const left = state.typing.filter((t) => t.until > now);
  if (left.length !== state.typing.length) set({ typing: left });
  if (left.length) typingTimer = setTimeout(sweepTyping, Math.max(200, Math.min(...left.map((t) => t.until)) - now + 20));
}

function apply(ev: ChatEvent) {
  switch (ev.t) {
    case "message":
      if (!state.channels[ev.message.channel]) void refreshChannel(ev.message.channel);
      land(ev.message, ev.requestId);
      // whoever said it isn't typing any more
      if (state.typing.some((t) => t.party.id === ev.message.author.id && t.channel === ev.message.channel)) set((s) => ({ typing: s.typing.filter((t) => !(t.party.id === ev.message.author.id && t.channel === ev.message.channel)) }));
      return;
    case "message-changed":
      changed(ev.message);
      return;
    case "channel": {
      const fresh = !state.channels[ev.channel.id] || !state.channels[ev.channel.id].me;
      set((s) => {
        const was = s.channels[ev.channel.id];
        return { channels: { ...s.channels, [ev.channel.id]: withUnread({ ...(was ?? { me: null, unread: 0 }), ...ev.channel, me: was?.me ?? null } as ChatChannelView) } };
      });
      // one I hadn't got (a dm someone just started with me): my membership comes with the channel's own view
      if (fresh) void refreshChannel(ev.channel.id);
      return;
    }
    case "channel-gone":
      set((s) => {
        const channels = { ...s.channels };
        delete channels[ev.channel];
        return { channels };
      });
      return;
    case "member": {
      const c = state.channels[ev.channel];
      if (ev.party.id === state.me?.id) {
        // I joined or left: the server's view of my membership comes with the channel
        if (ev.joined) void refreshChannel(ev.channel);
        else if (c) set((s) => ({ channels: { ...s.channels, [c.id]: { ...c, me: null, unread: 0 } } }));
        return;
      }
      if (!c) return;
      const members = c.members ? (ev.joined ? [...c.members.filter((m) => m.id !== ev.party.id), ev.party] : c.members.filter((m) => m.id !== ev.party.id)) : undefined;
      const had = !!c.members?.some((m) => m.id === ev.party.id);
      const memberCount = members ? members.length : Math.max(0, c.memberCount + (ev.joined ? (had ? 0 : 1) : -1));
      set((s) => ({ channels: { ...s.channels, [c.id]: { ...c, members, memberCount } } }));
      return;
    }
    case "listener": {
      const c = state.channels[ev.channel];
      if (c?.me) set((s) => ({ channels: { ...s.channels, [c.id]: { ...c, me: { ...c.me!, listener: ev.listener ?? undefined } } } }));
      return;
    }
    case "read": {
      const c = state.channels[ev.channel];
      if (!c?.me) return;
      set((s) => ({ channels: { ...s.channels, [c.id]: withUnread({ ...c, me: { ...c.me!, readSeq: ev.readSeq, mentions: ev.mentions } }) } }));
      return;
    }
    case "typing": {
      if (ev.party.id === state.me?.id) return;
      const until = Date.now() + CHAT_TYPING_MS;
      set((s) => ({ typing: [...s.typing.filter((t) => !(t.party.id === ev.party.id && t.channel === ev.channel && t.root === ev.root)), { channel: ev.channel, root: ev.root, party: ev.party, until }] }));
      sweepTyping();
      return;
    }
    case "where":
      // Foundation's own server reads its grids' presence; a chat server of its own relays what other computers'
      // windows told it, which is merged with Foundation's answer, each person once (lib/whereabouts.ts). Where I
      // am myself is this window's to know, not the relay's.
      if (!CHAT_REMOTE) setWhereabouts(ev.boards);
      else setChatWhereabouts(othersWhere(ev.boards));
      return;
    case "presence":
      set({ online: ev.online });
      // someone new is here (signed in for the first time since the list came): the list again, for their name
      if (ev.online.some((id) => !state.people.some((p) => p.id === id))) refreshList();
      return;
    case "bridge":
      // the Inbox tab's (and the Slack guide's): they follow a bridge's state live
      for (const fn of bridgeSubs) fn(ev.bridge);
      return;
    case "characters":
      // this server's avatars changed: the roster (every council and picker) reads them again (characters/roster.ts)
      window.dispatchEvent(new Event("foundation:characters"));
      return;
  }
}

/**
 * After a gap or a reconnect: the list again, and the open channel since a little before we last heard; the others are
 * let go, and read afresh when they are opened. On the first connection every conversation held was read moments ago,
 * so each is kept and asked what it missed.
 */
const catchUp = singleFlight(async () => {
  const since = owedSince(heardState);
  if (since === null) return;
  if (settled) return catchUpOnce(since);
  settled = true;
  return catchUpFirst(since);
});

async function catchUpFirst(since: number) {
  const channels = Object.keys(state.timelines);
  const threads = Object.keys(state.threads);
  // held as loading until what was missed is here, as below
  for (const id of channels) setTimeline(id, (t) => ({ ...t, loading: true }));
  await loadList();
  const missed = await Promise.allSettled(channels.map((id) => mend(id, since)));
  if (missed.every((x) => x.status === "fulfilled")) heardState = caughtUp(heardState, since);
  missed.forEach((x, i) => x.status === "rejected" && owing(channels[i]));
  for (const root of threads) {
    const channel = state.threads[root]?.channel;
    if (channel) void loadThread(channel, root, true);
  }
}

/** what changed in a channel since, put into the timeline that holds it */
async function mend(channel: string, since: number) {
  const page = await api<ChatPage>(`/api/chat/channels/${enc(channel)}/messages?since=${since}&limit=200`);
  // more changed than one page holds: the newest page, whole (older ones are read on scrolling up)
  if (!pageCovers(page)) return loadChannel(channel, true);
  const tops = page.messages.filter((m) => !m.root);
  // into the channel that was asked about, whatever is open by now
  set((s) => {
    const tl = s.timelines[channel];
    return tl ? { timelines: { ...s.timelines, [channel]: { ...tl, messages: mergeCaught(tl, tops), loading: false } } } : {};
  });
  // a page asked for earlier may answer after this one: it must not undo what this brought
  for (const m of page.messages) if (m.root) land(m); else noteLanded(m);
}

/**
 * Still owed: the next reconnect or gap asks from the same time. Until then the timeline says there is more after
 * what it holds (`after`), which is true, so the view does not mark the channel read on the strength of the list
 * alone, and reading on to the foot fetches it.
 */
function owing(channel: string) {
  if (state.timelines[channel]) setTimeline(channel, (t) => ({ ...t, loading: false, after: true }));
}

async function catchUpOnce(since: number) {
  // the channel and thread open NOW: the person may open another while these requests are out
  const asked = open.channel && state.timelines[open.channel] ? open.channel : null;
  // Held as loading until what was missed is here: the list (next) says there is something newer, and the view
  // must not mark the channel read on the strength of that before it has the messages (ChatForm waits on `loading`).
  if (asked) setTimeline(asked, (t) => ({ ...t, loading: true }));
  await loadList();
  const plan = catchUpPlan(asked, open.channel);
  set((s) => {
    const timelines: Record<string, ChatTimeline> = {};
    if (plan.merge && s.timelines[plan.merge]) timelines[plan.merge] = s.timelines[plan.merge];
    const threads: Record<string, ChatThread> = {};
    if (open.thread && s.threads[open.thread]) threads[open.thread] = s.threads[open.thread];
    return { timelines, threads };
  });
  try {
    if (plan.merge) await mend(plan.merge, since);
    else if (plan.reload) await loadChannel(plan.reload, true);
    heardState = caughtUp(heardState, since);
  } catch {
    const stale = plan.merge ?? plan.reload;
    if (stale) owing(stale);
  }
  if (open.channel && open.thread) void loadThread(open.channel, open.thread, true);
}

let listTimer: ReturnType<typeof setTimeout> | undefined;
/** the list again (people who've signed in since, channels made elsewhere), a beat later, once */
export function refreshList() {
  clearTimeout(listTimer);
  listTimer = setTimeout(() => void loadList(), 250);
}

// ---------------------------------------------------------------- channels

const enc = encodeURIComponent;

export async function refreshChannel(id: string, again = true): Promise<ChatChannelView | null> {
  try {
    const { channel } = await api<{ channel: ChatChannelView }>(`/api/chat/channels/${enc(id)}`);
    // a message landed while this was on its way: written over what's held, it would read as nothing waiting. Asked once more
    if (again && channel.lastSeq < (state.channels[id]?.lastSeq ?? 0)) return refreshChannel(id, false);
    set((s) => ({ channels: { ...s.channels, [id]: withUnread({ ...s.channels[id], ...channel }) } }));
    return channel;
  } catch {
    return null;
  }
}

function took(channel: ChatChannelView | ChatChannel): ChatChannelView {
  const was = state.channels[channel.id];
  const view = withUnread({ ...(was ?? { me: null, unread: 0 }), ...channel } as ChatChannelView);
  set((s) => ({ channels: { ...s.channels, [view.id]: view } }));
  return view;
}

export async function createChannel(c: { kind: ChatChannelKind; name?: string; topic?: string; purpose?: string; members?: string[]; agent?: { name: string; via?: string } }): Promise<ChatChannelView> {
  const { channel } = await api<{ channel: ChatChannelView }>("/api/chat/channels", { method: "POST", json: { ...c, request_id: requestId() } });
  const view = took(channel);
  // the list carries my membership; a new channel's row needs it for the sidebar
  if (!view.me) void refreshChannel(view.id);
  return view;
}

/** a dm with one person, or a group with several: the one that exists, or a new one */
export function openDirect(ids: string[]) {
  return createChannel({ kind: ids.length > 1 ? "group" : "dm", members: ids });
}

export async function updateChannel(id: string, patch: { name?: string; topic?: string; purpose?: string; notify?: "all" | "mentions" | "none"; starred?: boolean; listener?: string | null }) {
  // the star and the notify level are mine: drawn at once
  const c = state.channels[id];
  if (c?.me && (patch.starred !== undefined || patch.notify !== undefined)) {
    set((s) => ({ channels: { ...s.channels, [id]: withUnread({ ...c, me: { ...c.me!, ...(patch.starred !== undefined ? { starred: patch.starred } : {}), ...(patch.notify ? { notify: patch.notify } : {}) } }) } }));
  }
  const { channel } = await api<{ channel: ChatChannelView }>(`/api/chat/channels/${enc(id)}`, { method: "POST", json: { ...patch, request_id: requestId() } });
  return took(channel);
}

export async function joinChannel(id: string) {
  const { channel } = await api<{ channel: ChatChannelView }>(`/api/chat/channels/${enc(id)}/join`, { method: "POST", json: { request_id: requestId() } });
  const v = took(channel);
  if (!v.me) await refreshChannel(id);
  return v;
}

export async function leaveChannel(id: string) {
  const { channel } = await api<{ channel: ChatChannelView }>(`/api/chat/channels/${enc(id)}/leave`, { method: "POST", json: { request_id: requestId() } });
  set((s) => ({ channels: { ...s.channels, [id]: { ...s.channels[id], ...channel, me: null, unread: 0 } } }));
}

export async function changeMembers(id: string, add: string[], remove: string[]) {
  const { channel } = await api<{ channel: ChatChannelView }>(`/api/chat/channels/${enc(id)}/members`, { method: "POST", json: { add, remove, request_id: requestId() } });
  return took(channel);
}

export async function archiveChannel(id: string) {
  await api(`/api/chat/channels/${enc(id)}/archive`, { method: "POST", json: { confirm: true, request_id: requestId() } });
  set((s) => {
    const c = s.channels[id];
    return c ? { channels: { ...s.channels, [id]: { ...c, archivedAt: Date.now() } } } : {};
  });
}

/** the channel as a file: JSON (whole) or Markdown (to read) */
export async function exportChannel(id: string, format: "json" | "md") {
  const res = await fetch(serverUrl(`/api/chat/channels/${enc(id)}/export?format=${format}`), { credentials: "include", headers: authHeaders() });
  if (!res.ok) {
    let why = `${res.status}`;
    try {
      why = ((await res.json()) as { error?: string }).error ?? why;
    } catch { /* not JSON */ }
    throw new Error(`The export didn't come: ${why}`);
  }
  const blob = await res.blob();
  const name = /filename="?([^";]+)"?/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `${state.channels[id]?.name || id}.${format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---------------------------------------------------------------- pages of messages

const PAGE = 50;

function setTimeline(id: string, fn: (t: ChatTimeline) => ChatTimeline) {
  set((s) => ({ timelines: { ...s.timelines, [id]: fn(s.timelines[id] ?? { messages: [], before: false, after: false, loading: false }) } }));
}

/**
 * Pages on their way, in the order they were asked for, each with what landed or changed since in its channel or (with
 * `root`) its thread. The page may have been read before that, so it goes in under it, never over it.
 */
interface Asking {
  channel: string;
  root: string | null;
  landed: ChatMessage[];
}
const asking = new Set<Asking>();
function noteLanded(m: ChatMessage) {
  for (const a of asking) if (a.channel === m.channel && (a.root ? m.root === a.root || m.id === a.root : !m.root)) a.landed = upsertMessage(a.landed, m);
}

/** fetch a page and make the timeline of it with `put`; what landed meanwhile goes in where it leaves no hole */
async function fetchPage(id: string, query: string, put: (t: ChatTimeline, tops: ChatMessage[], page: ChatPage) => Omit<ChatTimeline, "loading">): Promise<ChatPage> {
  setTimeline(id, (t) => ({ ...t, loading: true }));
  const mine: Asking = { channel: id, root: null, landed: [] };
  asking.add(mine);
  try {
    const page = await api<ChatPage>(`/api/chat/channels/${enc(id)}/messages?limit=${PAGE}${query}`);
    setTimeline(id, (t) => {
      const next = put(t, page.messages.filter((m) => !m.root), page);
      return { ...next, messages: mergeCaught(next, mine.landed), loading: false };
    });
    return page;
  } catch (e) {
    setTimeline(id, (t) => ({ ...t, loading: false }));
    throw e;
  } finally {
    asking.delete(mine);
  }
}

/** the newest page, unless this window already has the channel; what was held before it is let go (there may be a gap between) */
export async function loadChannel(id: string, force = false) {
  const tl = state.timelines[id];
  if (tl && !force && !tl.after) return;
  await fetchPage(id, "", (_, messages, page) => ({ messages, before: page.before, after: false }));
}

export async function loadOlder(id: string) {
  const tl = state.timelines[id];
  if (!tl || tl.loading || !tl.before || !tl.messages.length) return;
  await fetchPage(id, `&before=${tl.messages[0].seq}`, (t, tops, page) => ({ ...t, messages: mergeMessages(t.messages, tops), before: page.before })).catch(() => undefined);
}

export async function loadNewer(id: string) {
  const tl = state.timelines[id];
  if (!tl || tl.loading || !tl.after || !tl.messages.length) return;
  await fetchPage(id, `&after=${tl.messages[tl.messages.length - 1].seq}`, (t, tops, page) => ({ ...t, messages: mergeMessages(t.messages, tops), after: page.after })).catch(() => undefined);
}

/** a page around one message (a search result, a link), unless it's already here */
export async function loadAround(id: string, seq: number): Promise<ChatMessage | null> {
  const have = state.timelines[id]?.messages.find((m) => m.seq === seq);
  if (have) return have;
  try {
    const page = await fetchPage(id, `&around=${seq}`, (_, messages, p) => ({ messages, before: p.before, after: p.after }));
    // a reply: its thread opens beside it
    return page.messages.find((m) => m.seq === seq) ?? null;
  } catch {
    return null;
  }
}

export async function loadThread(channel: string, root: string, force = false) {
  const t = state.threads[root];
  if (t?.loaded && !force) return;
  set((s) => ({ threads: { ...s.threads, [root]: { channel, root: s.threads[root]?.root ?? s.timelines[channel]?.messages.find((m) => m.id === root) ?? null, replies: s.threads[root]?.replies ?? [], loading: true, loaded: !!s.threads[root]?.loaded } } }));
  const mine: Asking = { channel, root, landed: [] };
  asking.add(mine);
  try {
    const page = await api<ChatPage>(`/api/chat/channels/${enc(channel)}/messages?root=${enc(root)}&limit=200`);
    // an earlier ask of this thread may answer after this one: it must not undo what this brought
    for (const a of asking) {
      if (a === mine) break;
      if (a.root === root) for (const m of page.messages) a.landed = upsertMessage(a.landed, m);
    }
    const landed = mine.landed.filter((m) => m.id !== root);
    set((s) => {
      const replies = mergeMessages(s.threads[root]?.replies ?? [], page.messages.filter((m) => m.id !== root));
      const first = [...mine.landed, ...page.messages].find((m) => m.id === root) ?? s.threads[root]?.root ?? null;
      return { threads: { ...s.threads, [root]: { channel, root: first && landed.reduce(bumpRoot, first), replies: mergeCaught({ messages: replies, before: page.before, after: false }, landed), loading: false, loaded: true } } };
    });
  } catch {
    set((s) => ({ threads: { ...s.threads, [root]: { ...s.threads[root], loading: false } } }));
  } finally {
    asking.delete(mine);
  }
}

// ---------------------------------------------------------------- writing

/** say it: drawn at once as pending, then the server's message in its place */
export function send(channel: string, text: string, files: PendingMessage["files"] = [], root: string | null = null, place?: PendingMessage["place"], listener?: ChatAgentRef) {
  // A separate chat server gets the label and a relative address, never a copy of the grid's contents.
  if (place && state.remote) {
    text = [text, placeWords(place), FLOWFORM ? "" : placeHref(place.board, place.object ?? place.section)].filter(Boolean).join("\n");
    place = undefined;
  }
  const p: PendingMessage = { requestId: requestId(), channel, root, text, files, createdAt: Date.now(), state: "sending", ...(place ? { place } : {}), ...(!state.remote && listener ? { listener } : {}) };
  set((s) => ({ pending: [...s.pending, p] }));
  const sent = post(p);
  return { requestId: p.requestId, sent };
}

/** the server's message once it has it, or null: it is then kept as one that failed, to retry or discard */
async function post(p: PendingMessage): Promise<ChatMessage | null> {
  try {
    const { message } = await api<{ message: ChatMessage }>(`/api/chat/channels/${enc(p.channel)}/messages`, {
      method: "POST",
      json: { text: p.text, files: p.files.map((f) => f.id), root: p.root, request_id: p.requestId, ...(p.place ? { place: p.place } : {}), ...(p.listener ? { listener: p.listener } : {}) },
    });
    land(message, p.requestId);
    // posting to an open channel joins it: the list row needs my membership
    if (!state.channels[p.channel]?.me) void refreshChannel(p.channel);
    return message;
  } catch (e) {
    set((s) => ({ pending: failPending(s.pending, p.requestId, (e as Error).message) }));
    return null;
  }
}

export function retry(reqId: string) {
  const p = state.pending.find((x) => x.requestId === reqId);
  if (!p) return;
  set((s) => ({ pending: retryPending(s.pending, reqId) }));
  void post({ ...p, state: "sending" });
}

export function discard(reqId: string) {
  set((s) => ({ pending: s.pending.filter((p) => p.requestId !== reqId) }));
}

export async function editMessage(m: ChatMessage, text: string) {
  const was = m;
  changed({ ...m, text, editedAt: Date.now() });
  try {
    const { message } = await api<{ message: ChatMessage }>(`/api/chat/messages/${enc(m.id)}`, { method: "POST", json: { text, request_id: requestId() } });
    changed(message);
  } catch (e) {
    changed(was);
    throw e;
  }
}

export async function removeMessage(m: ChatMessage) {
  await api(`/api/chat/messages/${enc(m.id)}`, { method: "DELETE", json: { confirm: true, request_id: requestId() } });
  changed({ ...m, text: "", files: [], deletedAt: Date.now() });
}

export async function react(m: ChatMessage, emoji: string, on: boolean) {
  const who = state.me?.name ?? "";
  changed(toggleReaction(m, emoji, who, on));
  try {
    const { message } = await api<{ message: ChatMessage }>(`/api/chat/messages/${enc(m.id)}/react`, { method: "POST", json: { emoji, on, request_id: requestId() } });
    changed(message);
    return message;
  } catch (e) {
    changed(m);
    throw e;
  }
}

export async function pin(m: ChatMessage, on: boolean) {
  changed({ ...m, pinned: on });
  try {
    const { message } = await api<{ message: ChatMessage }>(`/api/chat/messages/${enc(m.id)}/pin`, { method: "POST", json: { on, request_id: requestId() } });
    changed(message);
    void refreshChannel(m.channel);
  } catch (e) {
    changed(m);
    throw e;
  }
}

// ---------------------------------------------------------------- reading

const reading = new Map<string, number>();
/** by channel, the newest thing for me that my mark can't say I read, as this window last told the server */
const toldRead = new Map<string, number>();

/**
 * Things for me here that the read mark doesn't cover: an answer that ended after I had read its first words, and a
 * mention in a channel I'm not in, where I have no mark. When the newest of them is; 0: none.
 */
function besideMark(c: ChatChannelView): number {
  const me = state.me?.id;
  const loaded = [...(state.timelines[c.id]?.messages ?? []), ...Object.values(state.threads).flatMap((t) => t.replies.filter((m) => m.channel === c.id))];
  return Math.max(0, ...loaded.map((m) => (m.turn?.by === me && m.turn?.endedAt ? m.turn.endedAt : !c.me && me && m.mentions.includes(me) ? m.createdAt : 0)));
}

/** is there anything here to say I have read */
export function toRead(c: ChatChannelView): boolean {
  if (c.me && (c.me.readSeq < c.lastSeq || c.me.mentions > 0)) return true;
  return besideMark(c) > (toldRead.get(c.id) ?? 0);
}

/** my mark moves to `seq` (the newest, when the channel is read); below the newest is "unread from here" */
export async function markRead(channel: string, seq?: number) {
  const c = state.channels[channel];
  if (!c || (seq !== undefined && !c.me)) return;
  const beside = besideMark(c), was = toldRead.get(channel) ?? 0;
  const to = seq ?? c.lastSeq;
  if (seq === undefined && !toRead(c)) return;
  if (reading.get(channel) === to && beside <= was) return;
  reading.set(channel, to);
  if (seq === undefined) toldRead.set(channel, beside);
  if (c.me) set((s) => ({ channels: { ...s.channels, [channel]: withUnread({ ...c, me: { ...c.me!, readSeq: to, mentions: seq === undefined ? 0 : c.me!.mentions } }) } }));
  try {
    await api(`/api/chat/channels/${enc(channel)}/read`, { method: "POST", json: { seq: to, request_id: requestId() } });
  } catch {
    toldRead.set(channel, was); // said again when it is next looked at; the list says what the server has
  } finally {
    reading.delete(channel);
  }
}

/** mark unread from this message on (its seq and everything after) */
export function markUnreadFrom(m: ChatMessage) {
  return markRead(m.channel, Math.max(0, m.seq - 1));
}

// ---------------------------------------------------------------- passing: typing

let lastTyping = 0;
let lastTypingAt = "";
export function sayTyping(channel: string, root: string | null = null) {
  if (!chatCan(state.remote, state.features, "typing")) return;
  const key = `${channel}:${root ?? ""}`;
  const now = Date.now();
  if (key === lastTypingAt && now - lastTyping < 3000) return;
  lastTyping = now;
  lastTypingAt = key;
  say({ t: "typing", channel, root });
}

// ---------------------------------------------------------------- passing: which grid this window has open

let whereNow: Extract<ChatSay, { t: "where" }> | null = null;
/**
 * Tell a chat server of its own which grid this window has open (chat/gridChat.ts `whereToSay` decides what, and
 * that the grid's name stays here; chat/gridChatWhere.ts calls this as the open grid changes). Kept, and said
 * again when the socket comes back. Said only to a chat server whose `features` include `where`; Foundation's own
 * server reads its grids itself and is never told.
 */
export function sayWhere(board: string | null, name: string | null = null) {
  if (whereNow && whereNow.board === board && whereNow.name === name) return;
  whereNow = { t: "where", board, name };
  tellWhere();
}
function tellWhere() {
  if (!CHAT_REMOTE || !state.features?.includes("where")) return;
  if (whereNow) say(whereNow);
  // the first look (and after a reconnect): who the chat server says is where now; then its `where` events keep it
  if (ws?.readyState === WebSocket.OPEN) void api<{ boards: Record<string, WhereBoard> }>("/api/whereabouts").then((r) => setChatWhereabouts(othersWhere(r.boards)), () => undefined);
}
/** a chat server's picture without me (where I am is this window's to know) and without agents (they are Foundation's) */
function othersWhere(boards: Record<string, WhereBoard> | undefined): Record<string, WhereBoard> {
  return Object.fromEntries(Object.entries(boards ?? {}).map(([id, w]) => [id, { people: (w?.people ?? []).filter((p) => p.id !== state.me?.id), agents: [] }]));
}

// ---------------------------------------------------------------- sharing, saved, a conversation's files (docs/chatform.md §7)

/**
 * Pass a card (`place`) or a message (`message`) on to one or more conversations at once, with words of my own
 * (`POST /api/chat/share`). Each lands as if I had written there; the socket brings them to the timelines.
 */
export async function shareTo(input: { channels: string[]; text?: string; place?: ChatPlaceRef; message?: string }): Promise<ChatMessage[]> {
  const { messages } = await api<{ messages: ChatMessage[] }>("/api/chat/share", { method: "POST", json: { ...input, request_id: requestId() } });
  for (const m of messages) land(m);
  return messages;
}
export type ChatPlaceRef = { board: string; boardName?: string; section?: string; object?: string; label: string };

/** keep a message for later, or let it go (drawn at once; the server's answer settles it) */
export async function saveMessage(m: ChatMessage, on: boolean) {
  const was = state.saved;
  set((s) => {
    const saved = { ...(s.saved ?? {}) };
    if (on) saved[m.id] = Date.now();
    else delete saved[m.id];
    return { saved };
  });
  try {
    const r = await api<{ saved: boolean; savedAt: number | null }>(`/api/chat/messages/${enc(m.id)}/save`, { method: "POST", json: { on } });
    set((s) => {
      const saved = { ...(s.saved ?? {}) };
      if (r.saved && r.savedAt) saved[m.id] = r.savedAt;
      else delete saved[m.id];
      return { saved };
    });
  } catch (e) {
    set({ saved: was });
    throw e;
  }
}

/** what I kept, newest kept first (and the store's set of them, for every bookmark's state) */
export async function loadSaved(): Promise<ChatSaved[]> {
  const { saved } = await api<{ saved: ChatSaved[] }>("/api/chat/saved");
  set({ saved: Object.fromEntries(saved.map((x) => [x.message.id, x.savedAt])) });
  return saved;
}

/** one message by its id in a conversation I can read (a forward's original): null when it isn't there for me */
export async function findMessage(channel: string, id: string): Promise<ChatMessage | null> {
  try {
    const page = await api<ChatPage>(`/api/chat/channels/${enc(channel)}/messages?root=${enc(id)}&limit=1`);
    return page.messages.find((m) => m.id === id) ?? null;
  } catch {
    return null;
  }
}

/** a page of a conversation's files, newest first; `before` is the last page's oldest seq */
export async function channelFiles(channel: string, before?: number): Promise<{ files: ChatFileEntry[]; more: boolean }> {
  return api<{ files: ChatFileEntry[]; more: boolean }>(`/api/chat/channels/${enc(channel)}/files?limit=60${before !== undefined ? `&before=${before}` : ""}`);
}

// ---------------------------------------------------------------- agents you can talk to (GET /api/chat/agents)

/** an agent as the server lists it (chatagents.ts ChatAgentInfo): a runtime, or an account made on one */
export interface ChatAgentInfo {
  name: string;
  via: string;
  kind: "claude" | "shiba" | "t3" | "vendor" | "crew" | "account";
  provider: string;
  where: "cloud" | "this computer";
  host: "foundation" | "t3";
  service: string;
  state: "ready" | "needs sign-in" | "off";
  why?: string;
  character: string | null;
  tools: boolean;
  t3?: string;
  about?: string;
  createdBy?: string;
  createdByName?: string;
  proposedBy?: string;
}

let directory: ChatAgentInfo[] | null = null;
let directoryAsk: Promise<ChatAgentInfo[]> | null = null;
const dirSubs = new Set<() => void>();

/** the agents this server has, asked for again when `fresh` (a list a minute old is kept otherwise) */
export function loadAgentDirectory(fresh = false): Promise<ChatAgentInfo[]> {
  if (state.remote) return Promise.resolve([]);
  if (directory && !fresh) return Promise.resolve(directory);
  directoryAsk ??= api<{ agents: ChatAgentInfo[] }>("/api/chat/agents")
    .then((r) => {
      directory = r.agents ?? [];
      dirSubs.forEach((f) => f());
      return directory;
    })
    .finally(() => (directoryAsk = null));
  return directoryAsk;
}

/** the list as a hook (null until it has come once); a component that needs it asks `loadAgentDirectory` */
export function useAgentDirectory(): ChatAgentInfo[] | null {
  return useSyncExternalStore(
    (fn) => {
      dirSubs.add(fn);
      return () => void dirSubs.delete(fn);
    },
    () => directory,
  );
}

/** my conversation with an agent (the one there is, or a new one) */
export async function openAgent(name: string): Promise<ChatChannelView> {
  const { channel } = await api<{ channel: ChatChannelView }>(`/api/chat/agents/${enc(name)}/open`, { method: "POST" });
  const view = took(channel);
  if (!view.me) void refreshChannel(view.id);
  return view;
}

/** a person makes an agent account */
export async function createAgentAccount(a: { name: string; via: string; about: string }) {
  const r = await api<{ account: { name: string } }>("/api/chat/agents", { method: "POST", json: { ...a, request_id: requestId() } });
  await loadAgentDirectory(true);
  refreshList();
  return r.account;
}

/** its maker or an admin changes who it is */
export async function editAgentAccount(name: string, patch: { about?: string; via?: string }) {
  await api(`/api/chat/agents/${enc(name)}/profile`, { method: "POST", json: patch });
  await loadAgentDirectory(true);
}

/** its maker or an admin archives it (it stops answering; what it said stays) */
export async function archiveAgentAccount(name: string) {
  await api(`/api/chat/agents/${enc(name)}/archive`, { method: "POST", json: { confirm: true } });
  await loadAgentDirectory(true);
  refreshList();
}

/** a person in the conversation answers an agent's proposal: create it, or not now */
export async function answerProposal(m: ChatMessage, create: boolean) {
  const { message } = await api<{ message: ChatMessage }>(`/api/chat/messages/${enc(m.id)}/account`, { method: "POST", json: { create, request_id: requestId() } });
  changed(message);
  if (create) {
    void loadAgentDirectory(true);
    refreshList();
  }
  return message;
}

/** what a person does about an agent's reply, on the message itself (chat/AgentTurn.tsx) */
export const agentTurnActions = {
  stopTurn: (m: ChatMessage) => api(`/api/chat/agents/turns/${enc(m.id)}/stop`, { method: "POST" }),
  askAgain: async (m: ChatMessage) => changed((await api<{ message: ChatMessage }>(`/api/chat/messages/${enc(m.id)}/again`, { method: "POST", json: {} })).message),
  answerAsk: async (m: ChatMessage, choice: string) => changed((await api<{ message: ChatMessage }>(`/api/chat/messages/${enc(m.id)}/answer`, { method: "POST", json: { choice } })).message),
};

// ---------------------------------------------------------------- search

export interface ChatHit {
  message: ChatMessage;
  channel: { id: string; name: string; kind: ChatChannelKind };
  snippet: string;
}

export async function searchChat(q: string, signal?: AbortSignal): Promise<ChatHit[]> {
  const { hits } = await api<{ hits: ChatHit[] }>(`/api/chat/search?q=${enc(q)}`, { signal });
  return hits;
}

// ---------------------------------------------------------------- the dev hook (e2e reads the store)

if (typeof window !== "undefined") (window as unknown as { __chatform?: () => ChatState }).__chatform = getChat;
