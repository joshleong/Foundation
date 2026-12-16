/**
 * Today — the first thing a person meets. It is a place inside Foundation (2026-11-15), not a
 * page of its own: the top bar and the side menu stay, and where a grid would be, the Shiba (the
 * agent's face, Vision's ethereal shiba) fills the paper and answers in large type, with a voice
 * and a field to talk to it. On the right, drawn in white straight over the room, the Today
 * panel: your todos (what wants you, then your goals) and the company's apps. The Shiba reads
 * the same page (the `today` tool), points at what it's talking about, and changes your goals
 * when you ask, so its words and the page never disagree.
 */

import { ShibaTalk } from "./ShibaTalk";
import { useEffect, useMemo, useRef, useState } from "react";
import type { UserInfo } from "@foundation/protocol";
import { ShibaRoom } from "./ShibaRoom";
import { listen, voiceAvailable, type Listening } from "../lib/voice";
import { api } from "../lib/api";
import { useCapabilities } from "../lib/capabilities";
import { floorInsets, useUi } from "../state/ui";
import { openAppOnGrid } from "../lib/openApp";
import { ask, assignTodo, findNotes, loadAssign, loadSuperAdmins, loadToday, readHyperForm, restoreConversation, saveCompanyGoal, saveGoal, setHeard, setSuperAdmin, stopAsking, useToday, wordsLevel, type CompanyApp, type CompanyGoal, type FocusItem, type Goal, type Mood } from "./model";
import { TodayPanel, type TodayActions } from "./TodayPanel";
import { FloorEdge } from "../shell/FloorEdge";
import { deployTone, deployWords, hyperformLine, shouldRead, type HyperFormState } from "./hyperformLogic";
import { connectHyperForm } from "./hyperformConnect";
import { goToPlace, plainPress } from "../lib/goPlace";
import { goChat } from "../lib/place";
import { openSavedHuddles, replayActiveReview } from "../lib/replayActiveReview";
import { useChat } from "../chat/model";
import { openNotice, seeAllNotices, useNotices as useChatNotices } from "../chat/notify";
import { unseenCount } from "../chat/notifyLogic";
import { setListFolded } from "../chat/pins";
import { restOf } from "../chat/logic";
import { NoticeList, placeHref, todayNotices, type TodayNotice } from "./TodayNotices";
import { SavedHuddlesPicker } from "./SavedHuddlesPicker";
import { ActiveGridsPanel, restoreReview, useActiveGrids } from "./ActiveGrids";
import "./today.css";

// ---------- the Shiba ----------

// ---------- the state beside it ----------

const KIND_GLYPH: Record<FocusItem["kind"], string> = { ask: "?", goal: "◎", stage: "◆", mention: "@", message: "@", file: "⇪", changes: "↻", related: "∿" };
const KIND_LABEL: Record<FocusItem["kind"], string> = { ask: "Asked of you", goal: "A company goal you carry", stage: "Your stage", mention: "Tagged", message: "ChatForm", file: "New file", changes: "Changed", related: "Your work" };

/** what Notifications lists (what was said to you), so Todos doesn't list it again */
export const IS_NOTICE = (f: Pick<FocusItem, "kind">) => f.kind === "mention" || f.kind === "message";

/** where a focus item opens: its place on the board (this app), the file, or ChatForm at the message */
export function focusHref(f: Pick<FocusItem, "id" | "board" | "objectId" | "kind" | "href">) {
  if (f.kind === "message") return f.href;
  if (f.objectId || f.kind === "changes" || f.kind === "mention" || f.kind === "stage" || f.kind === "ask" || f.kind === "goal") return placeHref(f.board, f.objectId);
  if (f.id.startsWith("file:")) return `/files/${f.id.slice(5)}`;
  return f.href;
}

