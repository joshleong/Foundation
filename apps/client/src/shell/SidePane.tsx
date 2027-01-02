/**
 * The side menu, drawn on the floor (the paper and its dots run underneath; the cards stop at its
 * hairline). Folded by the top bar's first button or ⌘\, resized by its right edge. It is open the
 * first time Foundation runs: it is how you get to a grid.
 *
 * Top to bottom: **Grids** (Today lives in the top bar's right end since 2026-11-17), listed two
 * ways, in an outlined pill whose left edge the rows start at: **All Grids** first (2026-12-04; the
 * tree: a grid reveals its child grids, with a separate button for notes and sheets by
 * section: GridContents.tsx) and **Recent** (every grid by when this device last opened it, a grid
 * inside another saying which). Drag a grid onto another and it becomes its child, here and on the parent grid
 * itself, where a section stands for it (the server keeps that link: boards.ts). Drag it onto
 * "All Grids" to bring it back to the top. The third segment, **Chats**, lists the ChatForm conversations
 * kept here (chat/SideChats.tsx; pulled out of ChatForm's list, 2026-11-20). Then **Settings**, and you.
 *
 * What belongs to the open grid (its people, its activity) is the other pane (SpaceInfo.tsx),
 * opened from the grid's tab.
 */

import { CREATE_LIVE, tbiAction } from "../backend/surfaces";
import { SunGlyph, PlusGlyph } from "./glyphs";
import { useEffect, useMemo, useRef, useState } from "react";
import { warmBoard } from "../sync/board";
import { AnimatePresence, motion } from "motion/react";
import type { UserInfo } from "@foundation/protocol";
import { RAIL_W, WIDTHS, isRail, setUi, spaceOpenedAt, toast, useUi, type UiState } from "../state/ui";
import { TimeGlyph } from "./glyphs";
import { KIND_NAME, archiveGrid, childrenOf, copyGrid, gridPath, isListedGrid, isNoteKind, isPageKind, isSystemGrid, fileGrid, parentOf, wouldLoop, type BoardRow, type SpaceKind } from "../lib/grids";
import { openContextMenu } from "../components/ContextMenu";
import type { MenuItem } from "../components/menuLayout";
import { NOTE_PAGE_MIME } from "../notes/noteSync";
import { GridNotesTree } from "../notes/GridNotesTree";
import { GridTablesTree, useOpenGridTables } from "../sheets/GridTablesTree";
import { useGridNotes } from "../notes/gridNotes";
import { useGridTables } from "../sheets/gridTables";
import { GridContents } from "./GridContents";
import { displayItems, GridStreamMark } from "../presentation/Stream";
import { goChat, goSettings, type Place } from "../lib/place";
import { ProfileFoot } from "./Profile";
import { initials } from "./Presence";
import { FloorEdge } from "./FloorEdge";
import { ServerSwitch } from "../backend/switch";
import { NightOrb } from "./NightOrb";
import { FindInGrids } from "./FindInGrids";
import { ChevronGlyph, ContentsGlyph, SpaceGlyph } from "./SpaceGlyph";
import { LOCAL_GRID_ID } from "@foundation/protocol";
import { LocalRowDot } from "../panels/LocalView";
import { isNight, setNight } from "@foundation/ui";
import { SideChats } from "../chat/SideChats";
import { useChat } from "../chat/model";
import { chatTotals, totalsWords } from "../chat/logic";
import { openChatsBeside, usePins } from "../chat/pins";
import { FLOWFORM } from "../backend/line";
import { HereStack } from "./HereStack";
import { SideSessions } from "./SideSessions";
import { T3Glyph } from "./glyphs";
import { PaneRename } from "./PaneRename";
import { settleSpring } from "./MenuGrip";
import { ArchivedGrids } from "./ArchivedGrids";
import { SideHuddles } from "./SideHuddles";
import { flipKind, keepShut, orderedIds, placeBeside, readShut, setMark, setOrder, setOrders, setPins, setSorting, sortedRows, togglePin, useFoldedKinds, useGridMark, useGridOrder, useMenuSorting, usePins as useGridPins, zoneOf, type Beside, type MenuSort } from "../lib/gridOrder";
import { treeKey } from "../lib/gridMarksLogic";
import { LineIcon } from "../lib/gridIcons";
import { PaneViews, type PaneView } from "./PaneViews";
import { IconPicker } from "./IconPicker";
import { PinGlyph } from "./glyphs";

interface Props {
  user: UserInfo;
  boards: BoardRow[];
  current: string;
  place: Place;
  onSwitch(id: string): void;
  onNew(kind?: SpaceKind, parent?: string | null): void;
  onRename(id: string, name: string): void;
}

export const paneSpring = { type: "spring", stiffness: 460, damping: 38 } as const;

export { isSystemGrid };

const DRAG = "application/x-foundation-grid";
/** a kind group in the hand (its head dragged above or below another's) */
const KIND_DRAG = "application/x-foundation-kind";
/** the kind groups' own order, among the person's lists (lib/gridOrder.ts) */
const KINDS_KEY = "kinds:";
const SORT_NAME: Record<MenuSort, string> = { manual: "Your order", name: "Name", changed: "Recently changed" };
const SORT_HINT: Record<MenuSort, string> = { manual: "As you dragged them", name: "A to Z", changed: "The one changed last first" };

/** Sort, as a mark: three lines getting shorter */
function SortGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden>
      <path d="M2 3h8M2 6h5.5M2 9h3" />
    </svg>
  );
}

/** the menu's five lists, in the order they stand: All Grids first (2026-12-04) */
const NOTHING = { mentions: 0, direct: 0, total: 0 };
const VIEWS = ["all", "recent", "notes", "tables", "sessions", "chats"] as const;
const VIEW_NAME: Record<UiState["spacesView"], string> = { all: "All Grids", recent: "Recent", notes: "Notes", tables: "Tables", chats: "Chats", sessions: "Sessions" };
/** the pill holds the two ways grids are listed; the other three lists open from its last segment (2026-12-05,
    Josh: "too crowded, let's collapse notes, tables and chats into a drop down") */
const SEG_VIEWS = ["all", "recent"] as const;
const MORE_VIEWS = ["notes", "tables", "sessions", "chats"] as const;
type MoreView = (typeof MORE_VIEWS)[number];
const MORE_HINT: Record<MoreView, string> = { notes: "Pages and notes by grid", tables: "Sheets by grid", sessions: FLOWFORM ? "T3 threads and Claude Code, by project" : "Claude Code, Codex, Antigravity, Devin and T3, by project", chats: "Channels and direct messages" };
/** All Grids, by kind (2026-12-15, Josh: "organize and collapse by type"): each kind a group that folds; inside a
    grid, what it holds stays under it whatever its kind */
