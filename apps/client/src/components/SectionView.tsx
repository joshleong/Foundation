import { ModeArt } from "./ModeArt";
import { FLOWFORM } from "../backend/line";
import { CHAT_MESSAGE_MIME, landingOf, type DraggedMessage } from "../chat/chatDrop";
import { CLIP_MIME } from "../capture/clip";
import { dropClip } from "../capture/drop";
import { CHAT_REMOTE } from "../chat/server";
import { fetchFile } from "../lib/api";
import { SectionCouncilChip, SectionCouncilTile } from "../characters/SectionCouncilChip";
import { SectionFlows } from "../neuron/SectionFlows";
import { NeuronGlyph } from "../neuron/NeuronGlyph";
import { openNeuron } from "../neuron/open";
import { LocalSectionChip } from "../panels/LocalView";
import { openCouncil } from "../lib/councilOpen";
import { Fragment, Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { sectionInset, type GridTracks, type SectionMode } from "@foundation/protocol";
import { SECTION_MODE_INFO, modeInfo } from "../lib/sectionModes";
import { FlowBar, FlowScroller } from "./FlowScroll";
import {
  CONTENT_PAD,
  SECTION_HEADER,
  Section,
  addNote,
  addMedia,
  renameNote,
  getState,
  cellAtWorld,
  edgeAtWorld,
  moveSectionToEdge,
  type BoardEdge,
  effectivePos,
  gridSize,
  levelUp,
  openLevel,
  subscribe,
  holdSectionFit,
  pinnedScale,
  sectionFlow,
  sideSized,
  gridSized,
  inGrid,
  type AnyObject,
  setActiveObject,
  liveFit,
  moveSectionTo,
  objectPixelSize,
  removeSection,
  renameSection,
  requestRemoveSection,
  releaseSectionFit,
  requestSnap,
  sectionRestRect,
  startSectionEase,
  setActiveSection,
  setSectionDragTarget,
  splitSection,
  useSection,
} from "../state/store";
import { HAS_STANDS, boardStand } from "../lib/boardStep";
import { useDockGuide } from "../lib/dockGuide";
import { DockGuides } from "./DockGuides";
import { NewSectionGhost, sectionPlace } from "./NewSectionGhost";
import { FlowLattice } from "./FlowLattice";
import { hasRibbon, headHeight } from "../lib/sectionHead";
import { RibbonFace } from "./RibbonFace";
import { SectionLayoutEditor } from "./SectionLayoutEditor";
import { Spring, presets } from "../physics/spring";
import { TableView } from "./TableView";
// MapLibre is ~1 MB: load it only when a board has a map
const MapView = lazy(() => import("./MapView").then((m) => ({ default: m.MapView })));
import { NoteView } from "./NoteView";
import { TextView } from "./TextView";
import { MediaView } from "./MediaView";
import { PANEL_GLYPH, PanelView } from "../panels/PanelView";
import { SlackMark } from "./SlackMark";
import { UploadTray } from "../shell/UploadTray";
import { SectionCrew } from "./SectionCrew";
import { isHostable } from "@foundation/protocol";
import { getObject, isPanel } from "../state/store";
import { ingest, ingestDrop } from "../lib/ingest";
import "../lib/fileDrag";
import { farFit, watchFar } from "../lib/farDetail";
import "./far-detail.css";
if (FLOWFORM) void import("./far-detail-beta.css");
import "../ink/ink.css";
import { SectionEmpty } from "../panels/SectionEmpty";
import { Arriving } from "./Silhouette";
import { SectionStartPicker, addSectionAs, startAt, type AddSide } from "./SectionStartPicker";
import { isFirstSection, sectionStartKind, startsWith, useEmptyCardWhere, useSectionStartDefault, type SectionStart } from "../lib/sectionStart";
import { addChatPicker } from "../chat/gridChatPlace";
import { SectionRewind } from "../panels/ReplayView";
import { BuildMini, TimelinePast } from "../timeline/TimelinePast";
import { SectionClock, SectionTimeline } from "../timeline/SectionTimeline";
import { NoteRecorderHost } from "../notes/NoteRecorder";
import { toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { NOTE_PAGE_MIME, placeNote } from "../notes/noteSync";
import { openContextMenu } from "./ContextMenu";
import { pickedSectionsMenu, sectionBarMenuItems, sectionMenuItems } from "./sectionMenu";
import { SectionFoot, SectionRun, SectionTools, SectionToolsGlyph, hasSectionFoot } from "./SectionTools";
import { archivePlan, archiveSection, revealInFlow, inFlow, modeOf, pickSection, setSectionChrome, setSectionMode, sideOf } from "../state/store";
import { cap, cardMenuItems, kindWord } from "./cardMenu";
import { countRender } from "../state/renders";
import { askGrid, gridOfSection, makeSectionAGrid, putGridBack, staysBehind, useGridAsk } from "../lib/subgrid";
import { openGrid } from "../lib/grids";

interface Props {
  section: Section;
  grid: GridTracks;
  active: boolean;
  canRemove: boolean;
  getScale(): number;
  zoomSpring: Spring;
  /** drawn in miniature inside a section that is a grid of its own (a preview: no tools, no moving) */
  mini?: boolean;
}

/** the store's sections at every depth, and every grid's tracks (stable objects until they change) */
const allSectionsOf = () => getState().allSections;
const gridsOf = () => getState().grids;

// ----- right-click on a card: the card's own menu (components/cardMenu.ts) -----
// A table's cells answer with their own (rows, columns) and stop the event before it gets here
export function onCardContextMenu(e: React.MouseEvent, id: string) {
  const items = cardMenuItems(id, { x: e.clientX, y: e.clientY });
  if (!items) return;
  e.preventDefault();
  e.stopPropagation();
  setActiveObject(id);
  const o = getObject(id);
  const at = e.currentTarget as HTMLElement;
  openContextMenu(e.clientX, e.clientY, items, { kind: o ? cap(kindWord(o)) : "Card", name: o?.name || undefined, el: at.querySelector(".frame-card") ?? at.closest(".frame-card") ?? at });
}

/** what a section's body hangs from while the board changes step (lib/boardStep.ts); where no step is that dear, nothing */
const Stand = !HAS_STANDS ? Fragment : function Stand({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => boardStand(ref.current!), []);
  return <div ref={ref} className="section-stand">{children}</div>;
};

export const SectionView = memo(function SectionView({
  section,
  grid,
  active,
  canRemove,
  getScale,
  zoomSpring,
  mini = false,
}: Props) {
  countRender("SectionView");
  const view = useSection(section.id);
  // sections are grids within themselves: this one may hold sections of its own (drawn in miniature)
  const allSections = useSyncExternalStore(subscribe, allSectionsOf);
  const grids = useSyncExternalStore(subscribe, gridsOf);
  const kids = useMemo(() => (section.virtual ? [] : Object.values(allSections).filter((s) => s.parent === section.id)), [allSections, section.id, section.virtual]);
  const isGrid = kids.length > 0;
  // the "Bring work here" card: only in the grid's top-left section unless the person asked for it everywhere (Settings → Board)
  const emptyWhere = useEmptyCardWhere();
  const isFirst = useMemo(
    () => section.virtual || isFirstSection(section.id, Object.values(allSections).filter((s) => !s.virtual && (s.parent ?? null) === (section.parent ?? null))),
    [allSections, section.id, section.parent, section.virtual],
  );
  // the one section an opened section's cards show as: it fills its grid, and closing is going back up
  const isOpen = !!section.virtual;
  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState(false);
  // the cells card, opened by pressing Grid while it is on
  const [cellsOpen, setCellsOpen] = useState(false);
  const closeCells = useCallback(() => setCellsOpen(false), []);
  // Esc leaves the name as it was: the field's blur (it is unmounted with the caret in it) must not keep the words
  const renameDropped = useRef(false);
  const endRename = (value: string | null) => {
    if (value !== null && !renameDropped.current) renameSection(section.id, value);
    renameDropped.current = value === null;
    setRenaming(false);
  };
  const [confirming, setConfirming] = useState(false);
  const [dropping, setDropping] = useState(false);
  // the layout tools folded into one button on a narrow section: whether that button has them out
  const [layoutOut, setLayoutOut] = useState(false);

  // ----- drag the whole section to another grid cell -----
  const moveDrag = useRef({
    down: false,
    dragging: false,
    startX: 0,
    startY: 0,
    target: null as { c: number; r: number } | null,
    edge: null as BoardEdge | null,
    justDragged: false,
  });

  const worldPoint = useCallback(
    (clientX: number, clientY: number) => {
      const world = cardRef.current?.closest(".world");
      if (!world) return null;
      const wr = (world as HTMLElement).getBoundingClientRect();
      const s = getScale();
      return { x: (clientX - wr.left) / s, y: (clientY - wr.top) / s };
    },
    [getScale],
  );

  const onSectionHeaderDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (mini || section.virtual) return; // a preview, or an opened section filling its grid: it stays where it is
    // the name is a button (click to rename) and also the natural handle: it drags too
    if ((e.target as HTMLElement).closest("button:not(.section-name), input")) return;
    const d = moveDrag.current;
    d.down = true;
    d.dragging = false;
    d.startX = e.clientX;
    d.startY = e.clientY;
    d.target = null;
    // the header takes the pointer only once this is a drag (onSectionHeaderMove): captured on the press, the click
    // that follows went to the header, not the name, and the name never opened to be edited
  }, [section.id, section.virtual, mini]);

  const onSectionHeaderMove = useCallback(
    (e: React.PointerEvent) => {
      const d = moveDrag.current;
      if (!d.down) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (!d.dragging) {
        if (Math.hypot(dx, dy) < 7) return; // preserve click / double-click
        d.dragging = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch { /* synthetic */ }
        cardRef.current?.classList.add("section-dragging");
      }
      const s = getScale();
      const el = cardRef.current;
      if (el) el.style.translate = `${dx / s}px ${dy / s}px`;
      const pt = worldPoint(e.clientX, e.clientY);
      const cell = pt ? cellAtWorld(pt.x, pt.y) : null;
      // past the board's edge: append the section along that whole side
      const edge = pt && !cell ? edgeAtWorld(pt.x, pt.y) : null;
      d.target = cell;
      d.edge = edge;
      setSectionDragTarget(cell ? { sectionId: section.id, c: cell.c, r: cell.r } : edge ? { sectionId: section.id, c: -1, r: -1, edge } : null);
    },
    [getScale, worldPoint, section.id],
  );

  const onSectionHeaderUp = useCallback(() => {
    const d = moveDrag.current;
    if (!d.down) return;
    d.down = false;
    if (d.dragging) {
      d.dragging = false;
      // the click that ends a drag isn't a click on the name
      d.justDragged = true;
      setTimeout(() => (d.justDragged = false), 0);
      const el = cardRef.current;
      if (el) {
        el.style.translate = "";
        el.classList.remove("section-dragging");
      }
      setSectionDragTarget(null);
      if (d.target) moveSectionTo(section.id, d.target.c, d.target.r);
      else if (d.edge) moveSectionToEdge(section.id, d.edge);
    }
  }, [section.id]);

  // the DOM gets where the card comes to rest; its CSS eases it there (wires follow sectionCardRect)
  const rect = sectionRestRect(grid, section);
  // a section that hosts an app is that app; any other cards sit over it
  const { host, objects } = view;
  // a section of the This computer grid: the project its cards show
  const localKey = objects.map((o) => (isPanel(o) && o.panel === "local" ? o.source : undefined)).find(Boolean);
  const hostable = !host && objects.length === 1 && isPanel(objects[0]) && isHostable(objects[0].panel) ? objects[0] : null;
  const lastLayout = useRef(new Map<string, { x: number; y: number }>());
  const layout = useMemo(
    () => {
      // a card that didn't move keeps its position object, so it doesn't render again when a neighbour is picked up
      const m = new Map<string, { x: number; y: number }>();
      for (const o of objects) {
        const p = effectivePos(o);
        const was = lastLayout.current.get(o.id);
        m.set(o.id, was && was.x === p.x && was.y === p.y ? was : p);
      }
      lastLayout.current = m;
      return m;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [objects, view.availW, view.sides, view.carry, section.id, section.layout],
  );
  // the cards docked to a side of the section: the scale each is drawn at there (store flowAt), and a getScale
  // for each that holds still between renders (a card's props don't change when a neighbour moves)
  const sideK = useMemo(() => sectionFlow(section.id).scale, [view.sides, objects, section.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Grid, Flow or Free (an app that fills the section, or a grid of sections, has none)
  const mode: SectionMode = host || isGrid ? "grid" : modeOf(section);
  // where a carried card lands, and a Grid section's cells with where the next card goes (FlowLattice)
  const laid = !host && !isGrid && !mini;
  const lattice = useMemo(() => (laid ? sectionFlow(section.id).lattice : null), [laid, mode, objects, view.availW, view.sides, view.carry, section.id, section.layout]); // eslint-disable-line react-hooks/exhaustive-deps
  // a Flow section: the room its cards wrap in and each one's foot, for its scroll bar and what is below
  const flowRoom = useMemo(() => {
    if (mode !== "flow") return null;
    const f = sectionFlow(section.id);
    const bottoms = objects.filter((o) => inFlow(o, section)).map((o) => CONTENT_PAD + (f.pos.get(o.id)?.y ?? 0) + (f.size.get(o.id)?.h ?? objectPixelSize(o).h));
    return { room: f.room, bottoms };
  }, [mode, objects, view.availW, view.sides, view.carry, view.overflow, section]); // eslint-disable-line react-hooks/exhaustive-deps
  const sideScales = useRef(new Map<string, { k: number; get: () => number }>());
  // a card made the section's height at its side: the same object between renders while neither it nor the height changes
  const sideCards = useRef(new Map<string, { of: AnyObject; as: AnyObject }>());
  const gridCards = useRef(new Map<string, { of: AnyObject; as: AnyObject }>());
  // the cards in the cells first, then those lying over them, the frontmost last (2026-12-13, Josh: "bring the object
  // you are holding to the forefront"; ObjectBaseDoc.z)
  // Which is in front is a z-index on each, never the order they are in the page: a card picked up comes to the front,
  // and moving its element to do that let go of the pointer that was carrying it (2026-12-14: a card not already in
  // front could not be picked up in a Free section)
  const rank = useMemo(() => {
    const over = objects.filter((o) => !inGrid(o, section)).sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.bornAt - b.bornAt);
    return new Map(over.map((o, i) => [o.id, i]));
  }, [objects, section]);
  // where a carried card can dock in here (lib/dockGuide.ts)
  const dock = useDockGuide(section.id);

  // ----- fitted content: a section never takes the wheel -----
  // It shows its cards as large as its body allows (store: sectionFlow) and
  // the wheel always pans the grid. Expanded, it grows to hold them at full size.
  const { fit, clipped, expanded } = view;
  // opening or closing: the card's CSS eases its size from where it's drawn now; the store's
  // rect (wires, landings) eases with it from the same frame (store: startSectionEase)
  const wasExpanded = useRef(expanded);
  useLayoutEffect(() => {
    if (wasExpanded.current === expanded) return;
    wasExpanded.current = expanded;
    const el = cardRef.current;
    // offsetWidth/Height: the size the transition starts from (mid-ease too), not the new style
    if (!el) return;
    // the height transition the new style just started is the clock both follow (it begins on the next
    // frame drawn, which a heavy render delays): 0 until it runs, 1 when it ends, null when it's gone
    const tr = el.getAnimations().find((a): a is CSSTransition => a instanceof CSSTransition && (a.transitionProperty === "height" || a.transitionProperty === "width"));
    const total = Number(tr?.effect?.getComputedTiming().duration) || 0;
    const progress = tr && total ? () => (tr.playState === "finished" || tr.playState === "idle" ? 1 : tr.currentTime == null ? 0 : Number(tr.currentTime) / total) : undefined;
    startSectionEase(section.id, { x: rect.x, y: rect.y, w: el.offsetWidth, h: el.offsetHeight }, progress);
  }, [expanded, section.id, rect.x, rect.y]);
  const fitSpring = useMemo(
    // the camera's feel, at a scale's precision (its rest threshold is for pixels)
    () => new Spring(view.fit, { ...presets.camera, restDelta: 0.0005, restSpeed: 0.0005 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [section.id],
  );
  useEffect(() => fitSpring.to(fit), [fitSpring, fit]);
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const apply = (f: number) => {
      el.style.transform = `scale(${f})`;
      liveFit.set(section.id, f);
      farFit(section.id, f);
    };
    // drawn too small to read, its cards are drawn as their shape (lib/farDetail.ts)
    const unwatch = cardRef.current ? watchFar(section.id, cardRef.current, fitSpring.value) : undefined;
    apply(fitSpring.value);
    const off = fitSpring.onChange(apply);
    return () => {
      off();
      unwatch?.();
      liveFit.delete(section.id);
    };
  }, [fitSpring, section.id]);
  // cards convert pointer moves with the scale they're drawn at: the camera's times the fit
  const getContentScale = useCallback(() => getScale() * fitSpring.value, [getScale, fitSpring]);
  const getFlowScale = getContentScale;

  // pressing inside holds the fit, so the card under the finger never rescales mid-gesture
  const onBodyPointerDown = useCallback(() => {
    holdSectionFit(section.id);
    const release = () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      releaseSectionFit(section.id);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  }, [section.id]);

  // The body never scrolls by itself (App.css: it clips). Where an engine still scrolls a clipping box to show what
  // took focus inside it, that scroll is undone. In a Flow section the card that takes focus (a caret put in one
  // below the fold, Tab into it) is brought into view by the flow's own scroll
  const onBodyScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (e.target !== el || (!el.scrollTop && !el.scrollLeft)) return;
    el.scrollTop = 0;
    el.scrollLeft = 0;
  }, []);
  const onBodyFocus = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    const held = (e.target as HTMLElement).closest<HTMLElement>(".flow-scroller > .obj-slot[data-obj-id]");
    if (held?.dataset.objId) revealInFlow(held.dataset.objId);
  }, []);

  // the cards that don't fit (only once it has stopped shrinking)
  const hidden = useMemo(() => {
    if (!clipped) return 0;
    const bodyW = rect.w - 2;
    const bodyH = rect.h - 2 - SECTION_HEADER;
    let n = 0;
    for (const o of objects) {
      const p = layout.get(o.id) ?? { x: o.x, y: o.y };
      const sz = objectPixelSize(o);
      if ((CONTENT_PAD + p.x + sz.w) * fit > bodyW + 1 || (CONTENT_PAD + p.y + sz.h) * fit > bodyH + 1) n++;
    }
    return n;
  }, [clipped, objects, layout, fit, rect.w, rect.h]);

  // ----- media intake: desktop drag-drop + open dialog -----
  const ingestFiles = useCallback((files: FileList | File[]) => ingest(section.id, files), [section.id]);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDropping(false);
      // a message pulled out of a conversation (chat/chatDrop.ts): a note with who said it, and its pictures
      // a clip pulled off the capture clipboard (capture/drop.ts): its picture, voice note and notes
      const clip = e.dataTransfer.getData(CLIP_MIME);
      if (clip) {
        void dropClip(section.id, clip);
        return;
      }
      const said = e.dataTransfer.getData(CHAT_MESSAGE_MIME);
      if (said) {
        void dropMessage(section.id, said);
        return;
      }
      // a note page from the side menu's Notes (docs/notes.md): a card here showing it, the same note
      const page = e.dataTransfer.getData(NOTE_PAGE_MIME);
      if (page) {
        const board = activeBoard()?.boardId;
        if (board) void placeNote(board, page, section.id).then((err) => err && toast(err, "bad"));
        return;
      }
      // folders too: walked and laid out as a group (the entries must be read during the event)
      void ingestDrop(section.id, e.dataTransfer);
    },
    [section.id],
  );


  // ----- right-click menu on the section's own surface -----
  const onSectionContextMenu = useCallback(
    (e: React.MouseEvent) => {
      // primitives own their right-click (table cells etc.)
      if ((e.target as HTMLElement).closest(".obj-slot")) return;
      e.preventDefault();
      e.stopPropagation();
      const el = ((e.currentTarget as HTMLElement).closest(".section-card") ?? e.currentTarget) as HTMLElement;
      // several picked together: the menu is about them all (merge, split)
      const picked = getState().pickedSections;
      if (view.picked && picked.length > 1) return openContextMenu(e.clientX, e.clientY, pickedSectionsMenu(picked), { kind: "Sections", name: `${picked.length} picked`, el });
      setActiveSection(section.id);
      // over its bar the menu is the section's own features; over its paper, what can be put there
      if ((e.target as HTMLElement).closest(".section-header, .section-head, .section-foot"))
        return openContextMenu(e.clientX, e.clientY, sectionBarMenuItems(section, { host, hostable, isOpen, isGrid, canRemove, rename: () => setRenaming(true) }), { kind: isGrid ? "Section grid" : "Section", name: `${sectionPlace(section)} · ${section.name}`, el });
      openContextMenu(e.clientX, e.clientY, sectionMenuItems(section, worldPoint(e.clientX, e.clientY), { host, hostable, isOpen, isGrid, canRemove, upload: () => fileRef.current?.click(), screen: { x: e.clientX, y: e.clientY } }), {
        kind: isGrid ? "Section grid" : "Section",
        name: `${sectionPlace(section)} · ${section.name}`,
        el: (e.currentTarget as HTMLElement).closest(".section-card") ?? e.currentTarget,
      });
    },
    [section.id, canRemove, host, hostable, worldPoint, section, isOpen, isGrid, view.picked],
  );

  // the card pinned to this section: it spans it, on the section's own paper, under the flow
  const pinned = view.pinned;
  const pinK = pinned ? pinnedScale(section, pinned) : 1;
  const getPinnedScale = useCallback(() => getScale() * pinK, [getScale, pinK]);

  // ⤢ on a section makes it a grid of its own (lib/subgrid.ts): asked once, in place. One that stands for a grid opens it
  const gridAsk = useGridAsk(section.id);
  const childGrid = gridOfSection(host);
  const stayers = useMemo(() => (gridAsk === "ask" ? staysBehind(section.id) : []), [gridAsk, section.id]);

  // confirmation can be requested locally (✕ button) or via the context menu
  const confirmingActive = confirming || view.pendingRemoval;
  const cancelConfirm = () => {
    setConfirming(false);
    requestRemoveSection(null);
  };

  // one toolbar button: its label rolls over (shell/Tip.tsx), never a native title
  const tool = (tip: string, glyph: React.ReactNode, onClick: () => void, cls = "", kbd?: string, word?: string) => (
    <button className={"sec-tool " + cls} data-tip={tip} data-kbd={kbd} aria-label={tip} onClick={onClick}>
      {ribbon && word ? <RibbonFace glyph={glyph} word={word} /> : glyph}
    </button>
  );

  const sectionCtx = active && view.sectionFocus;

  // ----- the section's head and foot (2026-12-09, Josh: "when you click the menu option the menu pushes out from the
  // back and makes the section slightly smaller to accommodate"): out only while its menu is pressed, one section at a
  // time in this window. At rest the section is its panel: name, place, count, and top right the menu -----
  const viewer = useUi().role === "viewer";
  const chromeOpen = view.chromeOpen && !mini;
  const footOut = chromeOpen && !isGrid && hasSectionFoot({ host, viewer });
  // two rows of tools where the section is tall enough to give them up (section-ribbon.css); a low one keeps the one line
  const ribbon = !mini && hasRibbon(rect.h);
  const menuRef = useRef<HTMLButtonElement>(null);
  const plan = mini ? null : archivePlan(section.id);
  const archiveWhy = plan && "why" in plan ? plan.why : null;
  const archive = () => {
    if (archiveSection(section.id)) toast(`${section.name} is archived, every card kept. Restore it from the grid's ⓘ`, "ok");
  };
  // Its tools come out only from its menu, top right (2026-12-10, Josh: "the section menu is triggering randomly, let's
  // make it trigger on the drop down icon on the top right side"; it had come out on a rest of the pointer): a press
  // puts the head and foot out and the next press, or Esc, puts them away. They stay inside the section (2026-12-10,
  // Josh: "should still be part of the larger section card … actually push back into the section, and zoom out the
  // section contents just a little bit to maintain the same perspective"): the head and foot push in from its edges
  // and what's on it zooms out to the room left (--sec-fit, section-tools.css), so all of it still shows.
  // the zoom while the head and foot are in: the room they leave over its height, but only a little: never below 98%
  // (2026-12-10, Josh: "Stop at 95%", then "The zooming is actually too aggressive … keep the slight zoom effect");
  // what still doesn't fit runs under the foot at the bottom, clipped at the panel's edge
  // (--sec-clip, in the paper's own px), so the cards near its top stay in view
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    if (!chromeOpen) {
      el.style.removeProperty("--sec-fit");
      el.style.removeProperty("--sec-clip");
      return;
    }
    const cs = getComputedStyle(el);
    const head = parseFloat(cs.getPropertyValue("--sec-head")) || 48;
    const foot = footOut ? parseFloat(cs.getPropertyValue("--sec-foot")) || 48 : 0;
    const h = el.offsetHeight;
    const fit = h > 0 ? Math.max(0.98, Math.min(1, (h - head - foot) / h)) : 1;
    el.style.setProperty("--sec-fit", fit.toFixed(4));
    el.style.setProperty("--sec-clip", `${Math.max(0, h - (h - head) / fit).toFixed(1)}px`);
  }, [chromeOpen, footOut, ribbon, rect.h]);
  const closeChrome = (e: React.KeyboardEvent) => {
    if (e.key !== "Escape" || !chromeOpen) return;
    e.stopPropagation();
    setSectionChrome(null);
    menuRef.current?.focus();
  };

  // the section's shape: split it, fit it to the screen, open it as a grid. On a narrow section they fold into one
  // button (a container query, App.css)
  const shape = mini ? null : (
    <div className={"sec-layout" + (layoutOut ? " is-out" : "")} role="toolbar" aria-label={`${section.name} layout`}>
      <button
        type="button"
        className="sec-tool sec-layout-more"
        data-tip="Split, fit and open"
        aria-label="Split, fit and open"
        aria-expanded={layoutOut}
        onClick={() => setLayoutOut((o) => !o)}
      >
        <LayoutGlyph />
      </button>
      <div className="sec-layout-items" onClick={() => setLayoutOut(false)}>
        {tool("Split into two columns", "◫", () => splitSection(section.id, "h"), "", undefined, "Columns")}
        {tool("Split into two rows", "⬓", () => splitSection(section.id, "v"), "", undefined, "Rows")}
        {!isOpen && tool("Fit the section to the screen", <FitGlyph />, () => requestSnap({ kind: "section", id: section.id }), "", undefined, "Fit")}
        {childGrid && !isOpen
          ? tool("Open the grid", "▦", () => openGrid(childGrid), "", undefined, "Open grid")
          : isOpen
            ? tool("Back up a level", "⤡", () => levelUp(), "", "Esc", "Up a level")
            : isGrid
              ? tool("Open its grid", "▦", () => openLevel(section.id), "", undefined, "Open grid")
              : tool(host ? `Open as its own grid: ${host.name} goes into a grid inside this one` : "Open as its own grid", "▦", () => askGrid(section.id), "", undefined, "Own grid")}
        {childGrid && !isOpen && tool("Put the grid back into this section", "⤓", () => askGrid(section.id, "back"), "", undefined, "Put back")}
      </div>
    </div>
  );

  return (
    <motion.div
      ref={cardRef}
      className={
        "section-card" +
        (active ? " active" : "") +
        (sectionCtx || view.picked ? " ctx-active" : "") +
        (view.picked ? " is-picked" : "") +
        (mode === "free" ? " is-free" : "") +
        (mode === "flow" ? " is-flow" : "") +
        (dropping ? " dropping" : "") +
        (expanded ? " expanded" : "") +
        (isGrid ? " is-grid" : "") +
        (objects.length > 0 && objects.every((o) => isPanel(o) && o.panel === "city") ? " is-land" : "") +
        (isOpen ? " is-open" : "") +
        (mini ? " is-mini" : FLOWFORM ? "" : " has-quiet-head") +
        (ribbon ? " has-ribbon" : "") +
        (chromeOpen ? " is-chrome-open" : "") +
        (footOut ? " has-foot-out" : "") +
        (confirmingActive || gridAsk ? " confirming" : "")
      }
      data-section-id={mini ? undefined : section.id}
      data-mini-section-id={mini ? section.id : undefined}
      data-chrome={mini ? undefined : chromeOpen ? "open" : "rest"}
      data-sec-mode={mini || host || isGrid ? undefined : mode}
      data-flow-more={mode === "flow" && view.overflow > 0 ? "" : undefined}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, ...(ribbon ? { ["--sec-head" as string]: `${headHeight(rect.h)}px` } : {}) }}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 240, damping: 22 }}
      onPointerDown={(e) => {
        // clicks on primitives set the object context themselves
        if ((e.target as HTMLElement).closest(".obj-slot")) return;
        // Shift picks sections together, blank or filled (store pickSection); a plain press lets the others go
        if (e.button === 0 && e.shiftKey && !mini && !isOpen && !(e.target as HTMLElement).closest("input, textarea, [contenteditable]")) {
          e.preventDefault();
          return pickSection(section.id);
        }
        if (e.button === 0) pickSection(null, "clear");
        // a right press on one of several picked keeps them picked: the menu is theirs
        if (e.button === 2 && view.picked) return;
        setActiveSection(section.id);
      }}
      onPointerMove={mini ? undefined : markNearEdge}
      onPointerLeave={
        mini
          ? undefined
          : clearNearEdge
      }
      onContextMenu={mini ? undefined : onSectionContextMenu}
      onDoubleClick={
        mini
          ? (e) => {
              // a section seen in miniature: open the grid it's in, framed on it
              if ((e.target as HTMLElement).closest(".obj-slot")) return;
              e.stopPropagation();
              if (section.parent) openLevel(section.parent);
              requestSnap({ kind: "section", id: section.id });
            }
          : undefined
      }
      onDragOver={(e) => {
        e.preventDefault();
        if (!dropping) setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropping(false);
      }}
      onDrop={onDrop}
    >
      {/* the agents at work in here, right above the section: up while the pointer is on it, or pinned */}
      {!mini && <SectionCrew sectionId={section.id} sectionName={section.name} />}

      {/* the face's top edge: its name, place and count, and top right the menu. Drag it to move the
          section to another grid cell; while the head is out it moves in by the head's height (App.css) */}
      <div
        className="section-header"
        style={{ height: SECTION_HEADER }}
        onPointerDown={onSectionHeaderDown}
        onPointerMove={onSectionHeaderMove}
        onPointerUp={onSectionHeaderUp}
        onPointerCancel={onSectionHeaderUp}
        onKeyDown={closeChrome}
        onDoubleClick={(e) => {
          if (mini || (e.target as HTMLElement).closest("button, input")) return;
          requestSnap({ kind: "section", id: section.id });
        }}
      >
        {renaming ? (
          <input
            className="section-name-input"
            defaultValue={section.name}
            autoFocus
            spellCheck={false}
            aria-label="Section name"
            size={Math.max(8, section.name.length + 2)}
            onFocus={(e) => {
              renameDropped.current = false;
              e.target.select();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") endRename((e.target as HTMLInputElement).value);
              else if (e.key === "Escape") endRename(null);
            }}
            onBlur={(e) => endRename(e.target.value)}
          />
        ) : (
          <button className="section-name" onClick={(e) => !moveDrag.current.justDragged && !e.shiftKey && setRenaming(true)} data-tip="Rename · drag to move" data-section-name>
            {host && <span className="section-app-glyph">{PANEL_GLYPH[host.panel]}</span>}
            {section.name}
          </button>
        )}
        <span className="section-coords">
          {sectionPlace(section)}
        </span>
        {isGrid ? (
          <span className="section-count" data-tip={`A grid of ${kids.length} section${kids.length === 1 ? "" : "s"}`}>
            ▦ {kids.length}
          </span>
        ) : (
          objects.length > 0 && <span className="section-count">{objects.length}</span>
        )}
        {/* a section that follows a Slack channel says how that connection stands */}
        <SlackMark sectionId={section.id} />
        {/* the section's timeline: its clock beside its name, quiet, always there (the right end of a section wider
            than the window is off screen; this end is where the name is read) */}
        {!mini && <SectionClock sectionId={section.id} variant="rest" />}

        {/* top right of the face: the menu that puts the head and foot out. Archive is on the head, beside Delete
            (2026-12-10, Josh: "remove the archive button from the default top right of the section") */}
        {!mini && (
          <div className="sec-face-tools">
            {!FLOWFORM && (
              <SectionRun section={section} host={host} hostable={hostable} grid={isGrid}>
                <button type="button" className="sec-run-tool" data-tip={`Neuron view: what flows into and out of ${section.name}, and what it could give`} aria-label={`Neuron view of ${section.name}`} data-sec-neuron onClick={() => openNeuron({ kind: "section", id: section.id })}>
                  <NeuronGlyph size={16} />
                  <span>Neuron</span>
                </button>
              </SectionRun>
            )}
            {!host && !isGrid && (
              <LaySwitch
                mode={mode}
                onPick={(m) => {
                  setCellsOpen(false);
                  setSectionMode(section.id, m);
                }}
                disabled={!!activeBoard()?.isReadOnly}
                cells={{ open: cellsOpen, toggle: () => setCellsOpen((o) => !o) }}
              />
            )}
            {!host && !isGrid && mode === "grid" && <SectionLayoutEditor sectionId={section.id} layout={section.layout} disabled={!!activeBoard()?.isReadOnly} open={cellsOpen} onClose={closeCells} />}
            <button
              ref={menuRef}
              type="button"
              className={"sec-face-btn sec-menu" + (chromeOpen ? " is-on" : "")}
              data-tip={chromeOpen ? "Put the section's tools away  Esc" : "Section tools"}
              aria-label="Section tools"
              aria-expanded={chromeOpen}
              aria-controls={`sec-head-${section.id}`}
              data-sec-menu
              onClick={() => setSectionChrome(chromeOpen ? null : section.id)}
            >
              <SectionToolsGlyph />
            </button>
          </div>
        )}
      </div>

      {/* the head: grey, out from behind the panel's top while the menu is pressed, with the section's shape, what you
          add, its marks, and Archive and Delete. Its own pointer handlers move the section as the name row does */}
      {!mini && (
        <div
          id={`sec-head-${section.id}`}
          className="section-head"
          inert={!chromeOpen}
          data-section-head
          onPointerDown={onSectionHeaderDown}
          onPointerMove={onSectionHeaderMove}
          onPointerUp={onSectionHeaderUp}
          onPointerCancel={onSectionHeaderUp}
          onKeyDown={closeChrome}
        >
          {!ribbon && shape}
          <SectionTools
            section={section}
            host={host}
            hostable={hostable}
            isOpen={isOpen}
            canRemove={canRemove}
            archiveWhy={archiveWhy}
            upload={() => fileRef.current?.click()}
            onRemove={() => setConfirming(true)}
            onArchive={archive}
            ribbon={ribbon ? { shape } : undefined}
            marks={
              <span className="section-rest">
                {localKey && <LocalSectionChip projectKey={localKey} />}
                {ribbon ? (
                  <>
                    <SectionCouncilTile sectionId={section.id} sectionName={section.name} live={chromeOpen} />
                    <SectionFlows sectionId={section.id} sectionName={section.name} live={chromeOpen} />
                  </>
                ) : (
                  <SectionCouncilChip sectionId={section.id} sectionName={section.name} />
                )}
                {FLOWFORM && <button type="button" className="sec-agents-chip sec-neuron-chip" data-tip={`Neuron view: what flows into and out of ${section.name}, and what it could give`} aria-label={`Neuron view of ${section.name}`} data-sec-neuron onClick={() => openNeuron({ kind: "section", id: section.id })}>
                  <NeuronGlyph size={16} />
                  In · out
                </button>}
              </span>
            }
          />
        </div>
      )}

      {/* remove confirmation */}
      <AnimatePresence>
        {confirmingActive && (
          <motion.div
            className="confirm-pop"
            initial={{ opacity: 0, y: -10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 400, damping: 26 }}
          >
            <span>
              Remove <b>{section.name}</b>
              {objects.length > 0 && ` and ${objects.length} item${objects.length === 1 ? "" : "s"}`}?
            </span>
            <motion.button
              className="confirm-btn danger"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => removeSection(section.id)}
            >
              Remove
            </motion.button>
            <motion.button
              className="confirm-btn"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              onClick={cancelConfirm}
            >
              Cancel
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* put the grid back (the undo): it moves everyone's cards and archives the grid, so it asks first */}
      <AnimatePresence>
        {(gridAsk === "back" || gridAsk === "putting") && !mini && (
          <motion.div
            className="confirm-pop grid-ask"
            role="alertdialog"
            aria-label={`Put ${host?.name ?? section.name} back into this section?`}
            initial={{ opacity: 0, y: -10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 400, damping: 26 }}
          >
            <span className="grid-ask-words">
              Put <b>{host?.name ?? section.name}</b> back into this section? Its cards come back here and the grid is archived (its history is kept).
            </span>
            <motion.button className="confirm-btn primary" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.92 }} disabled={gridAsk === "putting"} onClick={() => void putGridBack(section.id)}>
              {gridAsk === "putting" ? "Putting it back…" : "Put it back"}
            </motion.button>
            {gridAsk === "back" && (
              <motion.button className="confirm-btn" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.92 }} onClick={() => askGrid(null)}>
                Cancel
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* make it a grid of its own: it moves everyone's cards, so it asks first */}
      <AnimatePresence>
        {(gridAsk === "ask" || gridAsk === "making") && !mini && (
          <motion.div
            className="confirm-pop grid-ask"
            role="alertdialog"
            aria-label={`Make ${section.name} its own grid?`}
            initial={{ opacity: 0, y: -10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 400, damping: 26 }}
          >
            <span className="grid-ask-words">
              Make <b>{section.name}</b> its own grid? Its cards move into a new grid inside this one; this section keeps a preview of it.
              {stayers.length > 0 && ` T${stayers.join(", ").slice(1)} ${stayers.length === 1 ? "stays" : "stay"} here.`}
            </span>
            <motion.button className="confirm-btn primary" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.92 }} disabled={gridAsk === "making"} onClick={() => void makeSectionAGrid(section.id)}>
              {gridAsk === "making" ? "Making it…" : "Make it a grid"}
            </motion.button>
            {gridAsk === "ask" && (
              <motion.button className="confirm-btn" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.92 }} onClick={() => askGrid(null)}>
                Cancel
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* hidden file input for the open dialog */}
      <input
        ref={fileRef}
        type="file"

        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          if (e.target.files) void ingestFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* the nested grid, fitted to the body — the wheel goes straight through to the board */}
      <Stand>
      <div className="section-body" onPointerDownCapture={onBodyPointerDown} onScroll={onBodyScroll} onFocus={onBodyFocus}>
        {isGrid && (
          <MiniGrid
            grid={grids[section.id]}
            kids={kids}
            bodyW={rect.w - 2}
            bodyH={rect.h - 2 - SECTION_HEADER}
            getScale={getScale}
            zoomSpring={zoomSpring}
            onOpen={() => openLevel(section.id)}
          />
        )}
        {pinned && "cols" in pinned && (
          <div className="obj-slot pinned-slot" data-obj-id={pinned.id} data-pinned style={{ transform: `scale(${pinK})` }} onContextMenu={mini ? undefined : (e) => onCardContextMenu(e, pinned.id)}>
            <TableView table={pinned} framePos={PIN_POS} isActive={view.activeObjectId === pinned.id} getScale={getPinnedScale} />
          </div>
        )}
        <div ref={contentRef} className={`section-content${dock ? " is-docking" : ""}${view.carry ? " is-carrying" : ""}`}>
          {/* a Grid section's cells; a Free one draws only where a card carried in from another section will stand */}
          {lattice && (mode === "grid" || mode === "free") && <FlowLattice sectionId={section.id} lattice={lattice} height={(rect.h - SECTION_HEADER) / Math.max(0.01, fit)} width={rect.w / Math.max(0.01, fit)} />}
          {/* what letting go here does, said while a card is carried over the section (2026-12-13, Josh: "It could be more
              clear as to when something is in grid mode or free mode") */}
          {!mini && !host && !isGrid && (
            <span className={"sec-mode-chip is-" + mode} aria-hidden data-sec-mode-chip={mode} style={{ transform: `scale(${1 / Math.max(0.2, fit)})` }}>
              {FLOWFORM ? <LayGlyph mode={mode} /> : <ModeArt mode={mode} size={22} />}
              {modeInfo(mode).drop}
            </span>
          )}
          {dock && !mini && <DockGuides guide={dock} />}
          {/* a clock card off "now": this section as it was, for this viewer only (ReplayView.tsx) */}
          {!mini && <SectionRewind sectionId={section.id} />}
          {/* a timeline off "now" (the grid's, or this section's own): this section as it was, for this viewer only */}
          {mini ? <BuildMini sectionId={section.id} /> : <TimelinePast sectionId={section.id} />}
          {/* the voice and video note recorder, when it's open for this section (drawn on the screen, not the grid) */}
          {!mini && <NoteRecorderHost sectionId={section.id} />}
          {(() => {
            // a Flow section's wrapped cards go into its scroller; the ones pinned to a side stay outside it
            const card = (own: AnyObject) => {
            let o = own;
            const pinSide = sideOf(own, section);
            if (!pinSide && (inGrid(own, section) || mode === "flow")) {
              // in the cells: drawn the size of the cells it covers; in a flow, no wider than its room (the same object
              // while that doesn't change)
              const sized = gridSized(own);
              const held = gridCards.current.get(own.id);
              if (sized === own) o = own;
              else if (held && held.of === own && (held.as as { w: number }).w === (sized as { w: number }).w && (held.as as { h: number }).h === (sized as { h: number }).h) o = held.as;
              else gridCards.current.set(own.id, { of: own, as: (o = sized) });
            } else if (pinSide) {
              const sized = sideSized(own);
              const held = sideCards.current.get(own.id);
              if (sized === own) o = own;
              else if (held && held.of === own && "h" in held.as && "h" in sized && held.as.h === sized.h && (held.as as { w: number }).w === (sized as { w: number }).w) o = held.as;
              else sideCards.current.set(own.id, { of: own, as: (o = sized) });
            }
            const at = layout.get(o.id) ?? { x: o.x, y: o.y };
            const isObjActive = view.activeObjectId === o.id;
            // docked to a side: its slot stands where the flow put it and scales it; the card inside is at the slot's corner
            const k = pinSide ? sideK.get(o.id) : undefined;
            const pos = k ? PIN_POS : at;
            let getContentScale = getFlowScale;
            if (k) {
              let held = sideScales.current.get(o.id);
              if (!held || held.k !== k) sideScales.current.set(o.id, (held = { k, get: () => getFlowScale() * k }));
              getContentScale = held.get;
            }
            const slot = (child: React.ReactNode) => (
              <div
                key={o.id}
                className={k ? "obj-slot side-slot" : "obj-slot"}
                data-obj-id={o.id}
                data-side={k ? pinSide : undefined}
                data-float={mode !== "flow" && o.float && !inGrid(o, section) ? "" : undefined}
                data-free={mode === "free" || (mode === "grid" && o.float && o.free) ? "" : undefined}
                style={k ? { left: CONTENT_PAD + at.x, top: CONTENT_PAD + at.y, transform: `scale(${k})` } : ({ left: CONTENT_PAD, top: CONTENT_PAD, "--rank": rank.get(o.id) ?? 0 } as React.CSSProperties)}
                onContextMenu={mini ? undefined : (e) => onCardContextMenu(e, o.id)}
              >
                <Arriving o={o} pos={pos}>
                  {child}
                </Arriving>
              </div>
            );
            if (isPanel(o))
              return slot(<PanelView panel={o} pos={pos} isActive={isObjActive} getScale={getContentScale} />);
            if ("cols" in o)
              return slot(
                <TableView table={o} framePos={pos} isActive={isObjActive} getScale={getContentScale} />,
              );
            if ("sourceTableId" in o)
              return slot(
                <Suspense fallback={null}>
                  <MapView
                    map={o}
                    framePos={pos}
                    isActive={isObjActive}
                    getScale={getContentScale}
                    zoomSpring={zoomSpring}
                  />
                </Suspense>,
              );
            if ("text" in o && o.line)
              return slot(<TextView note={o} pos={pos} isActive={isObjActive} getScale={getContentScale} />);
            if ("text" in o)
              return slot(
                <NoteView note={o} pos={pos} isActive={isObjActive} getScale={getContentScale} />,
              );
            return slot(
              <MediaView item={o} pos={pos} isActive={isObjActive} getScale={getContentScale} />,
            );
            };
            const stay: React.ReactNode[] = [];
            const wrapped: React.ReactNode[] = [];
            for (const own of objects) (mode === "flow" && !sideOf(own, section) ? wrapped : stay).push(card(own));
            return (
              <>
                {mode === "flow" && (
                  <FlowScroller sectionId={section.id} overflow={view.overflow}>
                    {lattice && <FlowLattice sectionId={section.id} lattice={lattice} height={(rect.h - SECTION_HEADER) / Math.max(0.01, fit)} />}
                    {wrapped}
                  </FlowScroller>
                )}
                {stay}
              </>
            );
          })()}
        </div>

        {/* a Flow section's own scroll bar, and how many cards are below with the key that reaches them */}
        {flowRoom && !mini && <FlowBar sectionId={section.id} fit={fit} overflow={view.overflow} viewH={view.viewH} room={flowRoom.room} bottoms={flowRoom.bottoms} />}

        {/* a read-only board (a viewer, or a flowform-server room) offers none of the ways to add work */}
        {objects.length === 0 && !host && !pinned && !isGrid && !mini && (emptyWhere === "every" || isFirst) && !activeBoard()?.isReadOnly && (
          <SectionEmpty
            name={section.name}
            onUpload={() => fileRef.current?.click()}
            onNote={() => addNote(section.id)}
            onAsk={() => openCouncil({ kind: "section", id: section.id })}
            onFocus={() => setActiveSection(section.id)}
            onChannel={() => void addChatPicker(section.id)}
          />
        )}

        {hidden > 0 && !mini && (
          <button
            className="section-more"
            data-tip="Open this section full-screen, as its own grid"
            onClick={() => openLevel(section.id)}
          >
            {hidden} more <span aria-hidden>⤢</span> Expand
          </button>
        )}
      </div>
      </Stand>

      {/* the hosted app fills the section; its ports sit on the section's edges */}
      {host && (
        <PanelView
          panel={host}
          pos={{ x: 0, y: 0 }}
          hosted
          isActive={view.activeObjectId === host.id}
          getScale={getScale}
        />
      )}

      {/* the foot bar: a VM, an app or page, out from behind the bottom edge with the head (SectionTools.tsx) */}
      {!mini && !isGrid && <SectionFoot section={section} host={host} hostable={hostable} open={footOut} />}

      {!mini && <UploadTray board={activeBoard()?.boardId ?? "company"} sectionId={section.id} rect={rect} />}

      {/* the section's own timeline, unfolding from under its header (timeline/SectionTimeline.tsx) */}
      {!mini && <SectionTimeline sectionId={section.id} />}

      {/* add-section affordances on all four edges (an opened section adds beside itself, in its own grid) */}
      {!mini && ADD_EDGES.map((e) => (
        <AddSectionButton key={e.side} section={section} rect={rect} zoom={zoomSpring} side={e.side} label={e.label} />
      ))}
    </motion.div>
  );
});

