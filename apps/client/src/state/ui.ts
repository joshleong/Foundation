/**
 * Shell UI state — what's open, which layer is showing. Tiny external store;
 * nothing here is shared with other people (that's the board doc).
 *
 * The top bar's tabs are spaces (boards: a grid, a deck, a web page). The left
 * pane lists them (recent, or by project folder) or shows the open space's own
 * people and activity. A session with the agent is a column of its own, opened
 * from the bottom bar.
 *
 * The floor: the side pane, the top bar, an open session and the search pane
 * are drawn on the paper itself, not floated over it. `floorInsets()` says how
 * much of the screen they take on each side; the grid masks its cards out of
 * that ground and frames into what's left.
 */

import { useSyncExternalStore } from "react";
import { placeOf } from "../lib/place";
import type { SheetSelection } from "../sheets/sheetOps";

/**
 * A conversation with the agent (or a Vision Code thread), shown in the session
 * column. Opened from the bottom bar; it is not a tab: the tabs are spaces.
 */
export interface SessionTab {
  id: string;
  /** "agent": a Foundation agent session on this board · "t3": a Vision Code thread, read-only · "code": a coding session on this computer, read-only (its id is `code:<tool>/<id>`) */
  kind: "agent" | "t3" | "code";
  title: string;
}

export interface UiState {
  /** Current grid only. A voice draft is never saved in local storage. */
  voice?: { board: string; words: string; provider?: import("@foundation/protocol").VoiceProvider };
  command: boolean;
  presenting: boolean;
  /** the chrome is away for a watched build (timeline/watch.ts), not for the slides: always with `presenting` */
  watching: boolean;
  view: "grid" | "company";
  /** the card in use (lib/cardUse.ts): ⌘/Ctrl-clicked or full screen, it alone takes the pointer and the wheel */
  engaged: string | null;
  /** the left pane: open or folded away, and which of its two faces shows */
  pane: boolean;
  paneW: number;
  /** ChatForm is the place on screen (Shell.tsx says): there the side menu can stand as a rail of icons */
  inChat: boolean;
  /** in ChatForm the side menu is folded to a rail of icons (2026-12-04), kept on this device; un-collapsed from the rail, and folded again each time ChatForm is entered (2026-12-07) */
  chatRail: boolean;
  /** "spaces": every space, by recent or by project folder · "info": the open space's own people and activity */
  paneView: "spaces" | "info";
  /** how the side menu lists grids: by when this device last opened each, or all of them as a tree (grids inside grids); or the ChatForm conversations kept there (chat/SideChats.tsx) */
  spacesView: "recent" | "all" | "notes" | "tables" | "chats" | "sessions";
  /** a grid's own note open full size over its grid, from the side menu's Notes (notes/NotePage.tsx GridNoteFull) */
  noteOpen: { board: string; note: string } | null;
  /** a table open full size as a sheet over its grid, from the side menu's Tables or its card (sheets/SheetPage.tsx) */
  tableOpen: { board: string; table: string; selection?: SheetSelection } | null;
  /** a strip the open place lays under the top bar (Settings' tabs over a grid): the grid frames itself below it */
  strip: number;
  /** height reserved at the foot of the grid by the open council, including the bar if stacked */
  councilH: number;
  /** how wide the grid's council stands at the bottom right (Council.tsx measures it): the bottom bar keeps clear of it */
  councilW: number;
  /** the grid's timeline, open as a band along the grid's foot (timeline/TimelineBar.tsx measures it): the grid frames above it */
  timelineH: number;
  /** the top bar's tabs: the spaces open in this window (board ids), in order */
  spaces: string[];
  /** sessions opened in this window, and the one showing in the session column (null: none) */
  sessions: SessionTab[];
  session: string | null;
  sessionW: number;
  /** text queued into the showing agent session's composer */
  draft: string;
  /** the search pane on the right (search pinned there) */
  search: boolean;
  searchW: number;
  /** search as a window over the bottom bar's search pill (2026-11-17); pinning it moves it to the right pane */
  searchPop: boolean;
  /** where ⌘F and the search pill open search: over the bar, or pinned on the right */
  searchPinned: boolean;
  /** one of the built-in tools, open in the tool pane on the right (shell/Tools.tsx): it takes the right pane's place */
  tool: ToolId | null;
  toolW: number;
  /**
   * T3 opened at one of its threads (2026-12-09): from the side menu's Sessions, T3's own thread sidebar starts
   * folded (the side menu is already listing them). `n` counts presses, so the same thread pressed again reopens it.
   */
  t3At: { thread?: string; fold: boolean; n: number } | null;
  /**
   * the agents pane on the right (it takes search's place, and search takes its): every agent on the
   * board by the section it's in, and who works with whom. `agentsAt`: the section it was opened from, listed first
   */
  agents: boolean;
  agentsW: number;
  agentsAt: string | null;
  /** which face of the agents panel shows: who's at work, adding one, or what runs in the background */
  agentsTab: "council" | "agents" | "add" | "tasks";
  /** an agent's own pane on the right (characters/AgentInfo.tsx), opened from a council; it takes the agents pane's place and width */
  agentInfo: boolean;
  /** something a conversation folded away, open on the right (shell/DetailPane.tsx); it shares the agents pane's place and width */
  detail: boolean;
  /** cards the showing session touched — ringed on the grid */
  touched: string[];
  /** my role on the board that's showing: a viewer reads, and edits snap back */
  role: "admin" | "member" | "viewer";
  /** how much floor this screen has (`floorSize`): on anything but "wide" a pane is a sheet over the paper */
  size: FloorSize;
}