const KIND_GROUPS: SpaceKind[] = ["grid", "deck", "app", "page"];
const GROUP_NAME: Record<SpaceKind, string> = { grid: "Grids", deck: "Presentations", app: "Apps", page: "Web pages", note: "Notes" };
const isMore = (v: UiState["spacesView"]): v is MoreView => (MORE_VIEWS as readonly string[]).includes(v);

/** All Grids, as a mark: four cells */
function GridsGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden>
      <rect x="2.5" y="2.5" width="4.4" height="4.4" rx="1" />
      <rect x="9.1" y="2.5" width="4.4" height="4.4" rx="1" />
      <rect x="2.5" y="9.1" width="4.4" height="4.4" rx="1" />
      <rect x="9.1" y="9.1" width="4.4" height="4.4" rx="1" />
    </svg>
  );
}
/** the menu, opened out from its rail (a panel and an arrow out of it) or folded back to it */
function RailGlyph({ out }: { out: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M5.6 3v10" />
      <path d={out ? "M8.6 6.2 10.4 8l-1.8 1.8" : "M10.4 6.2 8.6 8l1.8 1.8"} />
    </svg>
  );
}
/** Notes, as a mark: a page with its corner turned and three lines */
function NotesGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 2.5h5.2L12 5.3v7.2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z" />
      <path d="M9 2.7v2.8h2.8M5.4 8h4.4M5.4 10.6h3" />
    </svg>
  );
}
/** Tables, as a mark: a sheet with its header row and first column ruled off */
function TablesGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2.5" y="3" width="11" height="10" rx="1.6" />
      <path d="M2.5 6.4h11M6.3 6.4V13M2.5 9.7h11" />
    </svg>
  );
}
/** Chats, as a mark: two speech bubbles */
function ChatsGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3.4 2.8h6.2a1.4 1.4 0 0 1 1.4 1.4v3.2a1.4 1.4 0 0 1-1.4 1.4H6.2L3.8 10.9V8.8h-.4A1.4 1.4 0 0 1 2 7.4V4.2a1.4 1.4 0 0 1 1.4-1.4Z" />
      <path d="M12.6 6.2A1.4 1.4 0 0 1 14 7.6v2.9a1.4 1.4 0 0 1-1.4 1.4h-.3v1.6l-2-1.6H8.6" />
    </svg>
  );
}
function MoreChevron() {
  return (
    <svg className="pane-seg-chev" width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M1 2.5l3 3 3-3" />
    </svg>
  );
}
export const viewGlyph = (v: UiState["spacesView"]) => (v === "all" ? <GridsGlyph /> : v === "recent" ? <TimeGlyph /> : v === "notes" ? <NotesGlyph /> : v === "tables" ? <TablesGlyph /> : v === "sessions" ? (FLOWFORM ? <T3Glyph size={16} /> : <LineIcon name="code" />) : <ChatsGlyph />);
const VIEW_HINT: Record<UiState["spacesView"], string> = { all: "Every grid, as a tree", recent: "The grid you opened last first", ...MORE_HINT };
/** the group of pinned grids, folded and remembered beside the kinds */
const PINNED = "pinned";

/** the picker for one grid: its mark is read live, so a press shows in the row at once */
function MarkPicker({ grid, anchor, onClose }: { grid: BoardRow; anchor: HTMLElement; onClose(): void }) {
  const mark = useGridMark(grid.id);
  return <IconPicker name={grid.name} mark={mark} anchor={anchor} onSet={(m) => setMark(grid.id, m)} onClose={onClose} />;
}

