import { SendAsks } from "../send/SendAsk";
import { ImageViewLayer } from "../components/ImageView";
import { whenCalm } from "../lib/calm";
import { appReads, readAtStart } from "../lib/codeSessions";
import { t3AtStart } from "../lib/t3";
import { cardOf, fullscreenCard, installCardUse, modHeld } from "../lib/cardUse";
/**
 * The Foundation shell: the whole app once you're signed in. The open place fills the paper edge
 * to edge — a grid (or a deck, or a web page), Today, or Settings (lib/place.ts) — and the floor is
 * drawn on it: the top bar (the side menu's fold, a tab per open grid, tools, the server), the side
 * menu (Today, every grid by recent or as the tree of grids inside grids, Settings; or the open
 * grid's own people and activity), a session with the agent beside the canvas (opened from the
 * bottom bar), and search at the right — then the layers above: the council, ⌘K, presentation
 * mode, the repo drawer and toasts.
 *
 * Keys (⌘ is Ctrl off a Mac, and lib/keys.ts labels it so): ⌘K commands · ⌘F search · ⌘\ side menu · ⌘I this grid · ⌘J the agent ·
 * ⌘1…9 the tabs · ⌘W close the tab · P present · H the grid's timeline · ⌘U upload ·
 * ⌘Z / ⇧⌘Z undo and redo on the grid · Delete removes the selected card (lib/gridUndo.ts) ·
 * Esc releases an engaged app (then steps up the grid's levels).
 */

import { installGridKeys } from "../lib/gridUndo";
import { watchOutputs } from "../presentation/streamStatus";
import { installCardClipboard } from "../lib/cardClipboard";
import { DetailPane } from "./DetailPane";
import { Council, CouncilPreload } from "../characters/Council";
import { AgentInfoPane } from "../characters/AgentInfo";
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { UserInfo } from "@foundation/protocol";
import { GridViewport } from "../components/GridViewport";
import { ContextMenuView } from "../components/ContextMenu";
import { SectionAgentsPanel } from "../components/SectionAgents";
import { CommandBar } from "./CommandBar";
import { TopBar } from "./TopBar";
import { SessionView, TouchedRings } from "./SessionView";
import { SearchPane } from "./SearchPane";
import { AgentsPane } from "./AgentsPane";
import { toggleTalk } from "./Talk";
import { RepoDrawer } from "./RepoDrawer";
import { TeamSectionHost } from "../panels/TeamSectionLive";
import { HuddleSound, HuddleTray } from "./HuddleTray";
import { usePasteIntake } from "./UploadTray";
import { SidePane, isSystemGrid } from "./SidePane";
import { useFullGridServer } from "../lib/capabilities";
import { PlanTellLine } from "../panels/PlanCardView";
import { ArtGroupLine } from "../panels/ArtCardView";
import { chatWindow, nativeChatWindow } from "../chat/window";
import { goGrid, placeOf, type SettingsTab } from "../lib/place";
import { shareGridOffset } from "../lib/gridOffset";
import { isPageKind, loadGrids, useGrids, type SpaceKind } from "../lib/grids";
import { setTheme } from "@foundation/ui";
import { AppCanvas } from "./AppCanvas";
export { KIND_GLYPH, KIND_NAME, type BoardRow, type SpaceKind } from "../lib/grids";
import { SpaceInfo } from "./SpaceInfo";
import { PageCanvas } from "./PageCanvas";
import { api, SERVER } from "../lib/api";
import { ingest } from "../lib/ingest";
import { holdsKeys } from "../lib/keysHeld";
import { getState, requestSnap } from "../state/store";
import { closeSheets, closeSpaceTab, getUi, noteSpaceOpen, setUi, sheetOpen, toast, togglePane, toggleSearch, toggleSession, useUi, useToast } from "../state/ui";
import { installLongPress } from "../lib/touch";
import { installSheetExit } from "./sheetExit";
import { RecorderHost } from "../capture/RecorderHost";
import { ToolPane } from "./Tools";
import { TimelineLayer } from "../timeline/TimelineBar";
import { askedToWatch, startWatch } from "../timeline/watch";
import { toggleGridTimeline } from "../timeline/model";
import { activeBoard, joinBoard, onBoardChange } from "../sync/board";
import { PingHost } from "../chat/PingPicker";
import { ShareHost } from "../chat/Share";
import { AgentProfileHost } from "../chat/AgentProfile";
// M1: surfaces with no flowform-server backend are grayed out, "To be implemented" (src/backend)
import { ToBeImplemented, ToBeImplementedPane } from "../backend/ToBeImplemented";
// M2: a room is drawn from its Foundation board (read-only); RoomState says what the grid can't
import { RoomState } from "../backend/RoomState";
import { FLOWFORM } from "../backend/line";