/**
 * How much floor there is (2026-12-07, a phone and a wider two-pane or folding phone). This is the one place
 * that says where each ends; everything else reads `ui.size`, `isSheets()` or, in CSS, `html[data-floor]`.
 *
 *  - "compact": under 600 px wide. A pane is a full-width sheet.
 *  - "medium": 600 to 899 px wide under a finger. A pane is a sheet over part of the paper, with a scrim.
 *  - "wide": everything else (a desk, however narrow its window above 600): panes stand beside the paper.
 */
export type FloorSize = "wide" | "medium" | "compact";
export const COMPACT_BELOW = 600;
export const MEDIUM_BELOW = 900;
const media = (q: string) => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(q).matches;
/** a finger, not a mouse: presses are 44 px, and nothing waits on a hover */
export const isCoarse = () => media("(pointer: coarse)");
export function floorSize(): FloorSize {
  return media(`(max-width: ${COMPACT_BELOW - 1}px)`) ? "compact" : media(`(max-width: ${MEDIUM_BELOW - 1}px)`) && isCoarse() ? "medium" : "wide";
}
/** panes are sheets over the paper, one at a time, and take no width from it */
export const isSheets = (u: UiState = ui) => u.size !== "wide";
/** a sheet is over the paper now */
export const sheetOpen = (u: UiState = ui) => isSheets(u) && !u.presenting && (u.pane || (!!u.session && !u.inChat) || u.search || u.agents || u.agentInfo || u.detail || !!u.tool);
/** every pane put away (a press on the scrim; arriving on a phone's width) */
const SHUT: Partial<UiState> = { pane: false, session: null, search: false, agents: false, agentInfo: false, detail: false, tool: null };
export function closeSheets() {
  if (sheetOpen()) setUi(SHUT);
}

/** the built-in tools, at the top bar's right end (shell/Tools.tsx) */
export type ToolId = "chat" | "capture" | "terminal" | "browser" | "files" | "changes" | "t3";

export const TOP_BAR = 44;
export const WIDTHS = {
  pane: { min: 220, max: 420, initial: 272 },
  session: { min: 360, max: 720, initial: 460 },
  search: { min: 300, max: 600, initial: 380 },
  agents: { min: 300, max: 560, initial: 360 },
  tool: { min: 360, max: 1100, initial: 560 },
};