/**
 * A section's own grid, drawn in miniature in its body: its sections at their
 * places in its tracks, scaled to fit (never above 100 %), cards and all. A
 * preview: double-click a section in it (or the paper between) to open the
 * grid full-screen, framed on that section.
 */
function MiniGrid({
  grid,
  kids,
  bodyW,
  bodyH,
  getScale,
  zoomSpring,
  onOpen,
}: {
  grid: GridTracks | undefined;
  kids: Section[];
  bodyW: number;
  bodyH: number;
  getScale(): number;
  zoomSpring: Spring;
  onOpen(): void;
}) {
  const tracks = grid ?? { cols: [1560], rows: [1160] };
  const size = gridSize(tracks);
  const pad = 12;
  const k = Math.max(0.01, Math.min(1, (bodyW - pad * 2) / Math.max(1, size.w), (bodyH - pad * 2) / Math.max(1, size.h)));
  const left = Math.max(pad, (bodyW - size.w * k) / 2);
  const getMiniScale = useCallback(() => getScale() * k, [getScale, k]);
  return (
    <div
      className="mini-grid"
      style={{ width: size.w, height: size.h, transform: `translate(${left}px, ${pad}px) scale(${k})` }}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("[data-mini-section-id]")) return;
        e.stopPropagation();
        onOpen();
      }}
    >
      {kids.map((s) => (
        <SectionView key={s.id} section={s} grid={tracks} active={false} canRemove={false} getScale={getMiniScale} zoomSpring={zoomSpring} mini />
      ))}
    </div>
  );
}