export function FocusRow({ item, pointed }: { item: FocusItem; pointed?: boolean }) {
  const href = focusHref(item);
  // a place on a grid opens in this window, framed, without loading the app again
  const onGrid = href.startsWith("/?board=");
  return (
    <a
      className="today-row"
      href={href}
      onClick={(e) => {
        if (!onGrid || !plainPress(e)) return;
        e.preventDefault();
        goToPlace(item.board, item.objectId);
      }}
      data-kind={item.kind}
      data-tone={item.tone}
      data-pointed={pointed || undefined}
    >
      <span className="today-glyph" aria-hidden>
        {KIND_GLYPH[item.kind]}
      </span>
      <span className="today-row-text">
        <span className="today-row-title">{item.title}</span>
        <span className="today-row-why">{item.why}</span>
      </span>
      <span className="today-row-board" title={KIND_LABEL[item.kind]}>
        {item.boardName}
      </span>
    </a>
  );
}

/** a goal with its progress: the person's own, or (with `owner`) one of the company's */
export function GoalRow({ goal, pointed, onDone, compact }: { goal: Goal | CompanyGoal; pointed?: boolean; onDone?: () => void; compact?: boolean }) {
  const done = goal.status === "done";
  const due = goal.dueAt ? new Date(goal.dueAt).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : null;
  const owner = "owner" in goal ? goal.owner : null;
  const from = "assignedBy" in goal ? goal.assignedBy : null;
  const bits = [owner ? `Carried by ${owner}` : null, from ? `From ${from}` : null, compact ? null : goal.detail || null].filter(Boolean).join(" · ");
  // a todo has no progress to show: it's done or it isn't
  const todo = "kind" in goal && goal.kind === "todo";
  return (
    <div className="today-goal" data-done={done || undefined} data-pointed={pointed || undefined} data-company={owner !== null || undefined} data-todo={todo || undefined} data-compact={compact || undefined}>
      <button type="button" className="today-check" aria-pressed={done} aria-label={done ? `${goal.title} is done` : `Mark “${goal.title}” done`} data-tip={done ? "Done" : onDone ? "Mark done" : undefined} onClick={onDone} disabled={done || !onDone}>
        {done ? "✓" : ""}
      </button>
      <div className="today-goal-text">
        <span className="today-goal-title">{goal.title}</span>
        {(bits || due) && (
          <span className="today-goal-detail">
            {due && <b>{due}</b>}
            {due && bits ? " · " : ""}
            {bits}
          </span>
        )}
        {!todo && (
          <span className="today-bar" aria-label={`${Math.round(goal.progress * 100)}%`}>
            <span style={{ width: `${Math.round(goal.progress * 100)}%` }} />
          </span>
        )}
      </div>
      {todo ? <span /> : <span className="today-goal-pct">{Math.round(goal.progress * 100)}%</span>}
    </div>
  );
}

/** a company app as a row of the Today panel: its mark, its name, what it's for, whether it answers */
export function AppRow({ app, status, pointed }: { app: CompanyApp; status?: "ok" | "warn" | "unknown"; pointed?: boolean }) {
  // a connector that answers (or doesn't) says it first; else where HyperForm's deploys have it
  const deployed = deployWords(app.deploy);
  const tone = status && status !== "unknown" ? status : deployTone(app.deploy);
  const dotTip = status && status !== "unknown" ? (status === "ok" ? "Live" : "Not answering") : tone === "bad" ? "Its last deploy on HyperForm didn't go through" : tone === "warn" ? "Deploying on HyperForm" : "Live on HyperForm";
  // its status sits on its mark, at the corner, like a person's presence on their face
  const body = (
    <>
      <span className="today-glyph" aria-hidden={!(app.url && tone)}>
        <span aria-hidden>{app.glyph}</span>
        {app.url && tone && <i className="today-dot" data-tone={tone} title={dotTip} aria-label={dotTip} />}
      </span>
      <span className="today-row-text">
        <span className="today-row-title">{app.name}</span>
        <span className="today-row-why">
          {app.url ? app.role : `${app.role} · not linked yet`}
          {deployed && <span className="today-deploy" data-tone={deployTone(app.deploy)}> · {deployed}</span>}
        </span>
      </span>
    </>
  );
  if (!app.url)
    return (
      <span className="today-row today-app" data-unlinked data-pointed={pointed || undefined} data-tip="Not linked yet: ask an admin (or the Shiba) where it lives" tabIndex={0}>
        {body}
      </span>
    );
  // one card: the card opens it in the person's own browser; ⤢, inside the card on hover, opens it in Foundation
  return (
    <span className="today-app-pair" data-app={app.id} data-pointed={pointed || undefined}>
      <a className="today-row today-app" href={app.url} target="_blank" rel="noreferrer" data-tip={`Open ${app.name} in your browser`}>
        {body}
      </a>
      <button type="button" className="today-app-open" onClick={() => openAppOnGrid(app)} aria-label={`Open ${app.name} in Foundation`} data-tip="Open in Foundation: a section of your grid, live when you're near it" data-app-open={app.id}>
        ⤢
      </button>
    </span>
  );
}