const KEY = "foundation-floor";
type Stored = Pick<UiState, "pane" | "paneW" | "chatRail" | "paneView" | "spaces" | "sessions" | "session" | "sessionW" | "search" | "searchW" | "agents" | "agentsW" | "searchPinned" | "toolW">;

function stored(): Partial<Stored> & { spacesView?: string } {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Stored> & { spacesView?: string; tabs?: SessionTab[]; tab?: string | null };
    // before spaces, sessions were the top bar's tabs
    if (s.sessions === undefined && Array.isArray(s.tabs)) s.sessions = s.tabs;
    // the old key, from before the floor
    if (s.pane === undefined && localStorage.getItem("foundation-pane") === "open") s.pane = true;
    return s;
  } catch {
    return {};
  }
}

const s0 = stored();
const clampW = (v: number | undefined, w: { min: number; max: number; initial: number }) =>
  typeof v === "number" && isFinite(v) ? Math.max(w.min, Math.min(w.max, v)) : w.initial;

let ui: UiState = {
  command: false,
  presenting: false,
  watching: false,
  view: "grid",
  engaged: null,
  // the side menu is open the first time (2026-11-15): it is how you get to a grid
  pane: s0.pane ?? true,
  paneW: clampW(s0.paneW, WIDTHS.pane),
  // read from the address, so a reload inside ChatForm is not an entry (Shell.tsx folds the menu to its rail on entry)
  inChat: typeof window !== "undefined" && !!window.location && placeOf(window.location.hash).kind === "chat",
  chatRail: s0.chatRail !== false,
  paneView: s0.paneView === "info" ? "info" : "spaces",
  spacesView: s0.spacesView === "recent" ? "recent" : s0.spacesView === "chats" ? "chats" : s0.spacesView === "notes" ? "notes" : s0.spacesView === "tables" ? "tables" : s0.spacesView === "sessions" ? "sessions" : "all",
  noteOpen: null,
  tableOpen: null,
  strip: 0,
  councilH: 0,
  councilW: 0,
  timelineH: 0,
  spaces: Array.isArray(s0.spaces) ? s0.spaces.filter((id) => typeof id === "string").slice(0, 24) : [],
  sessions: Array.isArray(s0.sessions) ? s0.sessions.filter((t) => t && typeof t.id === "string").slice(0, 12) : [],
  session: null,
  sessionW: clampW(s0.sessionW, WIDTHS.session),
  draft: "",
  search: (s0.search ?? false) && s0.searchPinned === true,
  searchW: clampW(s0.searchW, WIDTHS.search),
  searchPop: false,
  searchPinned: s0.searchPinned === true,
  tool: null,
  toolW: clampW(s0.toolW, WIDTHS.tool),
  t3At: null,
  agents: (s0.agents ?? false) && !s0.search,
  agentsW: clampW(s0.agentsW, WIDTHS.agents),
  agentsAt: null,
  agentsTab: "agents",
  agentInfo: false,
  detail: false,
  touched: [],
  role: "member",
  size: floorSize(),
};
if (s0.session && ui.sessions.some((t) => t.id === s0.session)) ui.session = s0.session;
// a phone opens on its place, whole: no sheet is up until one is asked for
if (ui.size !== "wide") ui = { ...ui, ...SHUT };

const listeners = new Set<() => void>();
/** told of a change before the page is: what was, and what is now (shell/sheetExit.ts keeps a closing sheet's still) */
const watchers = new Set<(before: UiState, now: UiState) => void>();
export function onUiChange(fn: (before: UiState, now: UiState) => void): () => void {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}

export function getUi() {
  return ui;
}
/** the least open paper the grid keeps: below it, the side pane folds to make room */
export const MIN_PAPER = 440;

