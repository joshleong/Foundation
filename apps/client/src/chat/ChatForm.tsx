/**
 * ChatForm, a place inside Foundation (`#/chat/<tab>/<rest>`; lib/place.ts): the top bar and the side menu
 * stay, and the open paper holds ChatForm. Under the top bar, one row: **ChatForm**, the tabs (Chat · Agents ·
 * Inbox · Huddles), the open conversation's head (drawn into the row from the Chat tab), then search and Open as
 * app as icons. The Beta line keeps the head on a row of its own. docs/chatform.md §3.
 *
 * The Chat tab is wired here: the sidebar, the channel's head, the timeline and its composer, the thread
 * pane, the views (browse, threads, search) and the dialogs. Everything it draws is a presentational
 * component (Sidebar, ChannelHead, Timeline, MessageView, Composer, ThreadPane…) fed from the store
 * (chat/model.ts), so `#/design` draws the same components from fixtures.
 *
 * Keys: Ctrl/⌘+K inside ChatForm is the quick switcher (and again, Foundation's commands; the shell leaves
 * ⌘K to ChatForm while it's the place). Typing anywhere that isn't a field goes to the composer. Esc
 * closes the thread pane. The shell's plain-key shortcuts (V, P) don't fire here.
 *
 * On a chat server of its own (chat/server.ts) the place is the Chat tab alone, signed in there on its own
 * (chat/ChatServer.tsx); what that server doesn't have (files, pins, huddles, agents, the inbox) is left out.
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "motion/react";
import { inDesktopApp } from "../backend/native";
import { FLOWFORM } from "../backend/line";
import { localTeamWindow, openTeamSection, teamRoute } from "../panels/teamSection";
import { chatHandle, chatTitle, type UserInfo } from "@foundation/protocol";
import { TOP_BAR, floorInsets, getUi, isCoarse, setUi, toast, useUi } from "../state/ui";
import { CHAT_TABS, goChat, type ChatTab, type Place } from "../lib/place";
import {
  agentTurnActions,
  answerProposal,
  archiveChannel,
  changeMembers,
  createChannel,
  discard,
  editMessage,
  exportChannel,
  findMessage,
  loadAgentDirectory,
  loadSaved,
  openAgent,
  saveMessage,
  useAgentDirectory,
  joinChannel,
  leaveChannel,
  loadAround,
  loadChannel,
  loadNewer,
  loadOlder,
  loadThread,
  markRead,
  toRead,
  markUnreadFrom,
  openDirect,
  pin,
  react,
  refreshChannel,
  refreshList,
  removeMessage,
  retry,
  sayTyping,
  searchChat,
  send,
  setOpen,
  startChat,
  updateChannel,
  useChat,
  type ChatHit,
  type ChatState,
} from "./model";
import { openShare } from "./Share";
import { openAgentProfile } from "./AgentProfile";
import type { ChatParty, ChatSaved } from "@foundation/protocol";
import { chatApi, CHAT_SERVER, CHAT_SERVER_NAME } from "./server";
import { pinRight } from "./pinRight";
import { openPlace } from "../lib/openPlace";
import { openNotice, refreshNotices, seeAllNotices, useNotices } from "./notify";
import { unseenCount } from "./notifyLogic";
import { TellNudge, useTellAsk } from "./TellSetting";
import { chatTotals, layoutTimeline, parseRest, restOf, type ChatRest } from "./logic";
import { Sidebar } from "./Sidebar";
import { setListFolded, usePins } from "./pins";
import { ChannelHead } from "./ChannelHead";
import { ChannelHuddleDock } from "./HuddleCard";
import { Timeline } from "./Timeline";
import { Composer, type ComposerHandle } from "./Composer";
import { ThreadPane } from "./Thread";
import { NewChannelDialog, NewDirectDialog, QuickSwitcher } from "./Dialogs";
import { BrowseView, ChannelIntro, MentionsView, SavedView, SearchView, ThreadsView, type ThreadRow } from "./Views";
import { SERVER } from "../lib/api";
import { chatWindow, nativeChatWindow } from "./window";
import { NotificationBell } from "./Bell";
import { ServerSwitch } from "../server/ServerSwitch";
import { ChatBrand, ChatWindowLink, InstallChat } from "./ChatWindow";
import { ChatMark, IconBack, IconClose, IconSearch } from "./Icons";
import type { MessageActions } from "./Message";
import { SlackNudge } from "./tabs/SlackGuide";
import { ServerNote } from "../server/ServerAbout";
import { ChatServerNote, ChatSignIn } from "./ChatServer";
import { chatCan, FORM_CHAT_SERVER, type ChatFeature } from "./serverLogic";
import { GrayOut } from "../backend/ToBeImplemented";
import { REACTION_GLYPHS } from "../backend/chat/reactions";
import "./chat.css";

const AgentsTab = lazy(() => import("./tabs/Agents"));
const InboxTab = lazy(() => import("./tabs/Inbox"));
const HuddlesTab = lazy(() => import("./tabs/Huddles"));

const LABEL: Record<ChatTab, string> = { chat: "Chat", agents: "Agents", inbox: "Inbox", huddles: "Huddles" };

const isField = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

export function ChatForm({ user, place }: { user: UserInfo; place: Extract<Place, { kind: "chat" }> }) {
  const embedMeeting = !FLOWFORM && (inDesktopApp() || localTeamWindow(window.location.origin));
  const ui = useUi();
  const insets = chatWindow ? { left: 0, right: 0 } : floorInsets(ui);
  const s = useChat();
  const waiting = chatWindow ? chatTotals(Object.values(s.channels)).total : 0;
  useEffect(() => {
    if (!chatWindow) return;
    document.title = waiting ? "(" + waiting + ") ChatForm" : "ChatForm";
    if (window.matchMedia("(display-mode: standalone)").matches && navigator.setAppBadge) {
      void (waiting ? navigator.setAppBadge(waiting) : navigator.clearAppBadge()).catch(() => {});
    }
  }, [waiting]);
  const [switcher, setSwitcher] = useState(false);
  // first run on this device: ask about desktop notifications before anything else in the corner
  const askTell = useTellAsk() && !!s.me && place.tab === "chat";
  const route = useMemo(() => parseRest(place.rest), [place.rest]);
  // a corner card is a row under the strip on a phone: over the list, and never in the way of a conversation
  const reading = ui.size === "compact" && place.tab === "chat" && !!(route.channel || route.view);
  const [q, setQ] = useState(route.view === "search" ? route.q : "");
  // search is its icon until it's asked for; while its results are on screen the field stays, holding what was asked
  const [searchOpen, setSearchOpen] = useState(route.view === "search");
  useEffect(() => {
    setSearchOpen(route.view === "search");
    if (route.view === "search") setQ(route.q);
    else if (!FLOWFORM) setQ("");
  }, [route.view, route.q]);
  // where the Chat tab draws the open conversation's head: in this row
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null);

  useEffect(() => startChat({ id: user.id, name: user.name }), [user]);

  // Ctrl/⌘+K: the quick switcher, inside ChatForm (the shell leaves it to us while chat is the place)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (nativeChatWindow && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f" && !e.shiftKey && !e.altKey) {
        const field = document.querySelector<HTMLInputElement>("input[data-chat-search]");
        if (field) {
          e.preventDefault();
          field.focus();
          field.select();
        } else if (document.querySelector("[data-chat-search-open]")) {
          e.preventDefault();
          setSearchOpen(true);
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !e.shiftKey && !e.altKey) {
        if (getUi().command) return;
        e.preventDefault();
        e.stopPropagation();
        setSwitcher((x) => !x);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const search = (text: string) => {
    const t = text.trim();
    if (t) goChat("chat", restOf({ view: "search", q: t }));
  };

  return (
    <div className="chatform" style={{ left: insets.left, right: insets.right, top: chatWindow ? 0 : TOP_BAR }} data-chat-tab={place.tab}>
      <header className={FLOWFORM ? "chat-strip" : "chat-strip has-window"}>
        {FLOWFORM ? <h1><ChatMark size={18} />ChatForm</h1> : <ChatBrand me={s.me} server={s.status === "signin" ? undefined : s.remote ? <ChatServerNote /> : chatWindow ? undefined : <ServerNote />} />}
        <nav className="settings-tabs chat-tabs" aria-label="ChatForm">
          {(s.remote ? (["chat"] as const) : CHAT_TABS).map((t) => (
            <a key={t} href={`#/chat/${t}`} className={`settings-tab${place.tab === t ? " is-current" : ""}`} aria-current={place.tab === t ? "page" : undefined} data-chat-tab-link={t} onClick={t === "chat" ? () => setListFolded(false) : undefined}>
              {LABEL[t]}
            </a>
          ))}
          {!FLOWFORM && s.remote && CHAT_SERVER === FORM_CHAT_SERVER.origin && (
            <a className="settings-tab" href={CHAT_SERVER + teamRoute} target="_blank" rel="noopener noreferrer"
              title="Form Industries · Open the shared Meetings section"
              onClick={e => {
                if (!embedMeeting || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                openTeamSection();
              }}>Meetings{!embedMeeting && " ↗"}</a>
          )}
        </nav>
        {FLOWFORM ? <span className="chat-head-gap" /> : <div className="chat-strip-slot" ref={setHeadSlot} />}
        {s.status !== "signin" && <>
          {!FLOWFORM && !searchOpen ? (
            <button type="button" className="chat-head-btn chat-search-btn" onClick={() => setSearchOpen(true)} disabled={!chatCan(s.remote, s.features, "search")} aria-label="Search messages" data-tip={chatCan(s.remote, s.features, "search") ? "Search messages" : "Searching messages: to be implemented"} data-chat-search-open>
              <IconSearch />
            </button>
          ) : chatCan(s.remote, s.features, "search") ? (
            <label className="chat-strip-search">
              <IconSearch />
              <input
                autoFocus={!FLOWFORM && route.view !== "search"}
                value={q}
                onBlur={() => {
                  if (!q.trim() && route.view !== "search") setSearchOpen(false);
                }}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") search(q);
                  if (e.key === "Escape") {
                    setQ("");
                    (e.target as HTMLInputElement).blur();
                    if (route.view !== "search") setSearchOpen(false);
                  }
                }}
                placeholder="Search messages"
                aria-label="Search messages"
                data-chat-search
              />
              {q && (
                <button type="button" className="chat-strip-clear" onClick={() => (setQ(""), !FLOWFORM && route.view !== "search" && setSearchOpen(false))} aria-label="Clear search">
                  <IconClose size={12} />
                </button>
              )}
            </label>
          ) : (
            <GrayOut label="Searching messages: to be implemented">
              <label className="chat-strip-search" data-chat-search-off>
                <IconSearch />
                <input placeholder="Search messages" aria-label="Search messages" disabled />
              </label>
            </GrayOut>
          )}
          {FLOWFORM ? (s.remote ? <ChatServerNote /> : <ServerNote />) : chatWindow && !s.remote && <ServerSwitch where="bar" />}
        </>}
        {!FLOWFORM && <div className="chat-window-actions">
          <ChatWindowLink />
          {chatWindow && !nativeChatWindow && <InstallChat />}
          {chatWindow && s.status !== "signin" && <NotificationBell />}
        </div>}
      </header>
      <div className="chat-body">
        {place.tab === "chat" || s.remote ? (
          <ChatTabView user={user} s={s} route={route} headSlot={headSlot} onSearch={() => setSearchOpen(true)} />
        ) : (
          <Suspense fallback={<div className="chat-tab-empty" />}>
            {place.tab === "agents" ? <AgentsTab user={user} rest={place.rest} /> : place.tab === "inbox" ? <InboxTab user={user} rest={place.rest} /> : <HuddlesTab user={user} rest={place.rest} />}
          </Suspense>
        )}
      </div>
      {!reading && (askTell ? <TellNudge /> : !chatWindow && !s.remote && <SlackNudge user={user} tab={place.tab} />)}
      <AnimatePresence>
        {switcher && (
          <QuickSwitcher
            channels={Object.values(s.channels)}
            people={s.people}
            meId={s.me?.id}
            online={s.online}
            onClose={() => setSwitcher(false)}
            onChannel={(id) => goChat("chat", restOf({ channel: id }))}
            onPerson={(id) =>
              void openDirect([id])
                .then((c) => goChat("chat", restOf({ channel: c.id })))
                .catch((e: Error) => toast(e.message, "bad"))
            }
            onCommands={() => setUi({ command: true })}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------- the Chat tab

/**
 * New message's choice, people and agents (ids `agent:<name>`): people alone are a direct message or a group; one
 * agent alone is my conversation with it; an agent with people is a conversation with that agent they are in, which
 * it answers (any other agents chosen are members, answering when @mentioned).
 */