/** a pinned card sits at its section body's own corner */
const PIN_POS = { x: 0, y: 0 };

/** how close (screen px, inside or out) the pointer comes to an edge before that edge's + shows */
const NEAR_EDGE_PX = 40;
/** the edge the pointer is near, written straight to the section's dataset (no render per move) */
function markNearEdge(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  if (e.buttons) return; // a drag or a press in progress keeps what it had
  const r = el.getBoundingClientRect();
  const d: Array<[AddSide, number]> = [
    ["right", Math.abs(r.right - e.clientX)],
    ["below", Math.abs(r.bottom - e.clientY)],
    ["left", Math.abs(e.clientX - r.left)],
    ["above", Math.abs(e.clientY - r.top)],
  ];
  let near: AddSide | null = null;
  let best = NEAR_EDGE_PX;
  for (const [side, dist] of d) if (dist <= best) [near, best] = [side, dist];
  if (near) {
    if (el.dataset.nearEdge !== near) el.dataset.nearEdge = near;
  } else if (el.dataset.nearEdge) delete el.dataset.nearEdge;
}
function clearNearEdge(e: React.PointerEvent<HTMLElement>) {
  delete e.currentTarget.dataset.nearEdge;
}

const ADD_EDGES: Array<{ side: AddSide; label: string }> = [
  { side: "right", label: "Add a section to the right" },
  { side: "below", label: "Add a section below" },
  { side: "left", label: "Add a section to the left" },
  { side: "above", label: "Add a section above" },
];