const VectorEditorLayer = lazy(() => import("../vector/VectorEditor").then((m) => ({ default: m.VectorEditorLayer })));
const Today = lazy(() => import("../today/Today").then((m) => ({ default: m.Today })));
const ChatForm = lazy(() => import("../chat/ChatForm").then((m) => ({ default: m.ChatForm })));
const SettingsSpace = lazy(() => import("../settings/SettingsSpace").then((m) => ({ default: m.SettingsSpace })));
const SheetPage = lazy(() => import("../sheets/SheetPage").then((m) => ({ default: m.SheetPage })));
const NotePage = lazy(() => import("../notes/NotePage").then((m) => ({ default: m.NotePage })));
const GridNoteFull = lazy(() => import("../notes/NotePage").then((m) => ({ default: m.GridNoteFull })));
const NeuronLayer = lazy(() => import("../neuron/NeuronView").then((m) => ({ default: m.NeuronLayer })));
const TrailGrid = lazy(() => import("../trail/TrailGrid").then((m) => ({ default: m.TrailGrid })));
const Present = lazy(() => import("./Present").then((m) => ({ default: m.Present })));

const SETTINGS_GRIDS: Partial<Record<SettingsTab, "plan" | "design">> = FLOWFORM ? {} : { plan: "plan", design: "design" };

/** the Beta line (backend/line.ts), M1: these places and panes have no flowform-server backend yet; they come back as theirs land */
const TODAY_LIVE = !FLOWFORM;
/** ChatForm is on flowform-server (src/backend/chat): read-only preview first (CHAT_WRITES) */
const CHAT_LIVE = true;
const PANES_LIVE = !FLOWFORM;