export function setUi(patch: Partial<UiState>) {
  const before = ui;
  ui = { ...ui, ...patch };
  if (patch.session !== undefined && patch.session !== before.session) ui.touched = patch.touched ?? [];
  // one pane on the right: the one just opened takes the other's place
  if (ui.detail && !before.detail) ((ui.search = ui.agents = ui.agentInfo = false), (ui.tool = null));
  else if (ui.agentInfo && !before.agentInfo) ((ui.search = ui.agents = ui.detail = false), (ui.tool = null));
  else if (ui.agents && !before.agents) ((ui.search = false), (ui.agentInfo = false), (ui.detail = false), (ui.tool = null));
  else if (ui.search && !before.search) ((ui.agents = ui.agentInfo = ui.detail = false), (ui.tool = null));
  else if (ui.tool && ui.tool !== before.tool) ui.search = ui.agents = ui.agentInfo = ui.detail = false;
  // sheets (a phone): one at a time, and the one just asked for is the one that shows
  if (ui.size !== "wide") {
    const right = (u: UiState) => u.search || u.agents || u.agentInfo || u.detail || !!u.tool;
    if (before.size === "wide") Object.assign(ui, SHUT);
    else if (right(ui) && (!right(before) || ui.tool !== before.tool)) ((ui.pane = false), (ui.session = null));
    else if (ui.session && ui.session !== before.session) ((ui.pane = ui.search = ui.agents = ui.agentInfo = ui.detail = false), (ui.tool = null));
    else if (ui.pane && !before.pane) ((ui.session = null), (ui.search = ui.agents = ui.agentInfo = ui.detail = false), (ui.tool = null));
  }
  // search is in one place at a time: over the bar, or pinned on the right
  if (ui.search) ui.searchPop = false;
  if (!ui.agents) ui.agentsAt = null;
  // opening a session or search (or widening one) on a narrow screen: the side pane gives way
  const opened = (ui.session && !before.session) || (ui.search && !before.search) || (ui.agents && !before.agents) || (ui.agentInfo && !before.agentInfo) || (ui.tool && !before.tool) || ui.sessionW > before.sessionW || ui.searchW > before.searchW || ui.agentsW > before.agentsW || ui.toolW > before.toolW;
  if (opened && ui.pane && patch.pane === undefined && typeof window !== "undefined" && ui.size === "wide") {
    const f = floorInsets(ui);
    if (window.innerWidth - f.left - f.right < MIN_PAPER) ui.pane = false;
  }
  // the side pane opened by hand beside a session: it stays (it was asked for); the session narrows to make room,
  // then search closes, then the pane itself narrows, so the grid keeps its paper instead of a sliver
  if (patch.pane === true && !before.pane && typeof window !== "undefined" && ui.size === "wide") {
    const short = () => MIN_PAPER - (window.innerWidth - floorInsets(ui).left - floorInsets(ui).right);
    if (short() > 0 && ui.session) ui.sessionW = Math.max(WIDTHS.session.min, ui.sessionW - short());
    if (short() > 0 && ui.search) ui.search = false;
    if (short() > 0 && ui.agents) ui.agents = false;
    if (short() > 0) ui.paneW = Math.max(WIDTHS.pane.min, ui.paneW - short());
  }
  if ((["pane", "paneW", "chatRail", "paneView", "spacesView", "spaces", "sessions", "session", "sessionW", "search", "searchW", "agents", "agentsW", "searchPinned", "toolW"] as const).some((k) => k in patch)) {
    try {
      const keep: Stored & { spacesView: string } = { pane: ui.pane, paneW: ui.paneW, chatRail: ui.chatRail, paneView: ui.paneView, spacesView: ui.spacesView, spaces: ui.spaces, sessions: ui.sessions, session: ui.session, sessionW: ui.sessionW, search: ui.search, searchW: ui.searchW, agents: ui.agents, agentsW: ui.agentsW, searchPinned: ui.searchPinned, toolW: ui.toolW };
      localStorage.setItem(KEY, JSON.stringify(keep));
    } catch { /* private window */ }
  }
  for (const fn of watchers) fn(before, ui);
  for (const fn of listeners) fn();
}
export function useUi(): UiState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => ui,
  );
}