/**
 * A + in the gap between sections. The gaps are also where people double-click
 * to zoom, so a press only adds once it's clearly one press: the add waits out
 * the double-click window and a second click cancels it (the double-click then
 * zooms as it would on empty paper, GridViewport). The button answers the
 * press at once (it squeezes and rings), so the wait doesn't read as lag.
 * The section starts as the person's default (lib/sectionStart.ts); a press
 * dragged out of the + (or held) opens the picker of what it can start as.
 */
export const ADD_DELAY_MS = 300;
/** how far a press moves, or how long it's held, before it opens the picker */
const PICK_DRAG_PX = 6;
const PICK_HOLD_MS = 420;
const addSpring = { type: "spring", stiffness: 500, damping: 22 } as const;
function AddSectionButton({ section, rect, zoom, side, label }: { section: Section; rect: { w: number; h: number }; zoom: Spring; side: AddSide; label: string }) {
  const sectionId = section.id;
  const pending = useRef<number | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const press = useRef<{ x: number; y: number; pointerId: number; hold: number } | null>(null);
  const swallowClick = useRef(false);
  const [armed, setArmed] = useState(false);
  const [picker, setPicker] = useState<{ held: boolean } | null>(null);
  const [hover, setHover] = useState<SectionStart | null>(null);
  // the pointer or the keyboard is on it: the section it would make shows beside this one
  const [over, setOver] = useState(false);
  const def = useSectionStartDefault();
  useEffect(() => () => {
    if (pending.current) window.clearTimeout(pending.current);
    if (press.current) window.clearTimeout(press.current.hold);
  }, []);
  const add = (start: SectionStart) => {
    setOver(false);
    return addSectionAs(sectionId, side, start);
  };
  const openPicker = () => {
    const p = press.current;
    if (!p) return;
    window.clearTimeout(p.hold);
    if (pending.current) window.clearTimeout(pending.current);
    pending.current = null;
    setArmed(false);
    setPicker({ held: true });
    try {
      btn.current?.setPointerCapture(p.pointerId);
    } catch {
      /* synthetic */
    }
  };
  const tip = `${label} · starts as ${sectionStartKind(def).title.toLowerCase()} · drag for more`;
  return (
    <>
      {(over || armed || picker) && <BesideGhost section={section} rect={rect} zoom={zoom.value} side={side} start={hover ?? def} />}
      <motion.button
        ref={btn}
        onPointerEnter={(e) => e.pointerType !== "touch" && setOver(true)}
        onPointerLeave={() => setOver(false)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setOver(true)}
        onBlur={() => setOver(false)}
        className={`add-btn add-section-${side}${armed ? " is-armed" : ""}${picker ? " is-picking" : ""}`}
        whileHover={{ scale: 1.15 }}
        whileTap={{ scale: 0.8 }}
        transition={addSpring}
        data-tip={picker ? undefined : tip}
        aria-label={tip}
        aria-haspopup="menu"
        aria-expanded={!!picker}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          press.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, hold: window.setTimeout(openPicker, PICK_HOLD_MS) };
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (!p) return;
          if (!picker) {
            if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > PICK_DRAG_PX) openPicker();
            return;
          }
          if (picker.held) setHover(startAt(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          const p = press.current;
          press.current = null;
          if (p) window.clearTimeout(p.hold);
          if (!picker?.held) return;
          // the press that opened the picker: let go on a tile adds that; anywhere else leaves the picker open
          swallowClick.current = true;
          const at = startAt(e.clientX, e.clientY);
          setHover(null);
          if (at) {
            setPicker(null);
            add(at);
          } else setPicker({ held: false });
        }}
        onPointerCancel={() => {
          if (press.current) window.clearTimeout(press.current.hold);
          press.current = null;
          setHover(null);
          if (picker) setPicker({ held: false });
        }}
        onClick={(e) => {
          if (swallowClick.current) {
            swallowClick.current = false;
            return;
          }
          if (picker) {
            setPicker(null);
            return;
          }
          if (pending.current) window.clearTimeout(pending.current);
          pending.current = null;
          // the second click of a double-click: not an add
          if (e.detail > 1) {
            setArmed(false);
            return;
          }
          // keyboard presses (detail 0) are deliberate: add at once
          if (e.detail === 0) {
            add(def);
            return;
          }
          setArmed(true);
          pending.current = window.setTimeout(() => {
            pending.current = null;
            setArmed(false);
            add(def);
          }, ADD_DELAY_MS);
        }}
        onContextMenu={(e) => {
          // a right-click opens the picker too
          e.preventDefault();
          e.stopPropagation();
          setPicker({ held: false });
        }}
      >
        +
      </motion.button>
      {picker && (
        <SectionStartPicker
          anchor={btn}
          side={side}
          hover={picker.held ? hover : null}
          onPick={(start) => {
            setPicker(null);
            add(start);
          }}
          onClose={(refocus) => {
            setPicker(null);
            setHover(null);
            if (refocus) btn.current?.focus();
          }}
        />
      )}
    </>
  );
}