/** under the apps: the person's own HyperForm, read only — Connect, or how old the last read is and Read again */
export function HyperFormLine({ state }: { state: HyperFormState }) {
  const [busy, setBusy] = useState<"connect" | "read" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const connect = async () => {
    setErr(null);
    setBusy("connect");
    try {
      if (await connectHyperForm(() => live.current)) await readHyperForm();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      if (live.current) setBusy(null);
    }
  };
  const again = async () => {
    setBusy("read");
    await readHyperForm();
    if (live.current) setBusy(null);
  };
  return (
    <p className="today-source today-hyperform" data-connected={state.connected || undefined} data-bad={(state.connected && state.error) || err ? true : undefined}>
      <span>{err ?? (busy === "connect" ? `Waiting for you to approve it on ${state.server}: choose Read only…` : busy === "read" ? `Reading your projects on ${state.server}…` : hyperformLine(state))}</span>
      {state.connected ? (
        <button type="button" className="today-link" onClick={again} disabled={busy !== null} data-tip="Reads your projects on HyperForm again, as you">
          Read again
        </button>
      ) : (
        <button type="button" className="today-link" onClick={connect} disabled={busy !== null} data-tip="Opens HyperForm's own page to approve. Foundation asks only to read (never to deploy), as you">
          {busy === "connect" ? "Waiting…" : "Connect HyperForm"}
        </button>
      )}
    </p>
  );
}

/** a company app, one press away (the chip form: the Chrome popup and `#/design`) */
export function AppChip({ app, status, pointed }: { app: CompanyApp; status?: "ok" | "warn" | "unknown"; pointed?: boolean }) {
  const tip = app.url ? `${app.role}${status === "warn" ? " · not answering" : status === "ok" ? " · live" : ""}` : `${app.role} · not linked yet: ask an admin (or the Shiba) where it lives`;
  const body = (
    <>
      <span className="today-chip-glyph" aria-hidden>
        {app.glyph}
      </span>
      {app.name}
      {app.url && status && status !== "unknown" && <i className="today-dot" data-tone={status} />}
    </>
  );
  if (!app.url)
    return (
      <span className="today-chip" data-unlinked data-pointed={pointed || undefined} data-tip={tip} tabIndex={0}>
        {body}
      </span>
    );
  const internal = app.id === "foundation";
  return (
    <a className="today-chip" href={internal ? "#/board" : app.url} target={internal ? undefined : "_blank"} rel="noreferrer" data-pointed={pointed || undefined} data-tip={tip}>
      {body}
    </a>
  );
}

// ---------- the page ----------

function greeting(first: string, n: number) {
  const h = new Date().getHours();
  const part = h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const wants = n === 0 ? "Nothing is waiting on you." : n === 1 ? "One thing wants you today." : `${n} things want you today.`;
  return `${part}, ${first}.\n${wants}`;
}

const MOOD_WORD: Record<Mood, string> = { idle: "Shiba", listening: "Listening", thinking: "Thinking", speaking: "Shiba" };