async function startWith(ids: string[]) {
  const agents = ids.filter((id) => id.startsWith("agent:")).map((id) => id.slice(6));
  const people = ids.filter((id) => !id.startsWith("agent:"));
  if (!agents.length) return openDirect(people);
  if (!people.length && agents.length === 1) return openAgent(agents[0]);
  const lead = (await loadAgentDirectory().catch(() => [])).find((a) => a.name === agents[0]);
  return createChannel({ kind: "agent", agent: { name: agents[0], ...(lead ? { via: lead.via } : {}) }, members: [...people, ...agents.slice(1).map((a) => `agent:${a}`)] });
}

function ChatTabView({ user: foundationUser, s, route, headSlot, onSearch }: { user: UserInfo; s: ChatState; route: ChatRest; headSlot: HTMLElement | null; onSearch(): void }) {
  // on a chat server, who I am (my id, my role) is that server's account, not Foundation's
  const user: UserInfo = useMemo(() => (s.remote && s.account ? { ...foundationUser, ...s.account } : foundationUser), [s.remote, s.account, foundationUser]);
  const can = useCallback((what: ChatFeature) => chatCan(s.remote, s.features, what), [s.remote, s.features]);
  const channels = useMemo(() => Object.values(s.channels), [s.channels]);
  const meId = s.me?.id ?? user.id;
  const lastKey = FLOWFORM ? "chatform-last" : "chatform-last:" + JSON.stringify([CHAT_SERVER || SERVER, meId]);
  const me = useMemo(() => ({ id: meId, name: user.name, handle: chatHandle(user.name), color: user.color }), [meId, user.name, user.color]);
  const go = useCallback((r: Partial<ChatRest>, replace = false) => {
    const hash = `#/chat/chat${restOf(r) ? `/${restOf(r)}` : ""}`;
    if (replace) window.location.replace(`${window.location.pathname}${window.location.search}${hash}`);
    else window.location.hash = hash;
  }, []);

  // no channel named: the last one this device had open, else #general, else the first joined
  const fallback = useMemo(() => {
    let last: string | null = null;
    try {
      last = localStorage.getItem(lastKey);
    } catch { /* private window */ }
    if (last && s.channels[last] && !s.channels[last].archivedAt) return last;
    const joined = channels.filter((c) => c.me && !c.archivedAt);
    return (joined.find((c) => c.name === "general") ?? channels.find((c) => c.name === "general" && c.kind === "open") ?? joined.sort((a, b) => b.lastPostAt - a.lastPostAt)[0])?.id ?? null;
  }, [channels, s.channels, lastKey]);
  // on a phone ChatForm is one column at a time (state/ui.ts, compact), and the address says which: nothing named is
  // the list, anything named is that, so a tapped notification lands on its message and the phone's own Back returns
  const compact = useUi().size === "compact";
  const listOnly = compact && !route.channel && !route.view;
  useEffect(() => {
    if (!compact && !route.channel && !route.view && s.loaded && fallback) go({ channel: fallback }, true);
  }, [compact, route.channel, route.view, s.loaded, fallback, go]);

  const channelId = route.view ? null : route.channel;
  const channel = channelId ? s.channels[channelId] : undefined;
  useEffect(() => {
    setOpen(channelId, route.thread);
    if (channelId && (FLOWFORM || (channel && s.me))) {
      try {
        localStorage.setItem(lastKey, channelId);
      } catch { /* private window */ }
    }
  }, [channelId, route.thread, lastKey, !!channel, !!s.me]);
  // leaving the Chat tab: nothing is open any more (a message that arrives now is told, not taken as read)
  useEffect(() => () => setOpen(null, null), []);

  // the page: the newest, or around the message the address names
  const [centerId, setCenterId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const flash = useCallback((id: string) => {
    setFlashId(id);
    setTimeout(() => setFlashId((x) => (x === id ? null : x)), 1800);
  }, []);
  const [loadErr, setLoadErr] = useState("");
  useEffect(() => {
    if (!channelId || !s.loaded) return;
    setLoadErr("");
    if (route.at != null) {
      void loadAround(channelId, route.at).then((m) => {
        if (!m) return;
        if (m.root && !route.thread) go({ channel: channelId, thread: m.root }, true);
        setCenterId(m.root ?? m.id);
        flash(m.id);
      });
    } else
      loadChannel(channelId).catch((e: Error) => setLoadErr(e.message));
  }, [channelId, route.at, s.loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (channelId && route.thread) void loadThread(channelId, route.thread);
  }, [channelId, route.thread]);

  // the New rule: where I'd read to when I opened the channel; it stays while I'm here
  const [ruleAt, setRuleAt] = useState<{ channel: string; seq: number | null } | null>(null);
  useEffect(() => {
    if (!channel || ruleAt?.channel === channel.id) return;
    setRuleAt({ channel: channel.id, seq: channel.me && channel.unread > 0 ? channel.me.readSeq : null });
  }, [channel, ruleAt]);

  // reading: the channel is open, the window has focus, the newest message is in view (and I didn't just mark it unread)
  const [atFoot, setAtFoot] = useState(true);
  const [focused, setFocused] = useState(() => document.hasFocus() && !document.hidden);
  const held = useRef<string | null>(null);
  useEffect(() => {
    const on = () => setFocused(document.hasFocus() && !document.hidden);
    window.addEventListener("focus", on);
    window.addEventListener("blur", on);
    document.addEventListener("visibilitychange", on);
    return () => {
      window.removeEventListener("focus", on);
      window.removeEventListener("blur", on);
      document.removeEventListener("visibilitychange", on);
    };
  }, []);
  useEffect(() => {
    held.current = null;
  }, [channelId]);
  const tl = channelId ? s.timelines[channelId] : undefined;
  useEffect(() => {
    if (!channel || !atFoot || !focused || held.current === channel.id || !tl || tl.after || tl.loading) return;
    if (toRead(channel)) void markRead(channel.id);
  }, [channel, atFoot, focused, tl, s.threads]);

  // what I kept for later: read once, so every bookmark says whether it is
  const savedIds = s.saved;
  useEffect(() => {
    if (chatCan(s.remote, s.features, "saved") && s.loaded && s.saved === null) void loadSaved().catch(() => undefined);
  }, [s.remote, s.features, s.loaded, s.saved]);

  // editing: one message at a time
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => setEditing(null), [channelId]);

  const actions: MessageActions = useMemo(
    () => ({
      react: can("write") ? (m, e, on) => react(m, e, on).catch((x: Error) => (toast(x.message, "bad"), null)) : undefined,
      reply: (m) => go({ channel: m.channel, thread: m.id }),
      pin: can("pins") ? (m, on) => void pin(m, on).catch((x: Error) => toast(x.message, "bad")) : undefined,
      copyLink: (m) => {
        const url = `${window.location.origin}${window.location.pathname}#/chat/chat/${restOf({ channel: m.channel, at: m.seq })}`;
        void navigator.clipboard?.writeText(url).then(
          () => toast("Link copied"),
          () => toast(url),
        );
      },
      // each only where the server has it (a server that says exactly what it has: flowform-server)
      markUnread: can("unread-from")
        ? (m) => {
            held.current = m.channel;
            setRuleAt({ channel: m.channel, seq: m.seq - 1 });
            void markUnreadFrom(m);
          }
        : undefined,
      edit: can("edit") ? (m) => setEditing(m.id) : undefined,
      saveEdit: (m, text) => {
        setEditing(null);
        void editMessage(m, text).catch((x: Error) => toast(`Not saved: ${x.message}`, "bad"));
      },
      cancelEdit: () => setEditing(null),
      remove: can("delete") ? (m) => void removeMessage(m).catch((x: Error) => toast(x.message, "bad")) : undefined,
      reactions: s.remote && s.features?.includes("exact") ? REACTION_GLYPHS : undefined,
      // the grid it's on, and the camera on the card (lib/openPlace.ts)
      openPlace: (m) => m.place && openPlace(m.place),
      // pass it on (chat/Share.tsx), keep it for later, and what a forward and a proposal open (2026-12-12)
      share: can("share") && can("write") ? (m) => openShare({ kind: "message", message: m }) : undefined,
      save: can("saved") ? (m, on) => void saveMessage(m, on).then(() => toast(on ? "Saved for later" : "Taken out of Saved"), (x: Error) => toast(x.message, "bad")) : undefined,
      isSaved: (m) => !!savedIds?.[m.id],
      openForwarded: (m) => {
        const f = m.forwarded;
        if (!f) return;
        void findMessage(f.channel, f.message).then((o) => (o ? go(o.root ? { channel: o.channel, thread: o.root, at: o.seq } : { channel: o.channel, at: o.seq }) : toast("Where it was said isn't open to you, or it was removed")));
      },
      openForwardedPlace: (m) => m.forwarded?.place && openPlace(m.forwarded.place),
      answerAccount: can("agents") ? (m, create) => answerProposal(m, create).then((x) => (create && toast(`${m.account?.name} is here: message it, or @mention it anywhere`, "agent"), x)) : undefined,
      ...(can("agents") ? agentTurnActions : {}),
      agentProfile: can("agents") ? (name, anchor) => openAgentProfile(name, anchor) : undefined,
    }),
    [go, can, s.remote, s.features, savedIds],
  );

  const items = useMemo(
    () => (tl ? layoutTimeline(tl.messages, { readSeq: ruleAt?.channel === channelId ? ruleAt.seq : null, meId, pending: s.pending.filter((p) => p.channel === channelId && !p.root) }) : []),
    [tl, ruleAt, channelId, meId, s.pending],
  );

  const thread = route.thread ? s.threads[route.thread] : undefined;
  const threadRoot = thread?.root ?? (route.thread ? tl?.messages.find((m) => m.id === route.thread) ?? null : null);
  const threadItems = useMemo(
    () => (route.thread ? layoutTimeline(thread?.replies ?? [], { meId, pending: s.pending.filter((p) => p.root === route.thread) }).filter((i) => i.kind !== "new") : []),
    [route.thread, thread?.replies, meId, s.pending],
  );

  // Esc closes the thread (when the caret isn't in a field, where Esc is the field's)
  useEffect(() => {
    if (!route.thread) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isField(e.target) && !document.querySelector(".chat-pop, .chat-modal, .chat-lightbox, .chat-emoji-picker")) go({ channel: channelId });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [route.thread, channelId, go]);

  // typing anywhere that isn't a field goes to the composer
  const composer = useRef<ComposerHandle>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1 || isField(e.target)) return;
      if (document.querySelector(".chat-modal, .chat-lightbox, .command-bar")) return;
      composer.current?.focus();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const [dialog, setDialog] = useState<"channel" | "direct" | null>(null);
  // a dialog that picks people: the list again first, so someone who just signed in is there
  useEffect(() => {
    if (dialog) refreshList();
    if (dialog === "direct" && can("agents")) void loadAgentDirectory(true).catch(() => undefined);
  }, [dialog, can]);
  const typingIn = useMemo(() => new Set(s.typing.map((t) => t.channel)), [s.typing]);

  const editLast = (root: string | null) => () => {
    const list = root ? (s.threads[root]?.replies ?? []) : (tl?.messages ?? []);
    const mine = [...list].reverse().find((m) => m.author.id === meId && m.author.kind === "person" && m.type === "text" && !m.deletedAt);
    if (!mine) return false;
    setEditing(mine.id);
    return true;
  };

  const viewer = user.role === "viewer";
  const writes = can("write");
  const disabled = !channel ? undefined : !writes ? "Read-only preview: sending is to be implemented in this app" : channel.archivedAt ? "This channel is archived: everything said stays readable" : viewer && !channel.me ? "View only: a viewer posts where they're a member" : undefined;
  const title = channel ? chatTitle(channel, meId) : "";
  const placeholder = channel ? (channel.kind === "open" || channel.kind === "private" ? `Message #${title}${channel.me ? "" : " (sending joins it)"}` : `Message ${title}`) : "";
  const typingWords = (root: string | null) => {
    const who = s.typing.filter((t) => t.channel === channelId && t.root === root).map((t) => t.party.name);
    if (!who.length) return null;
    return who.length === 1 ? `${who[0]} is typing…` : who.length === 2 ? `${who[0]} and ${who[1]} are typing…` : "Several people are typing…";
  };

  // search
  const [hits, setHits] = useState<ChatHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchWhy, setSearchWhy] = useState("");
  useEffect(() => {
    if (route.view !== "search" || !route.q) return;
    const ctl = new AbortController();
    setSearching(true);
    setHits(null);
    setSearchWhy("");
    searchChat(route.q, ctl.signal)
      .then(setHits)
      .catch((e: Error) => e.name !== "AbortError" && setSearchWhy(e.message))
      .finally(() => setSearching(false));
    return () => ctl.abort();
  }, [route.view, route.q]);

  // the threads I'm in (the server's list)
  const [threadRows, setThreadRows] = useState<ThreadRow[] | null>(null);
  const [threadsWhy, setThreadsWhy] = useState("");
  useEffect(() => {
    if (route.view !== "threads") return;
    let live = true;
    setThreadsWhy("");
    chatApi<{ threads: ThreadRow[] }>("/api/chat/threads")
      .then((r) => live && setThreadRows(r.threads))
      .catch((e: Error) => live && setThreadsWhy(e.message));
    return () => {
      live = false;
    };
  }, [route.view]);

  // Saved: asked again when the view opens
  const [savedRows, setSavedRows] = useState<ChatSaved[] | null>(null);
  const [savedWhy, setSavedWhy] = useState("");
  useEffect(() => {
    if (route.view !== "saved") return;
    let live = true;
    setSavedWhy("");
    loadSaved()
      .then((r) => live && setSavedRows(r))
      .catch((e: Error) => live && setSavedWhy(e.message));
    return () => {
      live = false;
    };
  }, [route.view]);

  // agents beside people in New message (Foundation's own server only)
  const directory = useAgentDirectory();
  const agentParties = useMemo((): ChatParty[] => (can("agents") ? (directory ?? []).filter((a) => a.state !== "off").map((a) => ({ kind: "agent", id: `agent:${a.name}`, name: a.name, via: a.via })) : []), [directory, can]);

  // what was said to me (the bell's list, as a view): asked again when the view opens
  const notices = useNotices();
  const hasMentions = can("mentions") && notices.listed;
  const unseen = useMemo(() => unseenCount(notices.list, notices.seen, s.channels), [notices.list, notices.seen, s.channels]);
  useEffect(() => {
    if (route.view === "mentions") refreshNotices();
  }, [route.view]);

  const pinned = useMemo(() => (tl?.messages ?? []).filter((m) => m.pinned && !m.deletedAt), [tl]);
  // opened from the side menu: the conversation takes the whole area and the channel list folds away (chat/pins.ts)
  const listFolded = usePins().listFolded;
  const folded = compact ? !listOnly : listFolded && !!channel && !route.view;
  const unfold = () => (compact ? go({}) : setListFolded(false));
  const fail = (x: Error) => toast(x.message, "bad");

  // a chat server nobody is signed in to on this device: the whole tab is its sign-in
  if (s.status === "signin") {
    return <ChatSignIn note={s.why} />;
  }

  const noFiles = can("files") ? undefined : `${CHAT_SERVER_NAME || "This chat server"} doesn't take files yet.`;
  let main: React.ReactNode;
  let head: React.ReactNode = null;
  if (s.status === "unavailable") {
    main = (
      <div className="chat-tab-empty">
        <h2>ChatForm isn't on this server yet</h2>
        <p>{s.why} When it is, channels, direct messages and threads appear here; this page asks again every minute.</p>
      </div>
    );
  } else if (route.view === "browse") {
    main = <BrowseView channels={channels} meId={meId} onOpen={(id) => go({ channel: id })} onJoin={writes ? (id) => void joinChannel(id).then(() => go({ channel: id }), fail) : undefined} />;
  } else if (route.view === "saved") {
    main = (
      <SavedView
        saved={savedRows}
        busy={!savedRows}
        why={savedWhy}
        onOpen={(m) => go(m.root ? { channel: m.channel, thread: m.root, at: m.seq } : { channel: m.channel, at: m.seq })}
        onUnsave={(m) => void saveMessage(m, false).then(() => setSavedRows((xs) => (xs ? xs.filter((x) => x.message.id !== m.id) : xs)), fail)}
      />
    );
  } else if (route.view === "threads") {
    main = <ThreadsView threads={threadRows} busy={!threadRows} why={threadsWhy} onOpen={(m) => go({ channel: m.channel, thread: m.id })} />;
  } else if (route.view === "mentions") {
    main = <MentionsView notices={notices.list} seen={notices.seen} channels={s.channels} busy={notices.busy} why={notices.listed ? "" : notices.why} unseen={unseen} onOpen={(n) => openNotice(n, true)} onAll={seeAllNotices} />;
  } else if (route.view === "search") {
    main = <SearchView q={route.q} hits={hits} busy={searching} why={searchWhy} onOpen={(h) => go(h.message.root ? { channel: h.channel.id, thread: h.message.root, at: h.message.seq } : { channel: h.channel.id, at: h.message.seq })} />;
  } else if (!channel && s.status === "offline") {
    // the list didn't come: said, never an empty list that looks like no conversations
    main = (
      <div className="chat-tab-empty" role="alert" data-chat-list-error>
        <h2>The conversations didn't come</h2>
        <p>{s.why || "The chat server didn't answer."}</p>
        <button type="button" className="f-pill" onClick={() => refreshList()}>
          Try again
        </button>
      </div>
    );
  } else if (!channel) {
    main = (
      <div className="chat-tab-empty">
        {!s.loaded ? (
          <p>Connecting…</p>
        ) : channelId ? (
          <>
            <h2>This conversation isn't here</h2>
            <p>It was archived, or it's one you can't see. Pick another on the left.</p>
          </>
        ) : (
          <>
            <h2>Nothing to read yet</h2>
            <p>Make a channel with ＋ beside Channels, or start a direct message.</p>
          </>
        )}
      </div>
    );
  } else {
    head = (
      <ChannelHead
        channel={channel}
        meId={meId}
        people={s.people}
        online={s.online}
        pinned={pinned}
        canAdmin={user.role === "admin" || channel.createdBy === user.id}
        onTopic={can("topics") && (channel.me || channel.kind === "open") ? (topic) => void updateChannel(channel.id, { topic }).catch(fail) : undefined}
        onStar={can("star") ? (on) => void updateChannel(channel.id, { starred: on }).catch(fail) : undefined}
        onNotify={can("notify") ? (n) => void updateChannel(channel.id, { notify: n }).catch(fail) : undefined}
        onListener={!FLOWFORM && !s.remote && !viewer && can("agents") ? listener => updateChannel(channel.id, { listener }) : undefined}
        onMembers={can("members") && channel.me ? (add, remove) => void changeMembers(channel.id, add, remove).catch(fail) : undefined}
        noHuddle={!can("huddles")}
        noPins={!can("pins")}
        noFiles={!can("files-list")}
        onWantMembers={() => void refreshChannel(channel.id)}
        onJump={(m) => go({ channel: channel.id, at: m.seq })}
        onExport={can("export") ? (f) => void exportChannel(channel.id, f).catch(fail) : undefined}
        onLeave={writes ? () => void leaveChannel(channel.id).catch(fail) : undefined}
        onArchive={can("archive") ? () => void archiveChannel(channel.id).then(() => toast(`#${channel.name} is archived`), fail) : undefined}
        onJoin={!viewer && writes ? () => void joinChannel(channel.id).catch(fail) : undefined}
        onUnfold={folded ? unfold : undefined}
        compact={compact}
        onSearch={!FLOWFORM && compact && can("search") ? onSearch : undefined}
        onPinRight={compact && !s.remote ? () => pinRight(channel.id, CHAT_SERVER) : undefined}
      />
    );
    main = (
      <div
        className="chat-main"
        data-chat-drop-zone={disabled ? "off" : "on"}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files") && !disabled && !noFiles) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length || disabled || noFiles) return;
          e.preventDefault();
          composer.current?.addFiles([...e.dataTransfer.files]);
        }}
      >
        {FLOWFORM && head}
        {can("huddles") && <ChannelHuddleDock channel={channel} />}
        {s.status === "offline" && (
          <div className="chat-offline" role="status">
            Offline · {s.why}
          </div>
        )}
        {loadErr && !tl?.messages.length ? (
          <div className="chat-tab-empty" role="alert">
            <h2>The messages didn't come</h2>
            <p>{loadErr}</p>
            <button type="button" className="f-pill" onClick={() => loadChannel(channel.id, true).catch((e: Error) => setLoadErr(e.message))}>
              Try again
            </button>
          </div>
        ) : (
          <Timeline
            items={items}
            me={me}
            actions={actions}
            editingId={editing}
            flashId={flashId}
            centerId={centerId}
            liveHuddle={channel.huddle}
            hasOlder={!!tl?.before}
            hasNewer={!!tl?.after}
            loading={!!tl?.loading}
            onOlder={() => void loadOlder(channel.id)}
            onNewer={() => void loadNewer(channel.id)}
            onFoot={setAtFoot}
            onJumpNewest={() => {
              setCenterId(null);
              go({ channel: channel.id }, true);
              void loadChannel(channel.id, true);
            }}
            onRetry={retry}
            onDiscard={discard}
            intro={<ChannelIntro c={channel} meId={meId} onDirect={writes ? () => setDialog("direct") : undefined} onBrowse={() => go({ view: "browse" })} />}
            newBelow={!atFoot && channel.unread > 0 ? channel.unread : 0}
          />
        )}
        <div className="chat-main-foot">
          <Composer
            ref={composer}
            channel={channel.id}
            placeholder={placeholder}
            people={s.people}
            agents={s.agents}
            channels={channels}
            meId={meId}
            disabled={disabled}
            noFiles={noFiles}
            noAttachFrom={s.remote}
            audience={channel}
            // under a finger the keyboard comes when the field is pressed, not with the conversation
            autoFocus={!isCoarse()}
            listener={!FLOWFORM && !s.remote && !viewer && !channel.origin && can("agents") ? channel.me?.listener : undefined}
            onSend={(text, files, place, listener) => send(channel.id, text, files, null, place, listener)}
            onTyping={() => sayTyping(channel.id, null)}
            onEditLast={editLast(null)}
          />
          <div className="chat-typing" aria-live="polite">
            {typingWords(null)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`chat-tab-chat${route.thread && channel && !listOnly ? " has-thread" : ""}${folded ? " is-list-folded" : ""}${listOnly ? " is-list-only" : ""}`}>
      {!folded && <Sidebar channels={channels} meId={meId} online={s.online} current={listOnly ? null : channelId} view={listOnly ? undefined : route.view} onOpen={(id) => go({ channel: id })} onView={(v) => go({ view: v })} onNew={writes ? setDialog : undefined} typing={typingIn} carry={!s.remote} noThreads={!can("threads-list")} mentions={hasMentions ? { unseen } : undefined} saved={can("saved")} />}
      {/* a view or a notice has no head of its own to hold the way back to the list */}
      {compact && folded && !(channel && s.status !== "unavailable" && !route.view) && (
        <button type="button" className="chat-unfold chat-view-back" onClick={unfold} aria-label="Show the conversations" data-chat-unfold>
          <IconBack />
        </button>
      )}
      {!listOnly && main}
      {!FLOWFORM && !listOnly && head && headSlot && createPortal(head, headSlot)}
      <AnimatePresence>
        {route.thread && channel && !listOnly && (
          <ThreadPane
            key={route.thread}
            where={channel.kind === "open" || channel.kind === "private" ? `#${title}` : title}
            root={threadRoot}
            items={threadItems}
            me={me}
            actions={actions}
            editingId={editing}
            flashId={flashId}
            loading={thread?.loading}
            onClose={() => go({ channel: channel.id })}
            onRetry={retry}
            onDiscard={discard}
            typing={typingWords(route.thread)}
            composer={
              <Composer
                channel={channel.id}
                root={route.thread}
                placeholder="Reply…"
                people={s.people}
                agents={s.agents}
                channels={channels}
                meId={meId}
                disabled={disabled}
                noFiles={noFiles}
                noAttachFrom={s.remote}
                audience={channel}
                compact
                autoFocus={!isCoarse()}
                onSend={(text, files, place) => send(channel.id, text, files, route.thread, place)}
                onTyping={() => sayTyping(channel.id, route.thread)}
                onEditLast={editLast(route.thread)}
              />
            }
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {dialog === "channel" && (
          <NewChannelDialog
            people={s.people}
            online={s.online}
            meId={meId}
            onClose={() => setDialog(null)}
            onCreate={async (c) => {
              const made = await createChannel({ kind: c.kind, name: c.name, purpose: c.purpose, members: c.members });
              setDialog(null);
              go({ channel: made.id });
            }}
          />
        )}
        {dialog === "direct" && (
          <NewDirectDialog
            people={s.people}
            agents={agentParties}
            online={s.online}
            meId={meId}
            onClose={() => setDialog(null)}
            onStart={async (ids) => {
              const made = await startWith(ids);
              setDialog(null);
              go({ channel: made.id });
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