/**
 * Keep the grid at least MIN_PAPER wide when the window can't hold every
 * open pane (a narrow window, or a layout remembered from a wider one): the
 * side pane folds first, then search closes. Runs at start and on resize.
 */
export function fitFloor() {
  // sheets take no width: there is nothing to fit
  if (typeof window === "undefined" || isSheets()) return;
  const room = () => window.innerWidth - floorInsets(ui).left - floorInsets(ui).right;
  const patch: Partial<UiState> = {};
  if (room() < MIN_PAPER && ui.pane) patch.pane = false;
  if (room() - (patch.pane === false ? ui.paneW : 0) < MIN_PAPER && ui.search && ui.session) patch.search = false;
  if (room() - (patch.pane === false ? ui.paneW : 0) < MIN_PAPER && ui.agents && ui.session) patch.agents = false;
  if (room() - (patch.pane === false ? ui.paneW : 0) < MIN_PAPER && ui.tool && ui.session) patch.tool = null;
  if (Object.keys(patch).length) setUi(patch);
}
if (typeof window !== "undefined") {
  window.addEventListener("resize", () => fitFloor());
  queueMicrotask(fitFloor);
  // the floor's size, kept current (a phone turned, a fold opened, a window pulled narrow), and told to the CSS
  const mark = () => {
    if (typeof document === "undefined") return;
    if (ui.size === "wide") delete document.documentElement.dataset.floor;
    else document.documentElement.dataset.floor = ui.size;
  };
  const sync = () => {
    const size = floorSize();
    if (size !== ui.size) setUi({ size });
    mark();
    fitFloor();
  };
  mark();
  if (typeof window.matchMedia === "function")
    for (const q of [`(max-width: ${COMPACT_BELOW - 1}px)`, `(max-width: ${MEDIUM_BELOW - 1}px)`, "(pointer: coarse)"]) window.matchMedia(q).addEventListener?.("change", sync);
}

/** the side menu as a rail of icons: how wide it stands */
export const RAIL_W = 52;
/** in ChatForm the side menu is a rail: when it's folded to one there, or folded away everywhere else (ChatForm always keeps the rail) */
export const isRail = (u: UiState = ui) => u.inChat && !u.presenting && u.size === "wide" && (u.chatRail || !u.pane);
/** how wide the side menu stands now: the rail, the menu, or nothing (as a sheet it stands over the paper and takes none) */
export const paneWidth = (u: UiState = ui) => (u.size !== "wide" ? 0 : isRail(u) ? RAIL_W : u.pane ? u.paneW : 0);
/** the top bar's fold button and ⌘\: open or fold the side menu; in ChatForm, between the menu and its rail of icons */
export function togglePane(u: UiState = ui): Partial<UiState> {
  // (a sheet has no rail: on a phone the button opens the menu and puts it away, in ChatForm as anywhere)
  if (u.inChat && u.size === "wide") return isRail(u) ? { chatRail: false, pane: true, paneView: "spaces" } : { chatRail: true };
  return u.pane && u.paneView === "spaces" ? { pane: false } : { pane: true, paneView: "spaces" };
}

/** how much of the screen the floor chrome takes on each side (px) */
export function floorInsets(u: UiState = ui) {
  if (u.presenting) return { left: 0, top: 0, right: 0, bottom: 0 };
  // a session belongs to its grid: in ChatForm the column is not drawn (SessionView.tsx) and takes no width
  const session = u.session && !u.inChat ? u.sessionW : 0;
  // a sheet stands over the paper: it takes nothing from either side
  if (u.size !== "wide") return { left: 0, top: TOP_BAR + u.strip, right: 0, bottom: u.timelineH };
  return { left: paneWidth(u) + session, top: TOP_BAR + u.strip, right: u.search ? u.searchW : u.tool ? u.toolW : u.agents || u.agentInfo || u.detail ? u.agentsW : 0, bottom: u.timelineH };
}