export function SidePane({ user, boards, current, place, onSwitch, onNew, onRename }: Props) {
  const ui = useUi();
  /** a ChatForm conversation in the hand (chat/carryChat.ts): this menu can keep it, under Chats */
  const held = usePins().held;
  const viewer = user.role === "viewer";
  // what is folded is remembered on this device (the Beta line starts unfolded, as it did)
  const [shut, setShut] = useState<Set<string>>(() => (FLOWFORM ? new Set() : readShut()));
  useEffect(() => {
    if (!FLOWFORM) keepShut(shut);
  }, [shut]);
  const pinned = useGridPins();
  /** the grid whose icon is being chosen, and its row */
  const [marking, setMarking] = useState<{ grid: BoardRow; el: HTMLElement } | null>(null);
  // Contents are opt-in, independently of the tree's grid branches.
  const [contents, setContents] = useState<Set<string>>(() => new Set());
  const reading = ui.noteOpen?.board ?? ui.tableOpen?.board;
  useEffect(() => {
    if (reading) setContents((s) => s.has(reading) ? s : new Set(s).add(reading));
  }, [reading]);
  /** what is on each grid (its notes and its sheets), under its row in All Grids; read while All Grids shows */
  const rail = isRail(ui);
  // what's waiting for me in ChatForm, on the rail's Chats icon
  const chats = useChat().channels;
  const waiting = useMemo(() => (FLOWFORM || !rail ? NOTHING : chatTotals(Object.values(chats))), [chats, rail]);
  const allLive = ui.pane && !rail && ui.spacesView === "all";
  const onGridNow = place.kind === "grid" ? current : "";
  const notesOn = useGridNotes(allLive);
  const tablesKept = useGridTables(allLive);
  const tablesHere = useOpenGridTables(allLive ? onGridNow : "");
  const tablesOn = useMemo(() => (tablesHere && onGridNow ? { ...tablesKept, [onGridNow]: tablesHere } : tablesKept), [tablesKept, tablesHere, onGridNow]);
  /** where the server switch draws its panel: above the Settings band */
  const [serverSlot, setServerSlot] = useState<HTMLDivElement | null>(null);
  /** the grid being dragged, and the row (or "top") it's over */
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /** or the row it would stand above or below (its top and bottom edges): the side menu's own order, lib/gridOrder.ts */
  const [beside, setBeside] = useState<{ id: string; at: Beside } | null>(null);
  const gridOrder = useGridOrder();
  const foldedKinds = useFoldedKinds();
  const sorting = useMenuSorting();
  /** a kind group being dragged by its head, and the head it would stand above or below */
  const [kindDrag, setKindDrag] = useState<SpaceKind | null>(null);
  const [kindBeside, setKindBeside] = useState<{ kind: SpaceKind; at: Beside } | null>(null);
  /** rows spring to a new place only when the arrangement itself changes (not on every render: no measuring for nothing) */
  const arranged = useMemo(() => ({}), [gridOrder, sorting, foldedKinds, boards]); // eslint-disable-line react-hooks/exhaustive-deps
  /** the row whose name is being changed in place (a double-click on it) */
  const [renaming, setRenaming] = useState<string | null>(null);
  /** the pill's last segment, open: Notes, Tables and Chats to pick from */
  const [more, setMore] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const away = (e: PointerEvent) => !moreRef.current?.contains(e.target as Node) && setMore(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMore(false);
      moreRef.current?.querySelector<HTMLElement>("[data-pane-more]")?.focus();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc);
    };
  }, [more]);

  // grids, and note pages: notes are their own tree (Notes), never in Recent or All Grids (docs/notes.md)
  const listed = useMemo(() => boards.filter(isListedGrid), [boards]);
  const notes = useMemo(() => boards.filter((b) => isNoteKind(b.kind)), [boards]);
  // Selecting through a tab or search should also reveal the path.
  useEffect(() => {
    if (!onGridNow) return;
    const grid = listed.find((b) => b.id === onGridNow);
    if (!grid) return;
    const path = [...gridPath(grid, listed), grid];
    setShut((s) => {
      if (!path.some((b) => s.has(b.id))) return s;
      const next = new Set(s);
      for (const b of path) next.delete(b.id);
      return next;
    });
  }, [onGridNow]); // eslint-disable-line react-hooks/exhaustive-deps -- preserve manual folds on index refresh
  /** the tree a row (or the one being dragged) belongs to */
  const poolOf = (id: string | null) => (id && notes.some((b) => b.id === id) ? notes : listed);
  /** a parent's rows, in the order this person put them (Notes keeps its own) */
  const orderKey = (parent: string | null, pool: BoardRow[]) => (pool === notes ? "notes:" : "") + (parent ?? "");
  const kidsOf = (parent: string | null, pool: BoardRow[]) => sortedRows(childrenOf(parent, pool), gridOrder[orderKey(parent, pool)], pool === listed ? sorting.sort : "manual");
  const recent = useMemo(() => {
    const at = spaceOpenedAt();
    return [...listed].sort((a, b) => (at[b.id] ?? b.updated_at ?? 0) - (at[a.id] ?? a.updated_at ?? 0));
    // re-sorted when the open grid changes (it just became the most recent)
  }, [listed, current]); // eslint-disable-line react-hooks/exhaustive-deps

  const canTake = (into: string | null) => {
    if (!drag) return false;
    const pool = poolOf(drag);
    if (into === null) return !!parentOf(boards.find((b) => b.id === drag)!, pool);
    const target = pool.find((b) => b.id === into);
    // a note goes into a note, a grid into a grid (not a page or an app)
    if (!target || (pool === notes ? !isNoteKind(target.kind) : isPageKind(target.kind))) return false;
    return !wouldLoop(drag, into, pool) && boards.find((b) => b.id === drag)?.parent !== into;
  };
  const drop = async (into: string | null) => {
    const id = drag;
    setDrag(null);
    setOver(null);
    setBeside(null);
    if (!id || !canTake(into)) return;
    const pool = poolOf(id);
    const me = pool.find((b) => b.id === id);
    if (pool === notes) {
      const err = await fileGrid(id, into);
      if (err) return toast(err, "bad");
      return toast(into ? `${me?.name ?? "The note"} is inside ${pool.find((b) => b.id === into)?.name ?? "it"} now` : `${me?.name ?? "The note"} is back at the top of Notes`, "ok");
    }
    const err = await fileGrid(id, into);
    if (err) return toast(err, "bad");
    if (into) {
      setShut((s) => {
        const n = new Set(s);
        n.delete(into);
        return n;
      });
      setUi({ spacesView: "all" });
      toast(`${me?.name ?? "The grid"} is inside ${listed.find((b) => b.id === into)?.name ?? "it"} now`, "ok");
    } else toast(`${me?.name ?? "The grid"} is back at the top of All Grids`, "ok");
  };

  /** can what's held stand beside this row (in its parent's list)? */
  const canBeside = (target: string) => {
    if (!drag || drag === target) return false;
    const pool = poolOf(drag);
    const t = pool.find((b) => b.id === target);
    if (!t) return false;
    const p = parentOf(t, pool)?.id ?? null;
    return p === null || !wouldLoop(drag, p, pool);
  };
  /** put what's held above or below a row: into that row's parent if it was elsewhere, then in that place */
  const dropBeside = async (target: string, at: Beside) => {
    const id = drag;
    setDrag(null);
    setOver(null);
    setBeside(null);
    if (!id || !canBeside(target)) return;
    const pool = poolOf(id);
    const t = pool.find((b) => b.id === target)!;
    const me = pool.find((b) => b.id === id);
    const parent = parentOf(t, pool)?.id ?? null;
    if (me && (parentOf(me, pool)?.id ?? null) !== parent) {
      const err = await fileGrid(id, parent);
      if (err) return toast(err, "bad");
    }
    const placed = placeBeside(kidsOf(parent, pool).map((b) => b.id), id, target, at);
    if (pool === listed && sorting.sort !== "manual") {
      // moved by hand while sorted: what was showing becomes your order, every list of it, and the menu says so
      const lists: Record<string, string[]> = {};
      for (const p of [null, ...listed.map((b) => b.id)]) {
        const ids = kidsOf(p, listed).map((b) => b.id);
        if (ids.length) lists[orderKey(p, listed)] = ids;
      }
      lists[orderKey(parent, pool)] = placed;
      setOrders(lists);
      setSorting({ sort: "manual" });
      return toast(`Sorted by your order now: ${SORT_NAME[sorting.sort]} order kept as it showed, with ${me?.name ?? "that grid"} moved`, "ok");
    }
    setOrder(orderKey(parent, pool), placed);
  };
  /** a tree row takes what's held three ways: its top edge above it, its middle inside it, its bottom edge below it */
  /** a pinned row takes another grid above or below it: that is the pins' order (and pins it, from the tree) */
  const pinDropProps = (b: BoardRow) => ({
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (!drag || drag === b.id || !listed.some((g) => g.id === drag)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const r = e.currentTarget.getBoundingClientRect();
      const at = zoneOf(e.clientY, r.top, r.height, false) as Beside;
      if (beside?.id !== `pin:${b.id}` || beside.at !== at) setBeside({ id: `pin:${b.id}`, at });
    },
    onDragLeave: () => beside?.id === `pin:${b.id}` && setBeside(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (drag && beside) setPins(placeBeside(pinned, drag, b.id, beside.at));
      setDrag(null);
      setOver(null);
      setBeside(null);
    },
  });
  const rowDropProps = (b: BoardRow, tree: boolean, pin = false) =>
    pin
      ? pinDropProps(b)
      : !tree
      ? dropProps(b.id)
      : {
          onDragOver: (e: React.DragEvent<HTMLElement>) => {
            const r = e.currentTarget.getBoundingClientRect();
            const z = zoneOf(e.clientY, r.top, r.height, canTake(b.id));
            if (z === "inside") {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (over !== b.id) setOver(b.id);
              if (beside) setBeside(null);
              return;
            }
            if (!canBeside(b.id)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (over === b.id) setOver(null);
            if (beside?.id !== b.id || beside.at !== z) setBeside({ id: b.id, at: z });
          },
          onDragLeave: (e: React.DragEvent<HTMLElement>) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            if (over === b.id) setOver(null);
            if (beside?.id === b.id) setBeside(null);
          },
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            if (beside?.id === b.id) void dropBeside(b.id, beside.at);
            else void drop(b.id);
          },
        };

  const dragProps = (b: BoardRow) =>
    viewer || b.role === "viewer" || renaming === b.id
      ? {}
      : {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.setData(DRAG, b.id);
            // a note can also be dropped on a section of the open grid: it goes there as a card (the same note)
            if (isNoteKind(b.kind)) e.dataTransfer.setData(NOTE_PAGE_MIME, b.id);
            e.dataTransfer.effectAllowed = isNoteKind(b.kind) ? "copyMove" : "move";
            setDrag(b.id);
          },
          onDragEnd: () => {
            setDrag(null);
            setOver(null);
            setBeside(null);
          },
        };
  const dropProps = (into: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canTake(into)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (over !== (into ?? "top")) setOver(into ?? "top");
    },
    onDragLeave: () => over === (into ?? "top") && setOver(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      void drop(into);
    },
  });

  /**
   * A grid's right-click in the side menu (2026-12-13, Josh: "I can't right click context menu on grids in the left
   * panel, I'd like to be able to archive them, delete them, copy them, and all sorts of normal features you'd
   * expect"): open it, rename it where it stands, a new grid inside, a copy, its link, bring it to the top, and
   * archive it. A grid is never deleted: archived, it leaves every list with every card kept, and Archived grids at
   * the foot of the list brings it back. Writing ones are left out for someone who can only look.
   */
  const gridMenu = (b: BoardRow, parent: BoardRow | null, mine: boolean, note: boolean, el: HTMLElement): MenuItem[] => {
    const what = note ? "page" : "grid";
    const link = `${window.location.origin}${window.location.pathname}?board=${encodeURIComponent(b.id)}`;
    const own = b.id === "company" || b.id.startsWith("foundation-");
    return [
      { icon: "↗", label: "Open", action: () => onSwitch(b.id) },
      ...(mine ? [{ icon: "✎", label: "Rename", hint: "Or double-click its name", action: () => setRenaming(b.id) }] : []),
      ...(!FLOWFORM && !note
        ? [
            { icon: "◐", label: "Icon and colour…", hint: "In your menu only", action: () => setMarking({ grid: b, el }) },
            { icon: pinned.includes(b.id) ? "✕" : "⚲", label: pinned.includes(b.id) ? "Unpin" : "Pin to the top", hint: pinned.includes(b.id) ? "It keeps its place in the tree" : "Also listed under Pinned, in your menu only", action: () => togglePin(b.id) },
          ]
        : []),
      ...(mine && CREATE_LIVE && !FLOWFORM && (note || !isPageKind(b.kind ?? "grid")) ? [{ icon: "＋", label: `New ${what} inside`, action: () => onNew(note ? "note" : "grid", b.id) }] : []),
      ...displayItems(b, viewer),
      { divider: true as const },
      ...(!viewer && !FLOWFORM && !note
        ? [
            {
              icon: "⧉",
              label: "Make a copy",
              hint: "Its sections, cards and words, as a new grid beside it",
              action: () =>
                void copyGrid(b).then(
                  (id) => (toast(`Made ${b.name} copy`, "ok"), id && onSwitch(id)),
                  (e: Error) => toast(e.message, "bad"),
                ),
            },
          ]
        : []),
      { icon: "🔗", label: "Copy its link", action: () => void navigator.clipboard?.writeText(link).then(() => toast("Link copied", "ok"), () => toast("Couldn't copy the link", "warn")) },
      ...(mine && parent ? [{ icon: "⤒", label: `Bring to the top`, hint: `Out of ${parent.name}`, action: () => void fileGrid(b.id, null).then((err) => err && toast(err, "bad")) }] : []),
      ...(mine && !FLOWFORM && !own
        ? [
            { divider: true as const },
            {
              icon: "⊟",
              label: "Archive…",
              hint: "Off every list, every card kept; Archived grids brings it back",
              action: () =>
                openContextMenu(
                  window.innerWidth / 2 - 130,
                  window.innerHeight / 3,
                  [
                    { heading: `Archive ${b.name}?` },
                    { icon: "⊟", label: "Archive it", hint: "It leaves every list; its cards are kept and it can be restored", danger: true, action: () => void archive(b) },
                    { icon: "←", label: "Keep it", action: () => {} },
                  ],
                  { kind: "Archive", name: b.name, el: null },
                ),
            },
          ]
        : []),
    ];
  };
  const archive = async (b: BoardRow) => {
    const err = await archiveGrid(b.id);
    if (err) return toast(err, "bad");
    toast(`${b.name} is archived, every card kept. Archived grids, at the foot of the list, brings it back`, "ok");
    if (b.id === current) {
      const next = boards.find((x) => x.id !== b.id && isListedGrid(x));
      if (next) onSwitch(next.id);
    }
  };
  const atDepth = (d: number) => ({ ["--depth" as string]: d }) as React.CSSProperties;
  const row = (b: BoardRow, depth: number, tree: boolean, pin = false): React.ReactNode => {
    const pool = poolOf(b.id);
    const kids = tree ? kidsOf(b.id, pool) : [];
    const parent = parentOf(b, pool);
    const kind = b.kind ?? "grid";
    const note = isNoteKind(kind);
    // a grid's own notes and sheets, under it with the grids inside it (All Grids only)
    const itsNotes = tree && !note ? (notesOn[b.id] ?? []) : [];
    const itsTables = tree && !note ? (tablesOn[b.id] ?? []) : [];
    const count = itsNotes.length + itsTables.length;
    const open = !shut.has(b.id);
    const revealed = contents.has(b.id);
    const flip = () => setShut((s) => {
      const next = new Set(s);
      if (open) next.add(b.id);
      else next.delete(b.id);
      return next;
    });
    const toggleContents = () => setContents((s) => {
      const next = new Set(s);
      if (revealed) next.delete(b.id);
      else next.add(b.id);
      return next;
    });
    const mine = !viewer && b.role !== "viewer";
    /** this row's name for the drop marks: a pinned grid is listed twice */
    const here = pin ? `pin:${b.id}` : b.id;
    return (
      <motion.div key={b.id} className="grid-node" layout="position" layoutDependency={arranged} transition={settleSpring}>
        <div
          className={`space-row${b.id === current && place.kind === "grid" && ui.noteOpen?.board !== b.id && ui.tableOpen?.board !== b.id ? " is-current" : ""}${drag === b.id ? " is-dragging" : ""}${over === here ? " is-over" : ""}${beside?.id === here ? ` is-${beside.at}` : ""}`}
          style={atDepth(depth)}
          data-space-drop={b.id}
          data-space-name={b.name}
          data-space-kind={kind}
          data-grid-row={pin ? undefined : b.id}
          data-pin-row={pin ? b.id : undefined}
          data-depth={depth}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openContextMenu(e.clientX, e.clientY, gridMenu(b, parent, mine, note, e.currentTarget), { kind: KIND_NAME[kind], name: b.name, el: e.currentTarget });
          }}
          {...dragProps(b)}
          {...rowDropProps(b, tree, pin)}
        >
          {tree && kids.length > 0 ? (
            <button type="button" className={`grid-caret${open ? " is-open" : ""}`} aria-expanded={open} aria-label={open ? `Fold ${b.name}` : `Unfold ${b.name}`} onClick={flip}>
              <ChevronGlyph />
            </button>
          ) : (
            tree && <span className="grid-caret is-none" aria-hidden />
          )}
          {renaming === b.id && !pin ? (
            <PaneRename
              name={b.name}
              glyph={<SpaceGlyph space={b} />}
              onDone={(name) => {
                setRenaming(null);
                if (name) onRename(b.id, name);
              }}
            />
          ) : (
          <button
            type="button"
            className="pane-row space-open"
            onPointerEnter={() => void warmBoard(b.id)}
            onClick={() => {
              if (!open) flip();
              onSwitch(b.id);
            }}
            onDoubleClick={() => mine && setRenaming(b.id)}
            data-tip={`${b.name} · ${KIND_NAME[kind]}${parent ? ` · inside ${parent.name}` : ""}${mine ? " · double-click to rename" : ""}${viewer ? "" : note ? " · drag onto a note to put it inside, or onto a section to put it on the grid"  : tree ? " · drag onto a grid to put it inside, or above or below one to move it" : " · drag onto a grid to put it inside"}`}
          >
            <span className="pane-glyph" aria-hidden>
              <SpaceGlyph space={b} />
            </span>
            <span className="pane-label" title={b.name}>
              {b.name}
            </span>
            {/* who else is on it, people and agents (2026-11-21) */}
            <HereStack boardId={b.id} me={user.id} />
            <GridStreamMark id={b.id} />
            {b.id === LOCAL_GRID_ID && <LocalRowDot />}
            {!tree && parent && <span className="pane-when" title={parent.name}>{parent.name}</span>}
            {tree && kids.length > 0 && count === 0 && <span className="pane-when">{kids.length}</span>}
          </button>
          )}
          {count > 0 && renaming !== b.id && (
            <button type="button" className="grid-reveal" draggable={false} data-grid-reveal={b.id} aria-expanded={revealed}
              aria-label={`${revealed ? "Hide" : "Show"} notes and tables in ${b.name}`}
              data-tip={`${itsNotes.length} ${itsNotes.length === 1 ? "note" : "notes"} · ${itsTables.length} ${itsTables.length === 1 ? "table" : "tables"}`}
              onClick={toggleContents}>
              <ContentsGlyph size={14} />
              <span className="pane-when">{count}</span>
            </button>
          )}
          {tree && mine && renaming !== b.id && (note || !isPageKind(kind)) && (
            <button type="button" className="space-move" onClick={CREATE_LIVE ? () => onNew(note ? "note" : "grid", b.id) : undefined} aria-label={`Create new ${note ? "note" : "grid"} inside ${b.name}`} {...tbiAction(CREATE_LIVE, note ? "New note inside" : "New grid inside")}>
              <PlusGlyph />
            </button>
          )}
        </div>
        {tree && open && kids.length > 0 && (
          <div className="grid-kids" role="group" aria-label={`Inside ${b.name}`} style={atDepth(depth)}>
            {kids.map((k) => row(k, depth + 1, true))}
          </div>
        )}
        {revealed && count > 0 && <GridContents grid={b} depth={depth} current={b.id === onGridNow} notes={itsNotes} tables={itsTables} pages={notes} canWrite={!viewer} onRename={onRename} />}
      </motion.div>
    );
  };

  /** the kind groups in the person's order, and the ones with something in them */
  const kindOrder = orderedIds(KIND_GROUPS, gridOrder[KINDS_KEY]) as SpaceKind[];
  const kindsShown = kindOrder.filter((k) => listed.some((b) => !parentOf(b, listed) && (b.kind ?? "grid") === k));
  /** the grids with others inside them */
  const folders = listed.filter((b) => childrenOf(b.id, listed).length > 0).map((b) => b.id);
  const pins = FLOWFORM ? [] : pinned.map((id) => listed.find((b) => b.id === id)).filter((b): b is BoardRow => !!b);

  /** move a row one place among its own with the keyboard (Alt and an arrow): the pins, or a parent's rows */
  const nudge = (el: HTMLElement, by: 1 | -1) => {
    const pin = el.dataset.pinRow;
    const id = pin ?? el.dataset.gridRow;
    if (!id || viewer) return;
    if (pin) {
      const i = pinned.indexOf(id);
      const shown = pins.map((b) => b.id);
      const next = shown[shown.indexOf(id) + by];
      if (i >= 0 && next) setPins(placeBeside(pinned, id, next, by > 0 ? "after" : "before"));
      return;
    }
    const pool = poolOf(id);
    const b = pool.find((x) => x.id === id);
    if (!b) return;
    if (pool === listed && sorting.sort !== "manual") return toast(`Sorted by ${SORT_NAME[sorting.sort].toLowerCase()}: choose Your order to move grids`, "warn");
    const parent = parentOf(b, pool)?.id ?? null;
    // at the top, by kind, a row's neighbours are the ones of its kind
    const kin = kidsOf(parent, pool).filter((x) => parent !== null || pool === notes || !sorting.byKind || (x.kind ?? "grid") === (b.kind ?? "grid"));
    const next = kin[kin.findIndex((x) => x.id === id) + by];
    if (next) setOrder(orderKey(parent, pool), placeBeside(kidsOf(parent, pool).map((x) => x.id), id, next.id, by > 0 ? "after" : "before"));
  };
  /** the arrow keys walk the rows that show, whatever the list; F2 renames, Alt and an arrow moves a grid */
  const treeKeys = (e: React.KeyboardEvent<HTMLElement>) => {
    const from = e.target as HTMLElement;
    if (FLOWFORM || e.ctrlKey || e.metaKey || e.shiftKey || from.matches("input, textarea, select, [contenteditable]")) return;
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>(".pane-row, .grid-kind-head, .grid-note-where-btn, .ss-row, .ss-project-name")].filter((el) => el.offsetParent !== null && !el.closest("[role=listbox], .is-renaming"));
    const line = from.closest<HTMLElement>(".space-row");
    const at = stops.findIndex((el) => el === from || el === line?.querySelector(".space-open"));
    if (at < 0) return;
    if (e.key === "F2" && line?.dataset.gridRow) {
      const b = boards.find((x) => x.id === line.dataset.gridRow);
      if (!b || viewer || b.role === "viewer") return;
      e.preventDefault();
      return setRenaming(b.id);
    }
    if (e.altKey) {
      if (!line || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      e.preventDefault();
      return nudge(line, e.key === "ArrowDown" ? 1 : -1);
    }
    const foldOf = (el: HTMLElement) => (el.matches("[aria-expanded]") ? el : el.closest(".space-row")?.querySelector<HTMLElement>(":scope > .grid-caret[aria-expanded]"));
    const rows = stops.map((el) => {
      const fold = foldOf(el);
      const depth = Number(el.closest<HTMLElement>(".space-row")?.dataset.depth ?? (el.matches(".grid-kind-head, .ss-project-name") ? -1 : 0));
      return { depth, open: fold ? fold.getAttribute("aria-expanded") === "true" : undefined };
    });
    const move = treeKey(rows, at, e.key);
    if (!move) return;
    e.preventDefault();
    if ("to" in move) stops[move.to].focus();
    else foldOf(stops[at])?.click();
  };

  /** the lists, as the strip draws them */
  const views: PaneView<UiState["spacesView"]>[] = VIEWS.map((v) => ({
    id: v,
    name: VIEW_NAME[v],
    hint: VIEW_HINT[v],
    glyph: viewGlyph(v),
    over: (v === "all" && over === "top" && poolOf(drag) !== notes) || (v === "notes" && over === "top" && poolOf(drag) === notes) || (v === "chats" && !!held),
    drop: v === "all" || (v === "notes" && ui.spacesView === "notes") ? dropProps(null) : undefined,
  }));

  /** how All Grids is sorted, said at its top, and pressed to change (2026-12-15) */
  const sortMenu = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sorts: MenuSort[] = ["manual", "name", "changed"];
    openContextMenu(
      r.left,
      r.bottom + 4,
      [
        ...sorts.map((v) => ({ icon: sorting.sort === v ? "✓" : " ", label: SORT_NAME[v], hint: SORT_HINT[v], on: sorting.sort === v, action: () => setSorting({ sort: v }) })),
        { divider: true as const },
        { heading: "Group" },
        { icon: sorting.byKind ? "✓" : " ", label: "By kind", hint: "Grids, Presentations, Apps, Web pages: each folds, and moves by its name", on: sorting.byKind, action: () => setSorting({ byKind: true }) },
        { icon: sorting.byKind ? " " : "✓", label: "One list", hint: "Every kind together", on: !sorting.byKind, action: () => setSorting({ byKind: false }) },
        ...(FLOWFORM || !folders.length
          ? []
          : [
              { divider: true as const },
              { icon: "▸", label: "Fold everything", hint: "Only the top of the tree shows", action: () => setShut(new Set(folders)) },
              { icon: "▾", label: "Unfold everything", hint: "Every grid shows", action: () => setShut(new Set()) },
            ]),
      ],
      { kind: "Sort", name: "All Grids", el: e.currentTarget },
    );
  };
  const sortLine = listed.length > 1 && (
    <div className="grid-sort-line">
      <button type="button" className="grid-sort" onClick={sortMenu} aria-haspopup="menu" aria-label={`Sorted by ${SORT_NAME[sorting.sort]}${sorting.byKind ? ", by kind" : ""}: change`} data-tip={`Sort grids · ${SORT_NAME[sorting.sort]}${sorting.byKind ? " · By kind" : ""}`} data-grid-sort={sorting.sort}>
        <SortGlyph />
        <span>{SORT_NAME[sorting.sort]}</span>
        {sorting.byKind && <span className="grid-sort-by">· by kind</span>}
        <MoreChevron />
      </button>
    </div>
  );

  return (
    <AnimatePresence initial={false}>
      {/* in ChatForm the menu stands as a rail of icons (2026-12-04, Josh: "collapse the left panel to a single icon
          pane on the left that can be un-collapsed"): un-collapse at its top, then each list (pressing one opens the
          menu on it), Settings and you at its foot */}
      {rail && (
        <motion.aside key="rail" className={`side-pane side-rail floor-pane${FLOWFORM ? "" : " is-marked"}`} style={{ width: RAIL_W }} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={paneSpring} aria-label="Foundation menu, as icons" data-side-rail data-tip-rail={FLOWFORM ? undefined : ""}>
          <button type="button" className="rail-btn" onClick={() => setUi({ chatRail: false, pane: true, paneView: "spaces" })} aria-label="Open the side menu" aria-expanded={false} data-tip="Open the side menu" data-rail-open>
            <RailGlyph out />
          </button>
          <span className="rail-rule" aria-hidden />
          {VIEWS.map((v) => (
            <button key={v} type="button" className={`rail-btn${v === "chats" && held ? " is-over" : ""}`} onClick={() => setUi({ chatRail: false, pane: true, paneView: "spaces", spacesView: v })} aria-label={v === "chats" && waiting.total ? `Chats · ${totalsWords(waiting)}` : VIEW_NAME[v]} data-tip={v === "chats" && waiting.total ? `Chats · ${totalsWords(waiting)}` : VIEW_NAME[v]} data-rail-view={v}>
              {viewGlyph(v)}
              {v === "chats" && waiting.total > 0 && <span className="pane-badge" aria-hidden>{waiting.total > 99 ? "99+" : waiting.total}</span>}
            </button>
          ))}
          <span className="rail-gap" />
          <button type="button" className="rail-btn" onClick={() => goSettings()} aria-label="Settings" data-tip="Settings" data-place="settings">
            <SunGlyph />
          </button>
          <span className="me-avatar rail-me" style={{ background: user.color }} title={FLOWFORM ? user.name : undefined} data-tip={user.name}>
            {initials(user.name)}
          </span>
        </motion.aside>
      )}
      {ui.pane && !rail && (
        <motion.aside key="pane" className={`side-pane floor-pane${FLOWFORM ? "" : " is-marked"}`} style={{ width: ui.paneW }} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={paneSpring} aria-label="Foundation menu">
          {/* how the grids are listed, at the top of them; the rows start at the selector's own left edge */}
          <div className={`pane-pick${FLOWFORM ? "" : " has-views"}`}>
            {!FLOWFORM ? (
              <PaneViews
                views={views}
                now={ui.spacesView}
                onPick={(v, by) => {
                  // from a grid, a press on Chats lists the person's rooms here and opens ChatForm's tab on the right (2026-12-09)
                  if (v === "chats" && by === "press" && !ui.inChat) return void (openChatsBeside() || goChat("chat"));
                  setUi({ spacesView: v });
                }}
              />
            ) : (
            <div className="pane-seg" role="tablist" aria-label="How grids are listed">
              {SEG_VIEWS.map((v) => (
                <button key={v} type="button" role="tab" aria-selected={ui.spacesView === v} className={`pane-seg-btn${ui.spacesView === v ? " is-on" : ""}${v === "all" && over === "top" && poolOf(drag) !== notes ? " is-over" : ""}`} onClick={() => setUi({ spacesView: v })} data-pane-seg={v} {...(v === "all" ? dropProps(null) : {})}>
                  {VIEW_NAME[v]}
                </button>
              ))}
              {/* the other lists: the segment names the one that's showing (its mark and its word), or says More */}
              <div className="pane-more" ref={moreRef}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isMore(ui.spacesView)}
                  aria-haspopup="menu"
                  aria-expanded={more}
                  aria-label={isMore(ui.spacesView) ? `${VIEW_NAME[ui.spacesView]}: choose another list` : "More lists: Notes, Tables, Sessions, Chats"}
                  className={`pane-seg-btn pane-seg-more${isMore(ui.spacesView) ? " is-on" : ""}${more ? " is-open" : ""}${(over === "top" && poolOf(drag) === notes) || held ? " is-over" : ""}`}
                  onClick={() => setMore((m) => !m)}
                  data-pane-seg={isMore(ui.spacesView) ? ui.spacesView : "more"}
                  data-pane-more
                  {...(ui.spacesView === "notes" ? dropProps(null) : {})}
                >
                  {isMore(ui.spacesView) && viewGlyph(ui.spacesView)}
                  <span className="pane-seg-word">{isMore(ui.spacesView) ? VIEW_NAME[ui.spacesView] : "More"}</span>
                  <MoreChevron />
                </button>
                {more && (
                  <div className="pane-more-menu" role="menu" aria-label="More lists">
                    {MORE_VIEWS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        role="menuitemradio"
                        aria-checked={ui.spacesView === v}
                        className={`pane-more-item${ui.spacesView === v ? " is-on" : ""}`}
                        onClick={() => {
                          setMore(false);
                          // from a grid, Chats lists the person's rooms here and opens ChatForm's tab on the right (2026-12-09);
                          // where there is no right tab (the Beta line) it is ChatForm itself, the menu on its rail
                          if (v === "chats" && !ui.inChat) return void (openChatsBeside() || goChat("chat"));
                          setUi({ spacesView: v });
                        }}
                        data-pane-pick={v}
                      >
                        <span className="pane-more-glyph" aria-hidden>
                          {viewGlyph(v)}
                        </span>
                        <span className="pane-more-name">{VIEW_NAME[v]}</span>
                        <span className="pane-more-hint">{v === "chats" && !ui.inChat && FLOWFORM ? "Opens ChatForm" : MORE_HINT[v]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            )}
            {!viewer && (
              <button type="button" className="pane-new" onClick={CREATE_LIVE ? () => onNew(ui.spacesView === "notes" ? "note" : "grid") : undefined} aria-label={ui.spacesView === "notes" ? "Create new note" : "Create new grid"} {...tbiAction(CREATE_LIVE, ui.spacesView === "notes" ? "New note" : "New grid")} data-pane-new={ui.spacesView === "notes" ? "note" : "grid"}>
                <PlusGlyph />
              </button>
            )}
          </div>

          <div className={`pane-scroll${held ? " is-chat-target" : ""}${held?.over ? " is-chat-over" : ""}`} onKeyDown={treeKeys}>
            {ui.spacesView === "chats" ? (
              <section className="pane-group">
                <SideChats place={place} />
              </section>
            ) : ui.spacesView === "sessions" ? (
              <section className="pane-group is-sessions" aria-label="Sessions">
                <SideSessions live={ui.pane && !rail} onOpenGrid={onSwitch} canWrite={!viewer} />
              </section>
            ) : ui.spacesView === "tables" ? (
              <section className="pane-group is-notes is-tables" aria-label="Tables">
                <GridTablesTree grids={listed} current={place.kind === "grid" ? current : ""} live={ui.pane && ui.spacesView === "tables"} canWrite={!viewer} />
              </section>
            ) : ui.spacesView === "notes" ? (
              <section className="pane-group is-notes" aria-label="Notes">
                <div className="pane-eyebrow">Pages</div>
                {kidsOf(null, notes).map((b) => row(b, 0, true))}
                {notes.length === 0 && (
                  <div className="pane-empty is-create">
                    <span>No pages yet. A page opens here full size, and can go on any grid.</span>
                    {!viewer && (
                      <button className="f-pill is-accent" onClick={CREATE_LIVE ? () => onNew("note") : undefined} {...tbiAction(CREATE_LIVE, "New note")}>
                        New note
                      </button>
                    )}
                  </div>
                )}
                {drag && poolOf(drag) === notes && parentOf(boards.find((b) => b.id === drag)!, notes) && (
                  <div className={`grid-top-drop${over === "top" ? " is-over" : ""}`} {...dropProps(null)}>
                    Drop here to bring it to the top
                  </div>
                )}
                <GridNotesTree grids={listed} pages={notes} current={place.kind === "grid" ? current : ""} live={ui.pane && ui.spacesView === "notes"} onRename={viewer ? undefined : onRename} />
              </section>
            ) : (
            <section className="pane-group">
              {ui.spacesView === "recent"
                ? <><div className="pane-eyebrow">Recently opened</div>{recent.map((b) => row(b, 0, false))}</>
                : (
                  <>
                    <FindInGrids grids={listed} notes={notesOn} tables={tablesOn} onSwitch={onSwitch} sort={sortLine}>
                    <SideHuddles board={place.kind === "grid" ? current : null} canWrite={!viewer} />
                    {pins.length > 0 && (
                      <div className="grid-kind is-pinned" role="group" aria-label="Pinned" data-grid-kind={PINNED}>
                        <button type="button" className="grid-kind-head" aria-expanded={!foldedKinds.includes(PINNED)} aria-label={foldedKinds.includes(PINNED) ? "Unfold Pinned" : "Fold Pinned"} onClick={() => flipKind(PINNED)} data-tip="Pinned · drag to put them in order">
                          <span className={`grid-caret${foldedKinds.includes(PINNED) ? "" : " is-open"}`} aria-hidden>
                            <ChevronGlyph />
                          </span>
                          <PinGlyph size={14} />
                          <span className="grid-kind-name">Pinned</span>
                          <span className="pane-when">{pins.length}</span>
                        </button>
                        {!foldedKinds.includes(PINNED) && pins.map((b) => row(b, 0, false, true))}
                      </div>
                    )}
                    {!sorting.byKind
                      ? kidsOf(null, listed).map((b) => row(b, 0, true))
                      : kindsShown.map((k) => {
                    const rows = kidsOf(null, listed).filter((b) => (b.kind ?? "grid") === k);
                    const folded = foldedKinds.includes(k);
                    return (
                      <motion.div key={k} className={`grid-kind${kindDrag === k ? " is-dragging" : ""}`} role="group" aria-label={GROUP_NAME[k]} data-grid-kind={k} layout="position" layoutDependency={arranged} transition={settleSpring}>
                        <button
                          type="button"
                          className={`grid-kind-head${kindBeside?.kind === k ? ` is-${kindBeside.at}` : ""}`}
                          aria-expanded={!folded}
                          aria-label={folded ? `Unfold ${GROUP_NAME[k]}` : `Fold ${GROUP_NAME[k]}`}
                          data-tip={`${GROUP_NAME[k]} · press to ${folded ? "unfold" : "fold"} · drag to move the group`}
                          onClick={() => flipKind(k)}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(KIND_DRAG, k);
                            e.dataTransfer.effectAllowed = "move";
                            setKindDrag(k);
                          }}
                          onDragEnd={() => (setKindDrag(null), setKindBeside(null))}
                          onDragOver={(e) => {
                            if (!kindDrag || kindDrag === k) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            const r = e.currentTarget.getBoundingClientRect();
                            const at = zoneOf(e.clientY, r.top, r.height, false) as Beside;
                            if (kindBeside?.kind !== k || kindBeside.at !== at) setKindBeside({ kind: k, at });
                          }}
                          onDragLeave={() => kindBeside?.kind === k && setKindBeside(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            const held = kindDrag;
                            setKindDrag(null);
                            setKindBeside(null);
                            if (held && held !== k) setOrder(KINDS_KEY, placeBeside(kindOrder, held, k, kindBeside?.kind === k ? kindBeside.at : "before"));
                          }}
                        >
                          <span className={`grid-caret${folded ? "" : " is-open"}`} aria-hidden>
                            <ChevronGlyph />
                          </span>
                          <SpaceGlyph space={{ kind: k }} size={14} />
                          <span className="grid-kind-name">{GROUP_NAME[k]}</span>
                          <span className="pane-when">{rows.length}</span>
                        </button>
                        {!folded && rows.map((b) => row(b, 0, true))}
                      </motion.div>
                    );
                  })}
                    {!viewer && !FLOWFORM && <ArchivedGrids />}
                    </FindInGrids>
                  </>
                )}
              {listed.length === 0 && (
                <div className="pane-empty is-create">
                  <span>No grids yet.</span>
                  {!viewer && (
                    <button className="f-pill is-accent" onClick={CREATE_LIVE ? () => onNew("grid") : undefined} {...tbiAction(CREATE_LIVE, "New grid")}>
                      New grid
                    </button>
                  )}
                </div>
              )}
              {drag && parentOf(boards.find((b) => b.id === drag)!, listed) && (
                <div className={`grid-top-drop${over === "top" ? " is-over" : ""}`} {...dropProps(null)}>
                  Drop here to bring it to the top
                </div>
              )}
            </section>
            )}
          </div>

          {/* the server pill's panel opens here, in the menu's flow right above the Settings band (2026-11-18) */}
          <div className="pane-server-slot" ref={setServerSlot} />
          {/* Settings, and the server this app talks to as a small pill to its right in the same band (2026-11-17) */}
          <section className="pane-band pane-low pane-low-row">
            <button type="button" className={`pane-row pane-place${place.kind === "settings" ? " is-current" : ""}`} onClick={() => goSettings()} data-place="settings">
              <span className="pane-glyph" aria-hidden>
                <SunGlyph />
              </span>
              <span className="pane-label">Settings</span>
            </button>
            <ServerSwitch where="pane" host={serverSlot} />
          </section>
          <footer className="pane-foot">
            {/* you: press for your profile (which account, your photo, sign out) — 2026-12-04 */}
            <ProfileFoot user={user} grid={onGridNow} />
            {/* in ChatForm: back to the rail of icons */}
            {ui.inChat && (
              <button type="button" className="pane-new pane-to-rail" onClick={() => setUi({ chatRail: true })} aria-label="Fold the side menu to icons" data-tip="Fold to icons" data-rail-fold>
                <RailGlyph out={false} />
              </button>
            )}
            {/* day and night, right of you, at the foot's other end (2026-11-18, Josh: "to the right of the profile button … on the other side") */}
            <NightOrb onToggle={() => setNight(!isNight())} />
          </footer>

          <FloorEdge side="right" value={ui.paneW} {...WIDTHS.pane} onChange={(w) => setUi({ paneW: w })} label="Foundation menu" />
          {marking && <MarkPicker grid={marking.grid} anchor={marking.el} onClose={() => setMarking(null)} />}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

/**
 * The floorplan is a map of Foundation's own code (every part, file and connection, in plain words),
 * made with the floorplan plugin and exported to `public/floorplan.html` — a static page the client
 * serves. Rebuild it after a release: see docs/floorplan.md. Linked from Settings → Plan.
 */
export const FLOORPLAN_URL = "/floorplan.html";

export function ago(at: number) {
  const s = Math.max(1, Math.round((Date.now() - at) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}