/** the section a + on an edge would make: as large as the track it copies, on that side, as tall or wide as this one */
function BesideGhost({ section, rect, zoom, side, start }: { section: Section; rect: { w: number; h: number }; zoom: number; side: AddSide; start: SectionStart }) {
  const { grid, sections } = getState();
  const gap = sectionInset(grid) * 2;
  const col = side === "right" || side === "left";
  const after = side === "right" || side === "below";
  const deep = (col ? grid.cols[after ? section.c1 : section.c0] : grid.rows[after ? section.r1 : section.r0]) - gap;
  const at = after ? (col ? rect.w : rect.h) + gap - 1 : -gap - deep - 1;
  const k = after ? (col ? section.c1 : section.r1) + 1 : col ? section.c0 : section.r0;
  return (
    <NewSectionGhost
      side={side}
      zoom={zoom}
      box={col ? { left: at, top: -1, width: deep, height: rect.h } : { left: -1, top: at, width: rect.w, height: deep }}
      span={col ? { c0: k, c1: k, r0: section.r0, r1: section.r1 } : { c0: section.c0, c1: section.c1, r0: k, r1: k }}
      starts={startsWith(start)}
      pushes={Object.values(sections).some((s) => (col ? s.c1 : s.r1) >= k)}
    />
  );
}