/** ⌘F and the bar's search pill: search where it was last kept (over the bar, or pinned on the right), or put it away */
export function toggleSearch() {
  if (ui.searchPinned) return setUi({ search: !ui.search, searchPop: false });
  setUi({ searchPop: !ui.searchPop, search: false });
}
/** pin search to the right, or bring it back over the bar */
export function pinSearch(pin: boolean) {
  setUi(pin ? { searchPinned: true, search: true, searchPop: false } : { searchPinned: false, search: false, searchPop: true });
}
/** open a built-in tool in the right pane, or close it if it's the one showing */
export function toggleTool(id: ToolId) {
  setUi({ tool: ui.tool === id ? null : id });
}

/** what the page last said. A store of its own: every section reads UiState, and none of them is drawn again for a few words */
export interface Toast { text: string; tone?: "ok" | "warn" | "bad" | "agent"; at: number }
let said: Toast | null = null;
const toastSubs = new Set<() => void>();
const setToast = (t: Toast | null) => {
  said = t;
  for (const f of toastSubs) f();
};
export const useToast = () => useSyncExternalStore((f) => (toastSubs.add(f), () => void toastSubs.delete(f)), () => said);
let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function toast(text: string, tone?: Toast["tone"]) {
  setToast({ text, tone, at: Date.now() });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setToast(null), 3600);
}

const sid = () => `ses_${Math.random().toString(36).slice(2, 12)}`;
/** a session id for a turn that runs without the column open (the crew: asked from the voice sheet) */
export const newSessionId = sid;

/** show a session in the column (adding it to this window's if it's new here) */
export function openSession(t: SessionTab) {
  const sessions = ui.sessions.some((x) => x.id === t.id) ? ui.sessions : [...ui.sessions, t].slice(-12);
  setUi({ sessions, session: t.id, command: false });
}

/** a fresh agent session, with an optional first message waiting in its composer */
export function newSession(draft = "") {
  const t: SessionTab = { id: sid(), kind: "agent", title: "New session" };
  setUi({ sessions: [...ui.sessions, t].slice(-12), session: t.id, draft, command: false });
  return t;
}

/** the bottom bar's button: put the conversation away if it's showing, else bring back the last one (or start one) */
export function toggleSession() {
  if (ui.session) return setUi({ session: null });
  const last = ui.sessions[ui.sessions.length - 1];
  if (last) setUi({ session: last.id });
  else newSession();
}

export function renameSession(id: string, title: string) {
  if (!ui.sessions.some((t) => t.id === id && t.title !== title)) return;
  setUi({ sessions: ui.sessions.map((t) => (t.id === id ? { ...t, title } : t)) });
}

/** "ask the agent": into the agent session that's showing, else a new one */
export function askAgent(text: string) {
  const showing = ui.sessions.find((t) => t.id === ui.session);
  if (showing?.kind === "agent") setUi({ draft: text, command: false });
  else newSession(text);
}

// ---------- spaces: the top bar's tabs ----------

const OPENED = "foundation-space-opened";
/** when each space was last opened on this device (for Recent) */
export function spaceOpenedAt(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(OPENED) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

/** a space is showing: it has a tab, and it's the most recent */
export function noteSpaceOpen(id: string) {
  try {
    localStorage.setItem(OPENED, JSON.stringify({ ...spaceOpenedAt(), [id]: Date.now() }));
  } catch { /* private window */ }
  if (!ui.spaces.includes(id)) setUi({ spaces: [...ui.spaces, id].slice(-24) });
}

/** close a tab; says which space to show now when the closed one was showing (null: nothing changes) */
export function closeSpaceTab(id: string, current: string): string | null {
  const i = ui.spaces.indexOf(id);
  if (i < 0 || ui.spaces.length < 2) return null;
  const spaces = ui.spaces.filter((x) => x !== id);
  setUi({ spaces });
  return id === current ? spaces[Math.min(i, spaces.length - 1)] : null;
}