/** the Today panel's width, between a column of rows and half a small window */
const PANEL_W = { min: 280, max: 560, initial: 340 };
/** the panel's own left padding (--space-5), so its words (not its box) start on the first tool's line */
const PANEL_PAD = 16;
const PANEL_W_KEY = "foundation.today.w";
/** the least the Shiba's words keep beside the panel */
const WORDS_MIN = 440;
const clampPanelW = (w: number) => Math.round(Math.max(PANEL_W.initial, Math.min(PANEL_W.max, w)));
function keptPanelW(): number | null {
  try {
    const w = Number(localStorage.getItem(PANEL_W_KEY));
    return w >= PANEL_W.min && w <= PANEL_W.max ? w : null;
  } catch {
    return null;
  }
}

export function Today({ user }: { user: UserInfo }) {
  const t = useToday();
  const caps = useCapabilities();
  const shared = caps.grids === "sync";
  const active = useActiveGrids(shared && !!caps.activeGrids);
  const insets = floorInsets(useUi());
  // the open paper's width: too little for the panel and the words, and the room goes on top (narrow, below)
  const room = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(0);
  /** the panel's width: the person's own once they drag its edge, else from the top bar's first tool to the window's edge */
  const [aligned, setAligned] = useState(PANEL_W.initial);
  const [kept, setKept] = useState<number | null>(keptPanelW);
  useEffect(() => {
    if (!room.current) return;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) if (e.target === room.current) setOpen(e.contentRect.width);
      // the panel's words start on the line the first tool (ChatForm) starts on
      const tool = document.querySelector<HTMLElement>(".tool-buttons > *");
      if (tool) setAligned(clampPanelW(window.innerWidth - tool.getBoundingClientRect().left + PANEL_PAD));
    });
    ro.observe(room.current);
    const bar = document.querySelector(".tool-buttons");
    if (bar) ro.observe(bar);
    return () => ro.disconnect();
  }, []);
  // the panel gives way before the words do: it is never wider than the open paper less a column of words. When the
  // paper can't hold even its least beside them, the room goes on top and the panel follows it in one scroll
  const room4panel = open > 0 ? Math.max(PANEL_W.min, open - WORDS_MIN) : PANEL_W.max;
  const panelW = Math.min(kept ?? aligned, room4panel);
  const narrow = open > 0 && open < PANEL_W.min + WORDS_MIN;
  const keepPanelW = (w: number) => {
    // back on the tools' line (a double-click, or Enter): the panel follows the top bar again
    const own = w === Math.min(aligned, room4panel) ? null : w;
    setKept(own);
    try {
      if (own === null) localStorage.removeItem(PANEL_W_KEY);
      else localStorage.setItem(PANEL_W_KEY, String(own));
    } catch {
      /* private window */
    }
  };
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<Record<string, "ok" | "warn">>({});
  const listening = useRef<Listening | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!caps.loaded || shared) return;
    void loadToday();
    void restoreConversation();
    const i = setInterval(() => document.hidden || void loadToday(), 60_000);
    return () => clearInterval(i);
  }, [caps.loaded, shared]);
  // the person's HyperForm, read again on arrival when its last read is old (the server keeps it)
  useEffect(() => {
    if (shouldRead(t.today?.hyperform)) void readHyperForm();
  }, [t.today?.hyperform?.connected, t.today?.hyperform?.readAt]);
  // which apps answer (the company's connectors), once on arrival
  useEffect(() => {
    if (!caps.loaded || shared) return;
    void api<{ connectors: Array<{ id: string; state: { ok: boolean } }> }>("/api/company")
      .then((c) => setStatus(Object.fromEntries(c.connectors.map((x) => [x.id, x.state.ok ? "ok" : "warn"]))))
      .catch(() => {});
  }, [caps.loaded, shared]);
  // "/" talks by typing; V by voice
  useEffect(() => {
    if (shared) return;
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]");
      if (typing) return;
      if (e.key === "/") (e.preventDefault(), input.current?.focus());
      else if (e.key.toLowerCase() === "v" && !e.metaKey && !e.ctrlKey) (e.preventDefault(), toggleVoice());
      else if (e.key === "Escape" && listening.current) (listening.current.cancel(), (listening.current = null), setHeard(null));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const toggleVoice = () => {
    if (listening.current) return listening.current.stop();
    setHeard("");
    listening.current = listen({
      heard: (w) => setHeard(w),
      done: (w) => {
        listening.current = null;
        setHeard(null);
        if (w.trim()) void ask(w);
      },
      failed: (m) => {
        listening.current = null;
        setHeard(null);
        setDraft(m);
      },
    });
    if (!listening.current) setHeard(null);
  };

  const today = t.today;
  // the room speaks of this visit; earlier visits sit in the history above
  const lastAny = t.exchanges[t.exchanges.length - 1];
  const last = lastAny && !lastAny.restored ? lastAny : undefined;
  const running = last?.status === "running";
  const pointed = useMemo(() => new Set(t.pointed), [t.pointed]);
  const first = today?.person.first ?? user.name.split(/\s+/)[0];

  // what was said to you: the bell's list (ChatForm) and the notes that tag you (the grids)
  const chat = useChat();
  const said = useChatNotices();
  const chatOn = chat.loaded && chat.status !== "off" && chat.status !== "signin" && chat.status !== "unavailable";
  const listed = chatOn && said.listed;
  const notices = useMemo(
    () => todayNotices({ notices: listed ? said.list : undefined, seen: said.seen, channels: chat.channels, focus: today?.focus ?? [] }),
    [listed, said.list, said.seen, chat.channels, today?.focus],
  );
  const unseen = listed ? unseenCount(said.list, said.seen, chat.channels) : notices.filter((n) => n.unseen).length;
  const todos = today?.focus.filter((f) => !IS_NOTICE(f)) ?? [];
  const openTodayNotice = (n: TodayNotice) => {
    const o = n.open;
    if ("notice" in o) return openNotice(o.notice);
    if ("hash" in o) {
      setListFolded(false);
      window.location.hash = o.hash;
      return;
    }
    goToPlace(o.board, o.objectId);
  };

  const inbox = {
    rows: notices,
    unseen,
    busy: (!shared && !today) || (chatOn && said.busy && !said.list.length),
    onOpen: openTodayNotice,
    onAll: listed ? seeAllNotices : undefined,
    onSeeAll: listed ? () => {
      setListFolded(false);
      goChat("chat", restOf({ view: "mentions" }));
    } : undefined,
  };

  // the words in the room
  let eyebrow = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  let line = today ? greeting(first, today.focus.filter((f) => f.kind !== "related").length) : `Hello, ${first}.`;
  let sub: string | null = "Ask me about your day, your goals, or anything on your grids. Press / to type, V to talk.";
  if (shared) {
    line = `Hello, ${first}.`;
    sub = !caps.activeGrids ? "Your Grids and ChatForm are here."
      : Array.isArray(active) && active.length
        ? active.some(g => g.review || g.previousReview)
          ? "Open a live Huddle or replay a saved exchange on the Grid timeline."
          : "Open an active Grid to watch a Huddle or join the conversation."
        : caps.gridHuddleHistory
          ? "Browse saved Huddles by Grid or start a new one in a section."
          : "Start a Huddle in a Grid section to bring people and agents together.";
  } else if (t.heard !== null) {
    eyebrow = "Listening";
    line = t.heard || "I'm listening.";
    sub = "Stop talking and I'll answer. Esc drops it.";
  } else if (last) {
    eyebrow = MOOD_WORD[t.mood];
    if (last.status === "error") {
      eyebrow = "I couldn't answer";
      line = last.error ?? "Something went wrong.";
      sub = null;
    } else if (!last.answer) {
      eyebrow = "Thinking";
      line = `“${last.ask}”`;
      sub = last.steps.length ? `${last.steps[last.steps.length - 1]}…` : null;
    } else {
      line = last.answer.trim();
      sub = running && last.steps.length ? `${last.steps[last.steps.length - 1]}…` : null;
    }
  } else if (t.loadError) {
    eyebrow = "Offline";
    line = "I can't reach Foundation right now.";
    sub = t.loadError;
  }
  const earlier = t.exchanges.slice(-4, last ? -1 : undefined);
  // an answer is drawn as what it is (markdown, pictures, a plan, folded code and steps), not as one line of type
  const rich = !shared && !!last && last.status !== "error" && !!last.answer && t.heard === null;

  return (
    <div ref={room} className={`today${narrow ? " is-narrow" : ""}`} data-shared={shared || undefined} data-mood={t.mood} style={{ paddingLeft: insets.left, paddingTop: insets.top, paddingRight: insets.right, ["--today-w" as string]: `${panelW}px` }}>
      <ShibaRoom mood={t.mood} levels={wordsLevel} />
      <div className="today-veil" aria-hidden />

      {/* wide, a pass-through (the words and the panel are the grid's two columns); narrow, the one scroll
          over the room, which stays put behind it from edge to edge */}
      <div className="today-flow">
      <main className="today-words">
        {!shared && earlier.length > 0 && (
          <ol className="today-stream" aria-label="Earlier in this conversation">
            {earlier.map((x, i) => (
              <li key={x.id} style={{ ["--age" as string]: earlier.length - i }}>
                <span className="today-said">{x.ask}</span>
                {x.answer && <span className="today-answered">{x.answer.trim().replace(/```[\s\S]*?(```|$)/g, " […] ")}</span>}
              </li>
            ))}
          </ol>
        )}
        <p className="today-eyebrow" data-mood={t.mood}>
          {eyebrow}
        </p>
        {rich ? (
          <div className="today-line is-rich" aria-live="polite">
            <ShibaTalk exchange={last!} large />
          </div>
        ) : (
          <h1 className="today-line" aria-live="polite">
            {line}
          </h1>
        )}
        {sub && <p className="today-sub">{sub}</p>}

        {!shared && <form
          className="today-composer"
          onSubmit={(e) => {
            e.preventDefault();
            if (running) return void stopAsking();
            const text = draft;
            setDraft("");
            void ask(text);
          }}
        >
          <button type="button" className="today-mic" aria-pressed={t.heard !== null} onClick={toggleVoice} disabled={!voiceAvailable()} data-tip={voiceAvailable() ? "Talk to the Shiba" : "This browser can't listen"} data-kbd="V">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
              <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
              <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </svg>
          </button>
          <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Ask the Shiba, ${first}…`} aria-label="Ask the Shiba" />
          <button type="submit" className={`f-pill ${running ? "" : "is-agent"}`} disabled={!running && !draft.trim()}>
            {running ? "Stop" : "Ask"}
          </button>
        </form>}
      </main>

      {/* the panel's left edge is the one you drag: a small handle shows on it (2026-12-05) */}
      {!narrow && (
        <div className="today-edge" style={{ top: insets.top, right: insets.right + panelW }}>
          <FloorEdge side="left" value={panelW} min={PANEL_W.min} max={Math.min(PANEL_W.max, room4panel)} initial={Math.min(aligned, room4panel)} onChange={keepPanelW} label="the Today panel" />
        </div>
      )}
      <aside className="today-state" aria-label="Today">
        <h2 className="today-panel-title">Today</h2>
        {shared ? (
          <>
            {caps.activeGrids && <ActiveGridsPanel grids={active} onOpen={goToPlace} onReplay={replayActiveReview} onRestore={restoreReview} />}
            {caps.gridHuddleHistory && <SavedHuddlesPicker openGrid={openSavedHuddles} />}
            {listed && <NoticeList {...inbox} empty="No new mentions or direct messages." />}
          </>
        ) : (
          <TodayPanel
            data={{ today, wants: todos, notices: inbox, appStatus: status, pointed, hyperform: today?.hyperform }}
            actions={TODAY_ACTIONS}
          />
        )}
      </aside>
      </div>
    </div>
  );
}

/** what the Today panel does, against this server */
const TODAY_ACTIONS: TodayActions = { saveGoal, saveCompanyGoal, findNotes, loadSuperAdmins, setSuperAdmin, loadAssign, assignTodo };