const glyph = { width: 13, height: 13, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/** fit to the screen: four corners framing the section (full screen is the outward arrows, Fullscreen.tsx) */
export function FitGlyph() {
  return (
    <svg {...glyph}>
      <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
      <rect x="5.5" y="5.5" width="5" height="5" rx="1" />
    </svg>
  );
}

/** the layout tools folded into one: a section split in two, with a caret */
/**
 * How a section's cards lie, on its face beside the menu (2026-12-11, Josh: "they should be modes of layout on the board
 * that you can switch in between them, let's bring this back as a top level feature"; three since 2026-12-14: "let's
 * make that a three mode option, show exactly which mode is selected"): Grid, where each card makes room for the
 * others; Flow, where they wrap like a page and the section scrolls; Free, where each stands where it is put. The one
 * in force is filled with the select colour and keeps its word at any width; rolling over Grid shows the grid it
 * would lay (FlowLattice, App.css).
 */
export function LaySwitch({ mode, onPick, disabled, cells, modes = SECTION_MODE_INFO }: { mode: SectionMode; onPick: (mode: SectionMode) => void; disabled?: boolean; /** Grid pressed again opens its cells card (SectionLayoutEditor) */ cells?: { open: boolean; toggle: () => void }; /** the modes offered (this build's, unless said) */ modes?: typeof SECTION_MODE_INFO }) {
  return (
    <span className={"sec-face-lay" + (FLOWFORM ? "" : " has-art")} role="radiogroup" aria-label="Layout" data-sec-lay-mode={mode}>
      {modes.map((m) => {
        const on = m.mode === mode;
        // Grid in force carries its cells card: pressed again, it opens
        const more = on && m.mode === "grid" && !!cells;
        return (
          <button
            key={m.mode}
            type="button"
            role="radio"
            className={"sec-face-lay-opt" + (on ? " is-on" : "") + (more ? " has-cells" : "") + (more && cells.open ? " is-open" : "")}
            aria-checked={on}
            aria-expanded={more ? cells.open : undefined}
            disabled={disabled}
            data-tip={more ? (cells.open ? "Put the cells away  Esc" : "Grid: its cells, how many across, the gap, Tidy") : m.tip}
            data-sec-lay={m.mode}
            data-sec-layout-btn={more ? "" : undefined}
            onClick={() => (more ? cells.toggle() : on ? undefined : onPick(m.mode))}
          >
            {FLOWFORM ? <LayGlyph mode={m.mode} /> : <ModeArt mode={m.mode} size={20} />}
            <span>{m.label}</span>
            {more && (
              <svg className="sec-lay-chev" width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M1.5 3 4 5.5 6.5 3" />
              </svg>
            )}
          </button>
        );
      })}
    </span>
  );
}

/** a section's mode: four even tiles (Grid); a narrow and a wide one, and a third wrapped onto the next row (Flow); two overlapping (Free) */
export function LayGlyph({ mode = "grid" }: { mode?: SectionMode }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden>
      {mode === "flow" ? (
        <>
          <rect x="2" y="2.5" width="3.5" height="4.5" rx="1" />
          <rect x="7.5" y="2.5" width="6.5" height="4.5" rx="1" />
          <rect x="2" y="9" width="8.5" height="4.5" rx="1" />
        </>
      ) : mode === "free" ? (
        <>
          <rect x="2" y="2.5" width="7.5" height="6" rx="1" />
          <rect x="6.5" y="7" width="7.5" height="6.5" rx="1" />
        </>
      ) : (
        <>
          <rect x="2" y="2" width="5" height="5" rx="1" />
          <rect x="9" y="2" width="5" height="5" rx="1" />
          <rect x="2" y="9" width="5" height="5" rx="1" />
          <rect x="9" y="9" width="5" height="5" rx="1" />
        </>
      )}
    </svg>
  );
}