function typing(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

/** the grid this device had open last (never one of Foundation's own, which Settings opens) */
const lastGrid = () => new URLSearchParams(window.location.search).get("board") || localStorage.getItem("foundation-board") || "company";

export function Shell({ user, route, titleActive = true }: { user: UserInfo; route: string; titleActive?: boolean }) {
  const ui = useUi();
  const full = useFullGridServer();
  const place = useMemo(() => placeOf(route), [route]);
  /** Settings' Plan and Design language are grids of Foundation's own: on those tabs the grid is what shows */
  const systemGrid = place.kind === "settings" ? (SETTINGS_GRIDS[place.tab] ?? null) : null;
  // cards take input only when asked: ⌘/Ctrl-click, ⌘↵ / Ctrl+Enter full screen (lib/cardUse.ts)
  useEffect(() => installCardUse(), []);
  // the windows streaming a grid from this browser: known here, so changing grids or folding a pane never loses one
  useEffect(() => watchOutputs(user.id, SERVER), [user.id]);
  // a held finger is the right click (lib/touch.ts)
  useEffect(() => installLongPress(), []);
  // a phone's sheet leaves the way it arrived (shell/sheetExit.ts)
  useEffect(() => installSheetExit(), []);
  const board = useSyncExternalStore(onBoardChange, activeBoard);
  // every grid (lib/grids.ts): kept on the device too, so names (and roles) show offline
  const boards = useGrids();
  const fileRef = useRef<HTMLInputElement>(null);

  // join the board named in the URL, or the company board
  useEffect(() => {
    const id = lastGrid();
    joinBoard(id, user);
    noteSpaceOpen(id);
    const onSwitch = (e: Event) => switchBoard((e as CustomEvent<string>).detail);
    const onUpload = () => fileRef.current?.click();
    window.addEventListener("foundation:board", onSwitch);
    window.addEventListener("foundation:upload", onUpload);
    return () => {
      window.removeEventListener("foundation:board", onSwitch);
      window.removeEventListener("foundation:upload", onUpload);
    };
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // this computer's coding sessions and its T3 are there before a person looks for them (lib/codeSessions.ts, lib/t3.ts)
  const isAdmin = user.role === "admin";
  useEffect(() => {
    if (!appReads()) return;
    return whenCalm(() => {
      readAtStart(isAdmin);
      t3AtStart(isAdmin);
    });
  }, [isAdmin]);

  // Other clients don't send this window a foundation:boards event. Catch up on
  // return, and while Today is visible, without switching the open board.
  const onToday = TODAY_LIVE && place.kind === "today";
  useEffect(() => {
    if (!board?.boardId) return;
    let timer: number | undefined;
    const load = () => {
      clearTimeout(timer);
      void loadGrids();
      if (onToday && !document.hidden) timer = window.setTimeout(load, 30_000);
    };
    const resume = () => {
      clearTimeout(timer);
      // Bringing a window forward can fire both visibilitychange and focus.
      if (!document.hidden) timer = window.setTimeout(load, 150);
    };
    load();
    window.addEventListener("foundation:boards", load);
    if (!FLOWFORM) {
      window.addEventListener("focus", resume);
      document.addEventListener("visibilitychange", resume);
    }
    return () => {
      clearTimeout(timer);
      window.removeEventListener("foundation:boards", load);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [board?.boardId, onToday]);

  // Settings → Plan / Design language: Foundation's own grid takes the canvas (the server makes it the first
  // time), and the grid that was open comes back when the tab is left. It gets no tab and isn't remembered.
  useEffect(() => {
    if (systemGrid) {
      let live = true;
      let tick: ReturnType<typeof setInterval> | undefined;
      void api<{ id: string }>(`/api/system-grids/${systemGrid}`, { method: "POST", json: {} })
        .then((r) => {
          if (!live) return;
          joinBoard(r.id, user);
          // frame it once it has synced (its sections are there), under Settings' strip
          const t0 = Date.now();
          tick = setInterval(() => {
            if (activeBoard()?.boardId !== r.id || (!Object.keys(getState().sections).length && Date.now() - t0 < 8000)) return;
            clearInterval(tick);
            requestSnap({ kind: "all" });
          }, 150);
        })
        .catch((e: Error) => toast(e.message, "bad"));
      return () => {
        live = false;
        clearInterval(tick);
      };
    }
    const at = activeBoard()?.boardId;
    if (at && isSystemGrid(at)) {
      joinBoard(lastGrid(), user);
      requestSnap({ kind: "all" });
    }
  }, [systemGrid, user]);
  // the strip Settings lays under the top bar: a grid there frames itself below it
  useEffect(() => {
    setUi({ strip: systemGrid ? 52 : 0 });
  }, [systemGrid]);

  // my role on this board: a viewer reads (the server drops their writes; edits snap back here)
  const role = boards.find((b) => b.id === board?.boardId)?.role ?? (user.role === "viewer" ? "viewer" : "member");
  useEffect(() => {
    board?.setReadOnly(role === "viewer");
    setUi({ role });
    document.body.classList.toggle("is-viewer", role === "viewer");
  }, [board, role]);

  // ?focus=<card or section> (links sent to Slack, Hermes nudges): frame it once it has synced
  useEffect(() => {
    const url = new URL(window.location.href);
    const focus = url.searchParams.get("focus");
    if (!focus || !board) return;
    const t0 = Date.now();
    const tick = setInterval(() => {
      const st = getState();
      const kind = st.sections[focus] ? "section" : st.panels[focus] || st.notes[focus] || st.tables[focus] || st.maps[focus] || st.media[focus] ? "object" : null;
      if (!kind && Date.now() - t0 < 15_000) return;
      clearInterval(tick);
      if (kind) requestSnap({ kind, id: focus });
      url.searchParams.delete("focus");
      window.history.replaceState(null, "", url);
    }, 250);
    return () => clearInterval(tick);
  }, [board?.boardId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ?board=<id>&watch=build: straight into watching this grid being built, once it has come in (timeline/watch.ts)
  useEffect(() => {
    const ask = askedToWatch(board?.boardId);
    if (!board || !ask) return;
    const tick = setInterval(() => {
      if (board.status !== "live" || !Object.keys(getState().allSections).length) return;
      clearInterval(tick);
      startWatch({ ...ask, link: true });
    }, 150);
    return () => clearInterval(tick);
  }, [board?.boardId]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchBoard = (id: string) => {
    // picking a grid shows the grid (2026-12-15, Josh: "when I select a grid again it doesn't go away"): a note or
    // sheet open full size over it closes, its own grid included. openGridNote and openSheet open theirs after this
    if (getUi().noteOpen || getUi().tableOpen) setUi({ noteOpen: null, tableOpen: null });
    goGrid();
    localStorage.setItem("foundation-board", id);
    const url = new URL(window.location.href);
    url.searchParams.set("board", id);
    window.history.replaceState(null, "", url);
    joinBoard(id, user);
    noteSpaceOpen(id);
    requestSnap({ kind: "all" });
  };

  /** a new grid, opened in a new tab (inside `parent` when one is named): a grid at once; a web page asks for its address first */
  const newSpace = async (kind: SpaceKind = "grid", parent: string | null = null) => {
    let url: string | undefined;
    if (kind === "page") {
      url = window.prompt("The page's web address")?.trim();
      if (!url) return;
    }
    try {
      const { id } = await api<{ id: string }>("/api/boards", { method: "POST", json: { kind, parent, url } });
      window.dispatchEvent(new Event("foundation:boards"));
      switchBoard(id);
    } catch (e) {
      toast((e as Error).message, "bad");
    }
  };

  /** rename a space or move it between folders; the list reloads from the server */
  const updateSpace = async (id: string, patch: { name?: string; parent?: string | null; theme?: "day" | "night" | null }) => {
    try {
      await api(`/api/boards/${encodeURIComponent(id)}`, { method: "POST", json: patch });
    } catch (e) {
      toast((e as Error).message, "bad");
    }
    window.dispatchEvent(new Event("foundation:boards"));
  };

  const closeSpace = (id: string) => {
    const next = closeSpaceTab(id, board?.boardId ?? "");
    if (next) switchBoard(next);
  };
  // the keys below are bound once; they reach the latest of these through a ref
  const acts = useRef({ switchBoard, closeSpace });
  acts.current = { switchBoard, closeSpace };

  // global keys
  useEffect(() => {
    // A separate ChatForm window owns its shortcuts. Ctrl+W and Ctrl+1 here
    // must never close or switch a Foundation grid behind the conversation.
    if (nativeChatWindow) return;
    const onKey = (e: KeyboardEvent) => {
      // the caret is in a machine's shell or desktop: every key is the machine's (lib/keysHeld.ts)
      if (holdsKeys(e.target) || getUi().voice) return;
      const mod = e.metaKey || e.ctrlKey;
      // in a text box, ⌘I and ⌘U are italic and underline, as in any word processor (a note's markdown too: ⌘I wraps *)
      const writing = !!(e.target as HTMLElement | null)?.closest?.(".rich-text, .chat-compose, .cm-editor");
      // in ChatForm, ⌘K is its quick switcher (chat/ChatForm.tsx); ⌘K there again opens the commands
      const inChat = placeOf(window.location.hash).kind === "chat";
      if (mod && e.key.toLowerCase() === "k" && inChat && !getUi().command) return;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setUi({ command: !getUi().command });
      } else if (mod && e.key.toLowerCase() === "j" && !inChat) {
        e.preventDefault();
        toggleSession();
      } else if (mod && e.key.toLowerCase() === "i" && !e.shiftKey && !writing) {
        e.preventDefault();
        const u = getUi();
        setUi(u.pane && u.paneView === "info" ? { pane: false } : { pane: true, paneView: "info" });
      } else if (mod && e.key.toLowerCase() === "f" && !e.shiftKey) {
        e.preventDefault();
        toggleSearch();
      } else if (mod && e.key.toLowerCase() === "w" && getUi().spaces.length > 1) {
        e.preventDefault();
        const id = activeBoard()?.boardId;
        if (id) acts.current.closeSpace(id);
      } else if (mod && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        const id = getUi().spaces[Number(e.key) - 1];
        if (id && id !== activeBoard()?.boardId) acts.current.switchBoard(id);
      } else if (mod && e.key.toLowerCase() === "u" && !writing) {
        e.preventDefault();
        fileRef.current?.click();
      } else if (mod && e.key === "\\") {
        e.preventDefault();
        setUi(togglePane());
      } else if (mod && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setUi({ command: true });
      } else if (e.key === "Escape" && getUi().engaged) {
        e.stopPropagation();
        setUi({ engaged: null });
      } else if (!mod && !inChat && !typing(e) && !getUi().command && !getUi().presenting) {
        if (e.key === "v" || e.key === "V") toggleTalk();
        else if (e.key === "p" || e.key === "P") setUi({ presenting: true });
        // H: this grid's timeline (timeline/), on a grid
        else if ((e.key === "h" || e.key === "H") && placeOf(window.location.hash).kind === "grid") toggleGridTimeline();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // undo and redo on the grid, and Delete on the selected card (lib/gridUndo.ts)
  useEffect(() => installGridKeys(() => placeOf(window.location.hash).kind === "grid"), []);
  // copy, cut and paste of cards (lib/cardClipboard.ts)
  useEffect(() => installCardClipboard(() => placeOf(window.location.hash).kind === "grid"), []);

  usePasteIntake();

  // clicking anywhere else releases the card in use
  useEffect(() => {
    if (!ui.engaged) return;
    const off = (e: PointerEvent) => {
      // a ⌘/Ctrl press on another card moves the use there (lib/cardUse.ts); full screen keeps it
      if (modHeld(e) || fullscreenCard()) return;
      // A note's pickers and menu open outside its slot. Keep its editor through the click.
      if (ui.engaged && getState().notes[ui.engaged] && e.target instanceof Element && e.target.closest(".rich-emoji, .rich-kinds, .context-menu, .menu-backdrop")) return;
      if (cardOf(e.target) !== ui.engaged) setUi({ engaged: null });
    };
    window.addEventListener("pointerdown", off, true);
    return () => window.removeEventListener("pointerdown", off, true);
  }, [ui.engaged]);

  const current = board?.boardId ?? "";
  const space = boards.find((b) => b.id === current) ?? null;
  // away from the grids (Today, a Settings page), no grid is "the open one": its tab isn't current and its tools rest
  const onGrid = place.kind === "grid";
  useEffect(() => {
    if (!onGrid && board && !FLOWFORM) shareGridOffset(board, null);
  }, [onGrid, board]);
  const away = !onGrid && !systemGrid;
  // ChatForm keeps the side menu as a rail of icons (state/ui.ts isRail): the floor is told before it paints
  const inChat = place.kind === "chat";
  const chatOnly = inChat && chatWindow;
  useLayoutEffect(() => {
    // entering ChatForm from anywhere folds the menu to its rail (2026-12-07); opened there by hand, it stays until the person leaves
    // in ChatForm itself the right panel's ChatForm tab steps away: the place is the conversation (2026-12-09)
    if (getUi().inChat !== inChat) setUi(inChat ? { inChat, chatRail: true, ...(getUi().tool === "chat" ? { tool: null } : {}) } : { inChat });
  }, [inChat]);

  // a phone: a pane is a sheet over the place, so going somewhere puts it away
  useEffect(() => closeSheets(), [place.kind, board?.boardId]);

  // the interface wears the theme of what is in focus (DESIGN.md §2.1): Today is the room; a grid may pin day or
  // night for itself; everything else (Settings, an app's tab, a page) is paper, which follows the orb
  const wears = place.kind === "today" ? "room" : onGrid && !isPageKind(space?.kind) && space?.theme ? space.theme : "paper";
  useEffect(() => setTheme(wears), [wears]);
  useEffect(() => () => setTheme("paper"), []);

  // keep document.title in sync with the active place for screen readers and browser tabs
  useEffect(() => {
    if (!titleActive || chatOnly) return;
    if (place.kind === "today") document.title = "Foundation — Today";
    else if (place.kind === "chat") document.title = "Foundation — ChatForm";
    else if (place.kind === "settings") document.title = "Foundation — Settings";
    else document.title = space?.name ? `Foundation — ${space.name}` : "Foundation";
  }, [titleActive, place.kind, space?.name, chatOnly]);

  // Today renders its own <main className="today-words"> landmark; avoid nested <main>
  const MainWrap = place.kind === "today" ? "div" : "main";

  return (
    <div
      className={`app shell is-place-${place.kind}${away ? " is-away" : ""}${isPageKind(space?.kind) ? " is-page-space" : ""}${ui.presenting ? " presenting" : ""}`}
      style={onGrid ? { ["--grid-foot" as string]: `${ui.timelineH + Math.max(76, ui.councilH)}px` } : undefined}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!ui.presenting && (
        <a
          href="#main-content"
          className="f-skip-link"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById("main-content")?.focus();
          }}
        >
          Skip to content
        </a>
      )}
      <MainWrap id="main-content" className="shell-main" tabIndex={-1}>
        {!chatOnly && <GridViewport boardName={space?.name ?? (systemGrid === "plan" ? "The plan" : systemGrid === "design" ? "Design language" : undefined)} />}
        {onGrid && space?.kind === "page" && !ui.presenting && <PageCanvas space={space} />}
        {onGrid && space?.kind === "note" && !ui.presenting && <Suspense fallback={null}><NotePage space={space} onRename={(name) => void updateSpace(space.id, { name })} /></Suspense>}
        {onGrid && space && !isPageKind(space.kind) && ui.noteOpen?.board === space.id && !ui.presenting && <Suspense fallback={null}><GridNoteFull board={space.id} noteId={ui.noteOpen.note} gridName={space.name} /></Suspense>}
        {/* a table of this grid, full size: the spreadsheet (2026-12-03) */}
        {onGrid && space && !isPageKind(space.kind) && ui.tableOpen?.board === space.id && !ui.presenting && <Suspense fallback={null}><SheetPage board={space.id} tableId={ui.tableOpen.table} gridName={space.name} /></Suspense>}
        {onGrid && space?.kind === "app" && !ui.presenting && <AppCanvas space={space} />}
        {FLOWFORM && onGrid && (!space || space.kind === "grid" || space.kind === "deck" || !space.kind) && !ui.presenting && <RoomState space={space} rooms={boards.length} />}
        {place.kind === "today" && !ui.presenting && (TODAY_LIVE ? <Suspense fallback={null}><Today user={user} /></Suspense> : (
          <ToBeImplemented surface="today">
            <button type="button" className="f-pill" onClick={() => setUi({ pane: true, paneView: "spaces" })}>
              Open the board list
            </button>
          </ToBeImplemented>
        ))}
        {place.kind === "settings" && !ui.presenting && <Suspense fallback={null}><SettingsSpace place={place} user={user} /></Suspense>}
        {place.kind === "chat" && !ui.presenting && (CHAT_LIVE ? <Suspense fallback={null}><ChatForm place={place} user={user} /></Suspense> : <ToBeImplemented surface="chat" />)}
      </MainWrap>
      {!chatOnly && !ui.presenting && <TopBar boards={boards} current={onGrid ? current : ""} place={place} onSwitch={switchBoard} onNew={newSpace} onClose={closeSpace} onRename={(id, name) => void updateSpace(id, { name })} />}
      {!chatOnly && !ui.presenting && (ui.paneView === "spaces" || !onGrid) && <SidePane user={user} boards={boards} current={current} place={place} onSwitch={switchBoard} onNew={newSpace} onRename={(id, name) => void updateSpace(id, { name })} />}
      {!ui.presenting && ui.paneView === "info" && onGrid && <SpaceInfo user={user} space={space} boards={boards} onUpdate={updateSpace} />}
      {PANES_LIVE ? <SessionView /> : <ToBeImplementedPane surface="session" open={!!ui.session && !ui.presenting} onClose={() => setUi({ session: null })} />}
      {PANES_LIVE ? <SearchPane /> : <ToBeImplementedPane surface="search" open={ui.search && !ui.presenting} onClose={() => setUi({ search: false })} />}
      {PANES_LIVE ? <AgentsPane /> : <ToBeImplementedPane surface="agents" open={ui.agents && !ui.presenting} onClose={() => setUi({ agents: false })} />}
      {PANES_LIVE ? <ToolPane /> : <ToBeImplementedPane surface="tools" open={!!ui.tool && !ui.presenting} onClose={() => setUi({ tool: null })} />}
      <AgentInfoPane />
      <SheetScrim />
      {onGrid && !ui.presenting && <Suspense fallback={null}><TrailGrid name={space?.name} /></Suspense>}
      <DetailPane />
      <CouncilPreload />
      <TouchedRings />
      <SectionAgentsPanel />
      {/* the grid's timeline: a band at the floor's foot, the banner while looking back (timeline/TimelineBar.tsx) */}
      <TimelineLayer onGrid={onGrid && !isPageKind(space?.kind)} />
      <Council />
      {/* the neuron view: a grid, section or card with what flows in and out of it (neuron/NeuronView.tsx) */}
      {onGrid && <Suspense fallback={null}><NeuronLayer /></Suspense>}
      {/* a picture or a video, full: it zooms in out of its card (components/ImageView.tsx) */}
      {onGrid && <ImageViewLayer />}
      {/* a drawing, open to edit (vector/VectorEditor.tsx) */}
      {onGrid && !FLOWFORM && <Suspense fallback={null}><VectorEditorLayer /></Suspense>}
      <ContextMenuView />
      <CommandBar />
      {full && <PlanTellLine />}
      {full && !FLOWFORM && <ArtGroupLine />}
      {ui.presenting && <Suspense fallback={null}><Present /></Suspense>}
      <RepoDrawer />
      {/* the call: its sound wherever you are; its tray grows out of the grid's bottom bar (GridViewport), else here */}
      <HuddleSound />
      <HuddleTray docked={false} gridShows={onGrid || !!systemGrid} />
      <TeamSectionHost />
      {/* a recording goes on with the clipboard closed: a pill says so (capture/RecorderHost.tsx) */}
      {!FLOWFORM && <RecorderHost onOpen={() => setUi({ tool: "capture" })} />}
      <Toast />
      {/* another device asking to send this one something (send/SendAsk.tsx): answered wherever the person is */}
      {!nativeChatWindow && <SendAsks />}
      <PingHost />
      <ShareHost me={user} />
      <AgentProfileHost user={user} />

      <input
        ref={fileRef}
        type="file"
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          if (e.target.files) void ingest(getState().activeSectionId, e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** behind an open sheet (a phone; state/ui.ts sheetOpen): the place dimmed, and a press on it puts the sheet away */
function SheetScrim() {
  const open = sheetOpen(useUi());
  return <AnimatePresence>{open && <motion.div key="scrim" className="sheet-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} onClick={closeSheets} aria-hidden data-sheet-scrim />}</AnimatePresence>;
}

function Toast() {
  const said = useToast();
  const isError = said?.tone === "bad";
  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {said && !isError ? said.text : ""}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {said && isError ? said.text : ""}
      </div>
      <AnimatePresence>
        {said && (
          <motion.div
            key={said.at}
            className={`toast f-glass tone-${said.tone ?? "plain"}`}
            aria-hidden="true"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.14 } }}
            transition={{ type: "spring", stiffness: 300, damping: 24 }}
          >
            {said.text}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