export function LayoutGlyph() {
  return (
    <svg {...glyph}>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M8 3v10" />
    </svg>
  );
}

/**
 * A message dragged out of ChatForm, put down in a section (chat/chatDrop.ts `landingOf`): a card's copy lands as
 * that card again where it can (a picture card of the same archive file, a note with its words and its name);
 * anything else is a note with who said it (and where its card is), and its files from Foundation's own archive.
 */
async function dropMessage(sectionId: string, raw: string) {
  let m: DraggedMessage;
  try {
    m = JSON.parse(raw) as DraggedMessage;
  } catch {
    return;
  }
  const land = landingOf(m);
  if (land.kind === "picture" && !CHAT_REMOTE) {
    const size = await pictureSize(land.src);
    addMedia(sectionId, land.src, "image", land.name, size.w, size.h);
    return;
  }
  if (land.kind === "note") {
    const made = addNote(sectionId, land.text);
    if (land.name) renameNote(made.id, land.name);
    return;
  }
  const others = CHAT_REMOTE ? m.files.map((f) => f.name) : [];
  const words = land.kind === "message" ? land.body : "";
  const body = [words, others.length ? others.map((x) => `📎 ${x}`).join("\n") : ""].filter(Boolean).join("\n\n");
  if (m.text.trim() || m.forwarded || m.place || others.length || !m.files.length) addNote(sectionId, body);
  if (CHAT_REMOTE || !m.files.length) return;
  const files = await Promise.all(
    m.files.map(async (f) => {
      try {
        const res = await fetchFile(f.src);
        if (!res.ok) return null;
        const blob = await res.blob();
        return new File([blob], f.name, { type: f.mime || blob.type });
      } catch {
        return null;
      }
    }),
  );
  const got = files.filter((f): f is File => !!f);
  if (got.length) void ingest(sectionId, got);
}

/** a picture's own size, read from the archive (a card holds its shape); 480 × 320 when it can't be read */
async function pictureSize(src: string): Promise<{ w: number; h: number }> {
  try {
    const res = await fetchFile(src);
    if (!res.ok) throw new Error(String(res.status));
    const bmp = await createImageBitmap(await res.blob());
    const size = { w: bmp.width, h: bmp.height };
    bmp.close();
    return size;
  } catch {
    return { w: 480, h: 320 };
  }
}
