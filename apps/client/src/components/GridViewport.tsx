import { cardOf, fullscreenCard, inUse, putInUse, releaseCard } from "../lib/cardUse";
import { cardWheel, wheelPixels } from "../lib/cardScroll";
import { emptyCardIn } from "../lib/sectionStart";
import { ctrlHeld, noteFlowWheel } from "../lib/flowScroll";
import { installScrollHint, noteCardScroll } from "../lib/scrollHint";
import { NOTCH_WAIT_MS, gestureAction, guessGesture, newGesture, notePan, pinchStep, startPinch, touchGesture, wheelMode } from "../lib/wheel";
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { ShaderBackground } from "../gl/background";
import { Spring, Spring2D, presets } from "../physics/spring";
import {
  SnapTarget,
  allObjects,
  createSectionAt,
  emptyCells,
  focusUp,
  getObject,
  getState,
  gridCellRect,
  gridSize,
  neighborSection,
  objectWorldRect,
  objectsInSection,
  requestSnap,
  sectionCardRect,
  setActiveObject,
  setActiveSection,
  subscribe,
  setFocusGrid,
  trackOffsets,
  isGridSection,
  levelUp,
  scrollFlow,
  revealInFlow,
  sectionFit,
  MIN_FIT,
} from "../state/store";
import { sectionInset } from "@foundation/protocol";
import { SectionView } from "./SectionView";
import { WireLayers } from "./WireLayer";
import { ScreenLead } from "../screens/ScreenLead";
import { boardSteps } from "../lib/boardStep";
import { camera as viewport, FAR_ZOOM, largeBoardStep, PAINTS_WHOLE, paintsScaledLayersInFull, noteHand, publishCamera, publishPointer, rasterStep, setCameraDriver, toWorld } from "../state/camera";
import { publishGoal } from "../lib/viewAhead";
import { isNight, onNight } from "@foundation/ui";
import { TOP_BAR, floorInsets, getUi, useUi } from "../state/ui";
import { FLOWFORM } from "../backend/line";
import { SearchShade, SearchStage } from "../shell/SearchStage";
import { HudRight, HudSearch, ToolPill } from "../shell/GridToolbar";
import { useCouncilOpen } from "../lib/councilOpen";
import { PeerCursors } from "../shell/Presence";
import { MeetingPortals } from "../panels/MeetingPortals";
import { CrewCursors, CrewFollow, CrewGuide } from "../shell/Crew";
import { LevelBar } from "../shell/LevelBar";
import { TrailLayer } from "../shell/TrailMarks";
import { BuildMarks } from "../timeline/BuildMarks";
import { onContextMenuOpen, openContextMenu } from "./ContextMenu";
import { PickedSections } from "./PickedSections";
import { HuddleTray } from "../shell/HuddleTray";
import { setHandMoves } from "../hands/control";
import { installTouchGrid, type TouchGridMoves } from "../lib/touch";
import { activeBoard, onBoardChange, shownBoard } from "../sync/board";
import { Loading } from "./Loading";

/** e.buttons' bit for each e.button: left 1, middle 4, right 2 */
const BUTTON_BIT = [1, 4, 2, 8, 16];
import { openSectionAgents } from "./SectionAgents";
import { countRender } from "../state/renders";
import { gridViewSlice, useStoreSlice } from "../state/slices";
import { colName, gutterRuns } from "../lib/gridLines";
import { GridGutters } from "./GridGutters";
import { useRuneDrawing } from "../rune/engine";
import { runeImageSrc } from "../rune/imageSrc";
import { hitWorld } from "../rune/scene";
import { RuneMark, RuneSurface } from "../rune/RuneSurface";
import { RuneIslands } from "../rune/RuneIslands";

const MIN_SCALE = 0.12;
/** a grid too large to be whole at MIN_SCALE zooms out as far as shows it whole, and no further than this */
const WHOLE_MIN_SCALE = 0.03;
/** the furthest out this grid zooms in a window `vp`: MIN_SCALE, or whatever shows all of it with a little to spare */
const leastScale = (vp: { w: number; h: number } | null): number => {
  if (!vp) return MIN_SCALE;
  const size = gridSize(getState().grid);
  return Math.max(WHOLE_MIN_SCALE, Math.min(MIN_SCALE, (vp.w * 0.8) / size.w, (vp.h * 0.7) / size.h));
};
/** any card can be brought up to 160 %, one that its full section draws at the least fit too: 400 % of the grid
    (2026-12-22, Josh: "Zooming also needs a deeper level"; the grid stopped at 160 %, which was 64 % of such a card) */
const MAX_SCALE = 1.6 / MIN_FIT;
const FIT_MARGIN = 0.92;
/** a phone: the least zoom a grid opens at (13 px words are 11 on screen), and the gap it keeps from the screen's edge */
const PHONE_READS = 0.85;
const PHONE_EDGE = 8;
const SECTION_KEPT = "foundation-section";
/** the section last in use on this grid, on this device */
/**
 * A wheel over a Flow section with more than it shows moves through it (lib/flowScroll.ts): true when the section
 * took it, at its end too (the wheel is then held, not handed to the grid). The steps are screen px: the section's
 * content is drawn at the camera's scale times its own fit.
 */
function flowWheel(e: WheelEvent, at: EventTarget | null = e.target): boolean {
  const card = (at as Element | null)?.closest?.<HTMLElement>(".section-card[data-flow-more][data-section-id]");
  const id = card?.dataset.sectionId;
  if (!card || !id) return false;
  const k = card.offsetWidth ? card.getBoundingClientRect().width / card.offsetWidth : 1;
  const { dx, dy } = wheelPixels({ deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, shiftKey: false });
  if (scrollFlow(id, (Math.abs(dy) >= Math.abs(dx) ? dy : dx) / Math.max(0.05, k * sectionFit(id)))) noteFlowWheel(performance.now());
  return true;
}

function lastSection(board: string | undefined): string | null {
  try {
    return board ? ((JSON.parse(localStorage.getItem(SECTION_KEPT) ?? "{}") as Record<string, string>)[board] ?? null) : null;
  } catch {
    return null;
  }
}
function keepSection(board: string | undefined, section: string) {
  if (!board || !section || lastSection(board) === section) return;
  try {
    const all = JSON.parse(localStorage.getItem(SECTION_KEPT) ?? "{}") as Record<string, string>;
    localStorage.setItem(SECTION_KEPT, JSON.stringify({ ...all, [board]: section }));
  } catch { /* private window */ }
}
/** chrome the framing keeps clear of: the search pill below, the side pane when it's open */
/** breathing room inside the floor's edges, and above the search pill */
const SAFE_GAP = 20;
const SAFE_BOTTOM = 68;
/** how far the floor's edge fades the cards out (DESIGN.md → The floor) */
export const FLOOR_FADE = 56;

/**
 * What "frame this section" should show: the cards it holds (plus its header)
 * when they're a small part of it, the "Bring work here" card when it's empty and shows one, the whole
 * card otherwise — so sparse sections come up close enough to read.
 */
export function sectionFocusRect(grid: Parameters<typeof sectionCardRect>[0], s: Parameters<typeof sectionCardRect>[1]): Rect {
  const card = sectionCardRect(grid, s);
  // an open section is framed by its width from the top; the wheel reads on down
  if (getState().expandedSection === s.id || s.virtual) return { ...card, h: Math.min(card.h, card.w * 0.7) };
  // a section that is a grid of sections: all of it, the way its miniature shows it
  if (isGridSection(s.id)) return card;
  const objs = objectsInSection(s.id)
    .map((o) => objectWorldRect(o))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));
  if (objs.length === 0) {
    // blank: from its top-left corner, where its name is (the middle of it is an empty screen)
    if (!emptyCardIn(s.id, Object.values(getState().sections))) return { ...card, w: Math.min(card.w, 1600), h: Math.min(card.h, 1200) };
    const w = Math.min(card.w, 1000);
    const h = Math.min(card.h, 700);
    return { x: card.x + (card.w - w) / 2, y: card.y + (card.h - h) / 2, w, h };
  }
  let x0 = card.x;
  let y0 = card.y;
  let x1 = Math.max(...objs.map((r) => r.x + r.w)) + 40;
  let y1 = Math.max(...objs.map((r) => r.y + r.h)) + 40;
  x1 = Math.min(card.x + card.w, Math.max(x1, card.x + 640));
  y1 = Math.min(card.y + card.h, Math.max(y1, card.y + 420));
  // the section's tools wait at its top-right corner: keep its full width in the frame unless it's far
  // wider than what it holds (then the cards matter more, and hover finds the tools after a pan)
  const fitsAtCap = (card.x + card.w - x0) * 1.05 <= viewport.width - floorInsets().left - floorInsets().right - 2 * SAFE_GAP;
  if (fitsAtCap || card.x + card.w - x0 <= (x1 - x0) * 1.6) x1 = card.x + card.w;
  const rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  // only tighten when it actually helps
  return rect.w * rect.h < card.w * card.h * 0.7 ? rect : card;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * What the board's decoration may skip (2026-11-24): `data-far` while the board is drawn small, `data-moving` while
 * the camera moves and for a beat after. A flowing wire's pulse is a repaint every frame and a tunnel's cut is an
 * SVG mask, on a layer the size of the grid: WebKit (the Mac app's engine) re-renders both as the camera moves, and a
 * studio's wires held it to 2 fps zoomed out. They rest at those times (shell.css). The marks go on the wire layers
 * alone, never the viewport: a mark on the viewport restyles every card under it. Written only when one flips.
 */
const MOVING_REST_MS = 240;
/** WebKit alone paints a scaled-down board in full: there it is painted at a step (camera.ts rasterStep) */
const STEPS_RASTER = paintsScaledLayersInFull();
let movingTimer = 0;
let marked = { far: false, moving: false };
function markLayers(el: HTMLElement, m: { far: boolean; moving: boolean }) {
  // drawn small, both already rest: moving says nothing more, so it isn't written (each write to the layer repaints
  // it, and in WebKit a repaint of a grid-sized layer outlasted the rest timer and flipped it again)
  if (m.far) m = { far: true, moving: false };
  if (m.far === marked.far && m.moving === marked.moving) return;
  marked = m;
  el.querySelectorAll<SVGElement>(".port-layer").forEach((layer) => {
    if ((layer.dataset.far === "1") !== m.far) {
      if (m.far) layer.dataset.far = "1";
      else delete layer.dataset.far;
    }
    if ((layer.dataset.moving === "1") !== m.moving) {
      if (m.moving) layer.dataset.moving = "1";
      else delete layer.dataset.moving;
    }
  });
}
function markCamera(el: HTMLElement | null, scale: number) {
  if (!el) return;
  const far = scale < FAR_ZOOM;
  markLayers(el, { far, moving: true });
  clearTimeout(movingTimer);
  if (!far) movingTimer = window.setTimeout(() => markLayers(el, { far, moving: false }), MOVING_REST_MS);
}

/** a trackpad's pinch in Chromium: small Ctrl-wheel steps, which follow the fingers */
const PINCH_RATE = 0.011;
const smallStep = (e: WheelEvent) => (e.ctrlKey || e.metaKey) && e.deltaMode === 0 && Math.abs(e.deltaY) < 40;

interface Candidate {
  rect: Rect;
  cap: number; // max scale for this framing
  penalty: number;
  target: SnapTarget;
}

export function GridViewport({ boardName }: { boardName?: string } = {}) {
  countRender("GridViewport");
  // the grid's own slice: a press, a drag frame or a keystroke in a card doesn't render the board
  const state = useStoreSlice(gridViewSlice);
  const ui = useUi();
  // the grid's council stands at the bottom right: the bar steps aside to the bottom left
  const councilBoard = useCouncilOpen()?.kind === "board";
  const insets = floorInsets(ui);
  // Cards pass under the bar and pinned chat. Keep the full insets for framing and the HUD.
  const maskRight = ui.tool === "chat" ? 0 : insets.right;
  const maskTop = insets.top && !ui.strip && !ui.councilH ? insets.top - TOP_BAR : insets.top;
  // Settings → Renderer: Rune draws the sections and cards on its own canvas (rune/); the camera, its
  // gestures and keys, and the layers above stay here for both engines. The handlers read it through a ref
  const rune = useRuneDrawing();
  const runeRef = useRef(rune);
  runeRef.current = rune;
  /** what Rune drew under a pointer: where the web renderer asks the DOM, Rune's board is asked by its rects */
  const runeHit = useCallback((clientX: number, clientY: number) => {
    const r = containerRef.current?.getBoundingClientRect();
    const w = toWorld(clientX - (r?.left ?? 0), clientY - (r?.top ?? 0));
    const { engaged, role } = getUi();
    return hitWorld(getState(), w.x, w.y, { imageSrc: runeImageSrc, engaged, readOnly: role === "viewer" || !!activeBoard()?.isReadOnly });
  }, []);
  const containerRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<ShaderBackground | null>(null);

  // ----- camera springs -----
  const camera = useMemo(() => new Spring2D(0, 0, presets.camera), []);
  const zoom = useMemo(() => new Spring(0.5, presets.zoom), []);
  const holdCamera = useRef(false);
  /** the step the board is painted at (1 until it is drawn under 45 %) */
  const raster = useRef(1);
  const rasterRest = useRef(0);
  const paintCamera = useCallback(
    (moving: boolean) => {
      if (holdCamera.current) return;
      const el = worldRef.current;
      if (el) {
        // drawn small, the board is painted small: CSS zoom at a step, the transform for the rest (camera.ts rasterStep).
        // A length in a zoomed element's own transform is zoomed too, so the offset is divided back
        const board = STEPS_RASTER ? null : gridSize(getState().grid);
        const large = !!board && board.w * board.h > PAINTS_WHOLE;
        const q = STEPS_RASTER ? rasterStep(zoom.value, raster.current, moving) : large ? largeBoardStep(zoom.value, raster.current, moving) : 1;
        if (q !== raster.current) {
          raster.current = q;
          boardSteps(q);
          el.style.zoom = q === 1 ? "" : String(q);
        }
        el.style.transform = q === 1 ? `translate3d(${camera.x.value}px, ${camera.y.value}px, 0) scale(${zoom.value})` : `translate3d(${camera.x.value / q}px, ${camera.y.value / q}px, 0) scale(${zoom.value / q})`;
        // zoomed in past what it's painted at, it sharpens once the camera rests; a large board takes its step then too
        clearTimeout(rasterRest.current);
        if (moving && ((q < 1 && zoom.value > q) || (large && rasterStep(zoom.value, q) !== q))) rasterRest.current = window.setTimeout(() => paintCamera(false), MOVING_REST_MS);
      }
      if (!moving) return;
      const bg = bgRef.current;
      if (bg) {
        bg.uniforms.offsetX = camera.x.value;
        bg.uniforms.offsetY = camera.y.value;
        bg.uniforms.scale = zoom.value;
      }
      publishCamera(camera.x.value, camera.y.value, zoom.value, containerRef.current);
      publishGoal(camera.x.goal, camera.y.goal, zoom.goal);
      markCamera(containerRef.current, zoom.value);
    },
    [camera, zoom],
  );
  const applyCamera = useCallback(() => paintCamera(true), [paintCamera]);
  useEffect(() => () => clearTimeout(rasterRest.current), []);

  // Publish one complete position to the grid and its video portals, never an intermediate X-only move.
  const setView = useCallback((x: number, y: number, scale = zoom.value) => {
    holdCamera.current = true;
    try {
      if (scale !== zoom.value) zoom.set(scale);
      camera.set(x, y);
    } finally {
      holdCamera.current = false;
    }
    applyCamera();
  }, [camera, zoom, applyCamera]);
  const panBy = useCallback((dx: number, dy: number) => {
    noteHand();
    setView(camera.x.value + dx, camera.y.value + dy);
  }, [camera, setView]);
  useEffect(() => {
    setCameraDriver(setView);
    return () => setCameraDriver(null);
  }, [setView]);

  useEffect(() => {
    // Pan X, pan Y and zoom step in one spring tick. Publish one complete
    // transform to cursor followers and video portals before the next paint.
    // Immediate sets (including drag and reduced motion) stay synchronous.
    let queued = false;
    const changed = () => {
      if (holdCamera.current || queued) return;
      if (!camera.x.restless && !camera.y.restless && !zoom.restless) return applyCamera();
      queued = true;
      queueMicrotask(() => {
        if (!queued) return;
        queued = false;
        applyCamera();
      });
    };
    const unsubs = [camera.onChange(changed), zoom.onChange(changed)];
    applyCamera();
    return () => {
      queued = false;
      unsubs.forEach((u) => u());
    };
  }, [camera, zoom, applyCamera]);

  // ----- shader background -----
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // the camera owns position: undo any browser scroll (focus, find-in-page, scrollIntoView)
    const unscroll = () => {
      if (container.scrollLeft || container.scrollTop) container.scrollTo(0, 0);
    };
    container.addEventListener("scroll", unscroll);
    const bg = new ShaderBackground(container);
    bgRef.current = bg;
    bg.nightTarget = bg.uniforms.night = isNight() ? 1 : 0; // start in the right light, fade only on toggle
    if (import.meta.env.DEV) (window as unknown as { __foundationBg: ShaderBackground }).__foundationBg = bg;
    const offNight = onNight((n) => (bg.nightTarget = n ? 1 : 0));
    const doResize = () => {
      const r = container.getBoundingClientRect();
      if (r.width > 0) bg.resize(r.width, r.height);
    };
    const ro = new ResizeObserver(doResize);
    ro.observe(container);
    doResize();
    return () => {
      ro.disconnect();
      offNight();
      container.removeEventListener("scroll", unscroll);
      bg.dispose();
      bgRef.current = null;
    };
  }, []);

  // ----- snap framing -----

  const viewportRect = useCallback((): { w: number; h: number } | null => {
    const container = containerRef.current;
    if (!container) return null;
    const r = container.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return null;
    return { w: r.width, h: r.height };
  }, []);

  const frameOf = useCallback(
    (rect: Rect, cap: number) => {
      const vp = viewportRect();
      if (!vp) return null;
      const f = floorInsets(getUi());
      const left = f.left ? f.left + FLOOR_FADE / 2 : 0;
      const top = f.top + SAFE_GAP;
      const availW = Math.max(160, vp.w - left - (f.right ? f.right + FLOOR_FADE / 2 : 0));
      // the grid's timeline, when open, is the floor's foot: framing fits above it (and the bottom bar above that)
      const availH = Math.max(120, vp.h - top - SAFE_BOTTOM - f.bottom);
      const s = Math.max(
        WHOLE_MIN_SCALE,
        Math.min(cap, (availW * FIT_MARGIN) / rect.w, (availH * FIT_MARGIN) / rect.h),
      );
      return {
        scale: s,
        x: left + availW / 2 - (rect.x + rect.w / 2) * s,
        y: top + availH / 2 - (rect.y + rect.h / 2) * s,
      };
    },
    [viewportRect],
  );

  /** a phone opened this grid (its id) on a section before any card had arrived; null once framed with cards, or moved by hand */
  const openedBare = useRef<string | null>(null);

  /** every framing the viewport is allowed to rest on */
  const candidates = useCallback((): Candidate[] => {
    const st = getState();
    const out: Candidate[] = [];
    const size = gridSize(st.grid);
    out.push({
      rect: { x: 0, y: 0, w: size.w, h: size.h },
      cap: 1,
      penalty: 0.12,
      target: { kind: "all" },
    });
    const sections = Object.values(st.sections);
    // track bands (rows / cols of sections) — "groups of sections"
    const xo = trackOffsets(st.grid.cols);
    const yo = trackOffsets(st.grid.rows);
    if (st.grid.rows.length > 1) {
      for (let r = 0; r < st.grid.rows.length; r++) {
        out.push({
          rect: { x: 0, y: yo[r], w: size.w, h: st.grid.rows[r] },
          cap: 1,
          penalty: 0.08,
          target: { kind: "all" },
        });
      }
    }
    if (st.grid.cols.length > 1) {
      for (let c = 0; c < st.grid.cols.length; c++) {
        out.push({
          rect: { x: xo[c], y: 0, w: st.grid.cols[c], h: size.h },
          cap: 1,
          penalty: 0.08,
          target: { kind: "all" },
        });
      }
    }
    for (const s of sections) {
      out.push({
        rect: sectionFocusRect(st.grid, s),
        cap: 1.05,
        penalty: 0,
        target: { kind: "section", id: s.id },
      });
    }
    for (const obj of allObjects()) {
      const rect = objectWorldRect(obj);
      if (rect) {
        out.push({
          rect,
          cap: "sourceTableId" in obj ? 1 : 1.05, // maps interact best at exactly 1
          penalty: 0.05,
          target: { kind: "object", id: obj.id },
        });
      }
    }
    return out;
  }, []);

  /** keyboard paging: spring the camera to the framing nearest where the page would land */
  const snapToNearest = useCallback(
    (fromX?: number, fromY?: number, fromS?: number) => {
      const vp = viewportRect();
      if (!vp) return;
      noteHand();
      const cx = fromX ?? camera.x.goal;
      const cy = fromY ?? camera.y.goal;
      const cs = fromS ?? zoom.goal;
      let best: { score: number; frame: { x: number; y: number; scale: number } } | null = null;
      for (const cand of candidates()) {
        const frame = frameOf(cand.rect, cand.cap);
        if (!frame) continue;
        const dist =
          Math.hypot(frame.x - cx, frame.y - cy) / Math.hypot(vp.w, vp.h);
        const score =
          Math.abs(Math.log(frame.scale / cs)) * 1.3 + dist + cand.penalty;
        if (!best || score < best.score) best = { score, frame };
      }
      if (best) {
        zoom.to(best.frame.scale);
        camera.to(best.frame.x, best.frame.y);
      } else {
        camera.to(cx, cy);
      }
    },
    [camera, zoom, candidates, frameOf, viewportRect],
  );

  /** frame it: on the camera's springs, or `now`, for a grid that has just come in (there is nothing to glide from) */
  const snapTo = useCallback(
    (target: SnapTarget, now = false) => {
      const st = getState();
      const go = (x: number, y: number, scale: number) => {
        if (now) return setView(x, y, scale);
        zoom.to(scale);
        camera.to(x, y);
      };
      let rect: Rect | null = null;
      let cap = 1;
      if (target.kind === "view") {
        go(target.x, target.y, target.scale);
        return true;
      }
      if (target.kind === "all" && !target.whole && getUi().size === "compact") {
        // a phone (2026-12-07): a whole grid on a phone's screen is too small to read, so opening one frames a section
        // at a size its words can be read at, from its top left under the top bar; the rest is a pan away, and
        // "Fit the whole grid" (the top bar's More) is the whole of it. The section: the one last in use on this
        // device; else the first with something in it (a new grid's first section is often still empty); else the first
        const vp = viewportRect();
        const kept = lastSection(activeBoard()?.boardId);
        const held = new Set(allObjects().map((o) => o.sectionId));
        const all = Object.values(st.sections);
        const s = (kept && st.sections[kept]) || all.find((x) => held.has(x.id)) || st.sections[st.activeSectionId] || all[0];
        if (!vp || !s) return false;
        // (a grid still arriving has no cards yet: once they are here it is framed again, unless a finger has moved it)
        openedBare.current = held.size ? null : (activeBoard()?.boardId ?? "");
        const r = sectionFocusRect(st.grid, s);
        const f = floorInsets(getUi());
        const scale = Math.max(MIN_SCALE, Math.min(1.05, Math.max(PHONE_READS, (vp.w - 2 * PHONE_EDGE) / r.w)));
        // as wide as the screen or narrower: centred; wider: from its left edge
        go(r.w * scale <= vp.w - 2 * PHONE_EDGE ? vp.w / 2 - (r.x + r.w / 2) * scale : PHONE_EDGE - r.x * scale, f.top + PHONE_EDGE - r.y * scale, scale);
        return true;
      }
      if (target.kind === "all") {
        const size = gridSize(st.grid);
        rect = { x: 0, y: 0, w: size.w, h: size.h };
      } else if (target.kind === "section") {
        const s = st.sections[target.id];
        if (s) rect = sectionFocusRect(st.grid, s);
        cap = 1.05;
      } else {
        const obj =
          st.tables[target.id] ?? st.maps[target.id] ?? st.notes[target.id] ?? st.media[target.id] ?? st.panels[target.id];
        if (obj) {
          // one scrolled out of its Flow section comes into it first, so the camera frames where it is
          revealInFlow(obj.id);
          rect = objectWorldRect(obj);
          cap = "sourceTableId" in obj ? 1 : 1.05;
        }
      }
      if (!rect) return false;
      const frame = frameOf(rect, cap);
      if (!frame) return false;
      go(frame.x, frame.y, frame.scale);
      return true;
    },
    [camera, zoom, frameOf, setView],
  );

  // another grid has come in: it is framed as it stands, before it is first painted. (It was framed when it was asked
  // for, by the tracks of the grid still on the screen, and then drawn at that size.)
  const shown = useSyncExternalStore(onBoardChange, shownBoard);
  const wasShown = useRef(shown);
  useLayoutEffect(() => {
    if (wasShown.current === shown) return;
    wasShown.current = shown;
    if (!shown) return;
    const st = getState();
    const req = st.snapRequest;
    const named = req && ((req.kind === "section" && st.sections[req.id]) || (req.kind === "object" && getObject(req.id)));
    snapTo(named ? req : { kind: "all" }, true);
  }, [shown, snapTo]);
  const asked = useSyncExternalStore(onBoardChange, () => activeBoard()?.boardId ?? null);
  const waitingFor = !FLOWFORM && asked !== null && asked !== shown;

  // a phone framed a grid before its cards had arrived (snapTo): framed again, once, when they have
  useEffect(
    () =>
      subscribe(() => {
        if (openedBare.current === null || openedBare.current !== (activeBoard()?.boardId ?? "") || !allObjects().length) return;
        openedBare.current = null;
        requestSnap({ kind: "all" });
      }),
    [],
  );

  // snap requests from the store (new table/map/section, shield engage, …)
  useEffect(() => {
    const req = state.snapRequest;
    if (!req) return;
    noteHand();
    if (snapTo(req)) return;
    // layout not ready yet — retry briefly
    const timer = setInterval(() => {
      if (snapTo(req)) clearInterval(timer);
    }, 120);
    const giveUp = setTimeout(() => clearInterval(timer), 3000);
    return () => {
      clearInterval(timer);
      clearTimeout(giveUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.snapRequest]);

  // ----- leveled keyboard navigation -----
  // grid level: arrows page the viewport by its own size
  // section level: arrows walk to the spatially adjacent section
  // object level: the primitive owns its keys (table cell navigation etc.)
  // Escape: step up one level
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      // a primitive already handled it (Rune's canvas claims every key's default: those still reach the grid)
      if (e.defaultPrevented && !(runeRef.current && (e.target as HTMLElement | null)?.id === "foundation-rune")) return;
      const el = document.activeElement as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || el?.isContentEditable)
        return;
      if (e.key === "Escape") {
        el?.blur(); // release e.g. a table sheet so section arrows take over
        // an open section closes first (unless a card in it has the keys): up one level
        const st0 = getState();
        if (st0.level && st0.focusLevel !== "object") {
          levelUp();
          return;
        }
        focusUp();
        return;
      }
      // view keys (Figma-style): 0 / ⇧1 fit all · ⇧2 or F frame the focus · 1 = 100% · + / − zoom
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const st0 = getState();
        const frameFocus = () =>
          requestSnap(
            st0.focusLevel === "object" && st0.activeObjectId
              ? { kind: "object", id: st0.activeObjectId }
              : { kind: "section", id: st0.activeSectionId },
          );
        if (e.code === "Digit0" || (e.shiftKey && e.code === "Digit1")) {
          e.preventDefault();
          requestSnap({ kind: "all" });
          return;
        }
        if ((e.shiftKey && e.code === "Digit2") || e.key === "f" || e.key === "F") {
          e.preventDefault();
          frameFocus();
          return;
        }
        if (e.code === "Digit1" && !e.shiftKey) {
          e.preventDefault();
          zoomAroundCenter(1 / zoom.goal);
          return;
        }
        if (e.key === "=" || e.key === "+") {
          e.preventDefault();
          zoomAroundCenter(1.25);
          return;
        }
        if (e.key === "-" || e.key === "_") {
          e.preventDefault();
          zoomAroundCenter(1 / 1.25);
          return;
        }
      }
      const dir = (
        {
          ArrowLeft: "left",
          ArrowRight: "right",
          ArrowUp: "up",
          ArrowDown: "down",
        } as const
      )[e.key];
      if (!dir) return;
      const st = getState();
      if (st.focusLevel === "grid") {
        e.preventDefault();
        const vp = viewportRect();
        if (!vp) return;
        const dx = dir === "left" ? vp.w : dir === "right" ? -vp.w : 0;
        const dy = dir === "up" ? vp.h : dir === "down" ? -vp.h : 0;
        snapToNearest(camera.x.goal + dx * 0.9, camera.y.goal + dy * 0.9, zoom.goal); // keys land on a framing
      } else if (st.focusLevel === "section") {
        e.preventDefault();
        const n = neighborSection(st.activeSectionId, dir);
        if (n) {
          setActiveSection(n.id);
          requestSnap({ kind: "section", id: n.id });
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, viewportRect]);

  // ----- pan / zoom gestures: the camera rests wherever the person leaves it -----

  const panDrag = useRef({ active: false, button: 0, pointerId: 0, moved: false, downX: 0, downY: 0, lastX: 0, lastY: 0, vx: 0, vy: 0, lastT: 0 });
  /** a right-drag just panned: the menu its release would open stays shut */
  const menuEaten = useRef(0);

  // hold Space to pan from anywhere — over cards, frames and sections too
  const spaceHeld = useRef(false);
  useEffect(() => {
    const typingTarget = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || typingTarget(e.target)) return;
      e.preventDefault();
      spaceHeld.current = true;
      containerRef.current?.classList.add("space-pan");
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      spaceHeld.current = false;
      containerRef.current?.classList.remove("space-pan");
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    // the middle and right buttons pan from anywhere, like Space; the left only from the paper
    const held = e.button === 1 || e.button === 2;
    if (!spaceHeld.current && !held && target.closest(".section-card, button, input, select, .viewport-toolbar, .gutter")) return;
    // Rune's sections and cards take their own presses: only its paper pans
    if (runeRef.current && !spaceHeld.current && !held && target.id === "foundation-rune" && runeHit(e.clientX, e.clientY).section) return;
    if (e.button !== 0 && !held) return;
    if (!held) setFocusGrid(); // clicking the void addresses the grid level
    const d = panDrag.current;
    d.active = true;
    d.button = e.button;
    d.pointerId = e.pointerId;
    d.downX = e.clientX;
    d.downY = e.clientY;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.vx = 0;
    d.vy = 0;
    d.lastT = performance.now();
    // a right press may still be a right-click (the menu): it becomes a pan once it has moved
    d.moved = e.button !== 2;
    if (!d.moved) return;
    containerRef.current?.classList.add("panning");
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch { /* synthetic */ }
  }, [runeHit]);

  /** a press that ended somewhere else (or became a menu): no pan, no throw */
  const endPan = useCallback(() => {
    const d = panDrag.current;
    if (!d.active) return;
    d.active = false;
    if (!d.moved) return;
    containerRef.current?.classList.remove("panning");
    try {
      containerRef.current?.releasePointerCapture(d.pointerId);
    } catch { /* not held */ }
  }, []);
  // a menu opening ends a press that hadn't become a pan yet: what follows is the menu's
  useEffect(() => onContextMenuOpen(() => {
    if (!panDrag.current.moved) endPan();
  }), [endPan]);

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const bg = bgRef.current;
      const container = containerRef.current;
      if (bg && container) {
        bg.uniforms.pointerX = e.clientX - viewport.left;
        bg.uniforms.pointerY = e.clientY - viewport.top;
        bg.pointerTarget = 1;
        publishPointer(bg.uniforms.pointerX, bg.uniforms.pointerY);
      }
      const d = panDrag.current;
      if (!d.active) return;
      // the button that started it is up: its release went to something else (on the Mac a right press opens
      // the menu at once, and the menu's backdrop takes the release), so the press is over, not a drag
      // (2026-12-04, Josh: "after you cancel out of a context menu click it grabs the grid for panning")
      if (!(e.buttons & BUTTON_BIT[d.button])) {
        endPan();
        return;
      }
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.downX, e.clientY - d.downY) < 4) return;
        d.moved = true;
        d.lastX = e.clientX;
        d.lastY = e.clientY;
        d.lastT = performance.now();
        container?.classList.add("panning");
        try {
          container?.setPointerCapture(d.pointerId);
        } catch { /* synthetic */ }
        return;
      }
      const now = performance.now();
      const dt = Math.max(now - d.lastT, 1);
      const dx = e.clientX - d.lastX;
      const dy = e.clientY - d.lastY;
      d.vx = 0.8 * d.vx + 0.2 * ((dx / dt) * 1000);
      d.vy = 0.8 * d.vy + 0.2 * ((dy / dt) * 1000);
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      d.lastT = now;
      panBy(dx, dy);
    },
    [panBy, endPan],
  );

  const onPointerUp = useCallback(() => {
    const d = panDrag.current;
    if (!d.active) return;
    d.active = false;
    if (!d.moved) return; // a right-click that never moved: the menu's
    if (d.button === 2) menuEaten.current = performance.now();
    containerRef.current?.classList.remove("panning");
    // a throw glides on to where it was heading and rests there — no snapping
    camera.to(camera.x.value + d.vx / 8, camera.y.value + d.vy / 8);
    camera.x.nudgeVelocity(d.vx * 0.35);
    camera.y.nudgeVelocity(d.vy * 0.35);
  }, [camera]);

  const onPointerLeave = useCallback(() => {
    if (bgRef.current) bgRef.current.pointerTarget = 0;
    publishPointer(null, null);
  }, []);

  // A trackpad sends two or more wheel events per frame: they gather here and move the camera once per frame
  // (2026-12-04, Josh: "it should be a little smoother"). Each event still lands exactly: a pinch's anchor is
  // folded in against where the camera will be, not where it was drawn last.
  const wheelFrame = useRef<{ raf: number; x: number; y: number; s: number } | null>(null);
  const flushWheel = useCallback(() => {
    const p = wheelFrame.current;
    if (!p) return;
    if (p.raf) cancelAnimationFrame(p.raf);
    wheelFrame.current = null;
    setView(p.x, p.y, p.s);
  }, [setView]);
  const pendingWheel = useCallback(() => {
    noteHand();
    let p = wheelFrame.current;
    if (!p) {
      p = { raf: 0, x: camera.x.value, y: camera.y.value, s: zoom.value };
      wheelFrame.current = p;
      p.raf = requestAnimationFrame(flushWheel);
    }
    return p;
  }, [camera, zoom, flushWheel]);
  useEffect(() => () => {
    if (wheelFrame.current?.raf) cancelAnimationFrame(wheelFrame.current.raf);
  }, []);

  const pinchAt = useCallback((cx: number, cy: number, ratio: number, dx = 0, dy = 0) => {
    const p = pendingWheel();
    const s = Math.max(leastScale({ w: viewport.width, h: viewport.height }), Math.min(MAX_SCALE, p.s * ratio));
    const k = s / p.s;
    const x = cx - viewport.left;
    const y = cy - viewport.top;
    p.s = s;
    p.x = x - (x - p.x) * k + dx;
    p.y = y - (y - p.y) * k + dy;
  }, [pendingWheel]);

  const onWheel = useCallback(
    (e: WheelEvent, action: "zoom" | "pan") => {
      if (action === "pan") {
        releaseCard();
        const side = e.shiftKey && e.deltaX === 0;
        const k = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1;
        const p = pendingWheel();
        p.x -= (side ? e.deltaY : e.deltaX) * k;
        p.y -= (side ? 0 : e.deltaY) * k;
        return;
      }
      if (smallStep(e)) {
        pinchAt(e.clientX, e.clientY, Math.exp(-e.deltaY * PINCH_RATE));
        return;
      }
      flushWheel();
      noteHand();
      const cx = e.clientX - viewport.left;
      const cy = e.clientY - viewport.top;
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? Math.sign(e.deltaY) * 100 : e.deltaY;
      const oldS = zoom.goal;
      const newS = Math.max(leastScale({ w: viewport.width, h: viewport.height }), Math.min(MAX_SCALE, oldS * Math.exp(-dy * 0.0022)));
      const ratio = newS / oldS;
      zoom.to(newS);
      camera.to(cx - (cx - camera.x.goal) * ratio, cy - (cy - camera.y.goal) * ratio);
    },
    [camera, zoom, pendingWheel, flushWheel, pinchAt],
  );

  // a finger (lib/touch.ts): one moves the paper from anywhere on it, two zoom it about their middle, and a tap is
  // the press it would have been. Each move gathers into the frame's one camera move, as a trackpad's does
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const moves: TouchGridMoves = {
      own: inUse,
      // a tap on a card puts it in use, as ⌘-click does (lib/cardUse.ts); its bar and its buttons are just pressed
      tap: (t) => {
        const id = cardOf(t);
        if (id && !t.closest(".frame-header, .map-header, button, a")) putInUse(id);
        // a tap off every card lets go of the one in use (Shell.tsx), and of its field: the keyboard goes with it
        const f = document.activeElement as HTMLElement | null;
        if (!id && f && f !== document.body && el.contains(f) && !t.closest("button, a, input, textarea, select")) f.blur();
        // a phone remembers the section a finger last chose on each grid, and opens the grid on it next time (snapTo)
        const sec = t.closest<HTMLElement>(".section-card[data-section-id]")?.dataset.sectionId;
        if (sec && getUi().size === "compact") keepSection(activeBoard()?.boardId, sec);
      },
      begin: () => {
        openedBare.current = null;
        releaseCard();
        el.classList.add("panning");
      },
      pan: (dx, dy) => {
        const p = pendingWheel();
        p.x += dx;
        p.y += dy;
      },
      pinch: pinchAt,
      end: (vx, vy) => {
        flushWheel();
        el.classList.remove("panning");
        if (!vx && !vy) return;
        camera.to(camera.x.value + vx / 8, camera.y.value + vy / 8);
        camera.x.nudgeVelocity(vx * 0.35);
        camera.y.nudgeVelocity(vy * 0.35);
      },
    };
    // a hand in front of the camera pulls the paper by the same moves (hands/control.ts)
    setHandMoves(moves);
    const off = installTouchGrid(el, moves);
    return () => {
      setHandMoves(null);
      off();
    };
  }, [camera, pendingWheel, flushWheel, pinchAt]);

  // a right-drag is a pan, not a menu; and the middle button never starts the browser's auto-scroll
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const menu = (e: MouseEvent) => {
      if (performance.now() - menuEaten.current > 400) return;
      menuEaten.current = 0;
      e.preventDefault();
      e.stopPropagation();
    };
    const middle = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };
    el.addEventListener("contextmenu", menu, true);
    el.addEventListener("mousedown", middle);
    return () => {
      el.removeEventListener("contextmenu", menu, true);
      el.removeEventListener("mousedown", middle);
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // No card takes the wheel (lib/cardUse.ts): over an app, a map, a terminal or a list it is the grid's
    // (lib/wheel.ts), and ⌘/Ctrl-wheel always zooms it. Only the card in use (⌘/Ctrl-click, or full screen) has its own wheel.
    // Caught on the way down, so a card's own scroller (xterm, maplibre, a list) never sees it.
    // Ctrl held (or Alt) over a card with more in it than fits scrolls through that card (lib/cardScroll.ts);
    // anywhere else ⌘/Ctrl-wheel zooms.
    // 2026-11-17, Josh ("the VM takes over Ctrl+scroll"): that holds over the card in use too, a terminal or a
    // desktop with the keys included (the desktop's frame hands its ⌘/Ctrl-wheel up: panels/desktopFrame.ts).
    // Only a card full screen keeps it, since the grid isn't there to zoom.
    //
    // 2026-12-04, Josh ("two finger pan gets caught by primitives"): a trackpad's stream of events is one gesture
    // (lib/wheel.ts). The card in use has a stream only if it started over it; a pan that slides the card under
    // the pointer keeps going. While the grid has a stream, the cards on it take no pointer (`.wheeling`), so
    // nothing under the fingers lights, opens its bar, or catches the next event.
    const gesture = newGesture();
    let mode = wheelMode();
    let calm = 0;
    const unmask = () => el.classList.remove("wheeling");
    const mask = () => {
      el.classList.add("wheeling");
      clearTimeout(calm);
      // Let the next click through promptly. The stream keeps its owner beyond the hover mask.
      calm = window.setTimeout(unmask, 48);
    };

    let first: { event: WheelEvent; timer: number } | null = null;
    const finishFirst = (action: "pan" | "zoom") => {
      if (!first) return;
      clearTimeout(first.timer);
      guessGesture(gesture, action);
      if (action === "pan") notePan(gesture, first.event.timeStamp);
      onWheel(first.event, action);
      first = null;
    };
    const keyed = (e: WheelEvent) => e.ctrlKey || e.metaKey;
    const h = (e: WheelEvent) => {
      if (!e.deltaX && !e.deltaY) return;
      if (touchGesture(gesture, e.timeStamp)) {
        mode = wheelMode();
        if (!keyed(e) && !e.altKey && e.target instanceof Element) {
          // a row of people that runs past its frame: the council's seats, and everyone a huddle can ask
          const seats = e.target.closest(".council-row, .meeting-everyone");
          if (e.target.closest(".section-uploads") || (seats && seats.scrollWidth > seats.clientWidth)) gesture.owner = "card";
        }
        if (inUse(e.target) && (!keyed(e) || fullscreenCard())) gesture.owner = "card";
      }
      if (gesture.owner === "card" && (!keyed(e) || fullscreenCard())) return;
      e.preventDefault();
      // The scroll key over a card with more in it than fits scrolls through that card (lib/cardScroll.ts), and over a
      // Flow section with more than it shows, through that section. The scroll key is Ctrl held on the keyboard
      // (2026-12-20, Josh: "ctrl + scroll on an object like a table or note that has overflowing values should
      // scroll that object"; 2026-12-14: "show the affordance for ctrl+scroll if there are items off section"), and
      // Alt as before. At the end of it the wheel is held. A pinch, which also says ctrl but presses no key, still
      // zooms, and so does Ctrl over the paper or a card with nothing to scroll.
      const ctrl = e.ctrlKey && !e.metaKey && ctrlHeld();
      const scrolls = ctrl || (e.altKey && !keyed(e));
      // straight after a pan the cards are still inert, so ask what is under the pointer
      let at: EventTarget | null = e.target;
      if (scrolls && el.classList.contains("wheeling")) {
        el.classList.remove("wheeling");
        at = document.elementFromPoint(e.clientX, e.clientY);
      }
      if (scrolls && (cardWheel(e, noteCardScroll, at) || flowWheel(e, at))) {
        e.stopPropagation();
        return;
      }
      if ((e.target as Element | null)?.closest?.(".frame-body, .panel-body, .map-body-wrap, .hosted-app")) e.stopPropagation();
      if (!e.altKey && !ctrl) mask();
      // ctrl with no key down: the trackpad's own pinch
      const pinching = smallStep(e) && !e.metaKey && !ctrlHeld();
      if (first) {
        // Two different pixel steps a frame apart are a swipe. Replay both, including the fast first step.
        const sameNotch = e.deltaX === 0 && Math.abs(e.deltaY) === Math.abs(first.event.deltaY);
        finishFirst(!pinching && (sameNotch || keyed(e)) ? "zoom" : "pan");
      }
      if (pinching) {
        const ratio = pinchStep(gesture, Math.exp(-e.deltaY * PINCH_RATE), e.timeStamp);
        if (ratio !== 1) pinchAt(e.clientX, e.clientY, ratio);
        return;
      }
      const action = gestureAction(gesture, e, mode);
      if (action === "wait") {
        first = { event: e, timer: window.setTimeout(() => finishFirst("zoom"), NOTCH_WAIT_MS) };
      } else {
        if (action === "pan") notePan(gesture, e.timeStamp);
        onWheel(e, action);
      }
    };

    // Mac WebKit sends cumulative gesture scales. Touchscreens already use installTouchGrid.
    let lastScale = 0;
    const pinch = (event: Event) => {
      if (navigator.maxTouchPoints > 0 || fullscreenCard()) return;
      const e = event as MouseEvent & { scale: number };
      e.preventDefault();
      if (e.type === "gesturestart") {
        lastScale = 1;
        startPinch(gesture);
        return;
      }
      if (e.type === "gestureend") {
        lastScale = 0;
        return;
      }
      if (!lastScale || !(e.scale > 0) || !Number.isFinite(e.scale)) return;
      if (lastScale === 1 && Math.abs(e.scale - 1) < 0.01) return;
      const ratio = pinchStep(gesture, e.scale / lastScale, e.timeStamp);
      lastScale = e.scale;
      mask();
      if (ratio !== 1) pinchAt(e.clientX, e.clientY, ratio);
    };
    const pinches = ["gesturestart", "gesturechange", "gestureend"];
    for (const name of pinches) el.addEventListener(name, pinch, { passive: false, capture: true });
    el.addEventListener("wheel", h, { passive: false, capture: true });
    return () => {
      if (first) clearTimeout(first.timer);
      clearTimeout(calm);
      unmask();
      for (const name of pinches) el.removeEventListener(name, pinch, { capture: true });
      el.removeEventListener("wheel", h, { capture: true });
    };
  }, [onWheel, pinchAt]);

  // the mark on a card with more than fits: "Ctrl + scroll" (lib/scrollHint.ts)
  useEffect(() => (containerRef.current ? installScrollHint(containerRef.current) : undefined), []);

  const getScale = useCallback(() => zoom.value, [zoom]);

  // far out or not, for the tool pill's tools for the place (shell/gridTools.ts): a render only when it crosses
  // (setting the value it already has still runs this component once more before React lets go, so the crossing is
  // told here: a press, which settles the zoom where it was, costs no render)
  const [far, setFar] = useState(() => zoom.goal < FAR_ZOOM);
  const farNow = useRef(far);
  useEffect(
    () =>
      zoom.onChange((v: number) => {
        const next = v < FAR_ZOOM;
        if (next === farNow.current) return;
        farNow.current = next;
        setFar(next);
      }),
    [zoom],
  );

  const zoomAroundCenter = useCallback(
    (factor: number) => {
      const vp = viewportRect();
      if (!vp) return;
      noteHand();
      const cx = vp.w / 2;
      const cy = vp.h / 2;
      const oldS = zoom.goal;
      const newS = Math.max(leastScale(vp), Math.min(MAX_SCALE, oldS * factor));
      const ratio = newS / oldS;
      zoom.to(newS);
      camera.to(cx - (cx - camera.x.goal) * ratio, cy - (cy - camera.y.goal) * ratio);
    },
    [camera, zoom, viewportRect],
  );

  /** zoom by a factor around a viewport point (world point under it stays put) */
  const zoomAt = useCallback(
    (cx: number, cy: number, factor: number) => {
      noteHand();
      const oldS = zoom.goal;
      const newS = Math.max(leastScale(viewportRect()), Math.min(MAX_SCALE, oldS * factor));
      const ratio = newS / oldS;
      zoom.to(newS);
      camera.to(cx - (cx - camera.x.goal) * ratio, cy - (cy - camera.y.goal) * ratio);
    },
    [camera, zoom],
  );

  // ----- double-click zooms in on what's under the pointer -----
  // An item you aren't framed on yet comes up to fill the view; once you're
  // there, the double-click goes through to the item (edit a note, a cell…).
  const onDoubleClickCapture = useCallback(
    (e: React.MouseEvent) => {
      const t = e.target as HTMLElement;
      // a double-click in a gap can land on an add-section + (it's in the gap): that's the paper, not a press
      const onAdd = Boolean(t.closest(".add-btn"));
      if (!onAdd && t.closest("input, textarea, select, button, [contenteditable='true'], .gutter, .port, .side-pane, .hud")) return;
      // a card's name on its bar: the double-click renames it (ObjectFrame onRename). The bar holds the pointer, so
      // the event names the bar: what is under the point says whether it was the name
      if (t.closest(".frame-header") && document.elementFromPoint(e.clientX, e.clientY)?.closest(".frame-title.is-renamable")) return;
      const st = getState();
      const objEl = onAdd ? null : t.closest<HTMLElement>("[data-obj-id]");
      const secEl = onAdd ? null : t.closest<HTMLElement>("[data-section-id]");
      let target: SnapTarget | null = null;
      let rect: Rect | null = null;
      let cap = 1.05;
      // on Rune's canvas the same rule runs on what Rune drew there
      const hit = runeRef.current && t.id === "foundation-rune" ? runeHit(e.clientX, e.clientY) : null;
      const obj = hit ? (hit.object ? getObject(hit.object) : null) : objEl?.dataset.objId ? getObject(objEl.dataset.objId) : null;
      const hitSection = hit && !hit.object && hit.section ? st.sections[hit.section] : null;
      // a Text is written in where it stands: framed, one line would fill the screen (TextView's double-click)
      if (!hit && obj && "line" in obj && obj.line && getUi().role !== "viewer") return;
      // so is a note, by its words (the card says "Double-click to edit"); from too far off to read them, it comes up first
      if (!FLOWFORM && !hit && !t.closest("[data-far]") && t.closest(".frame-body")?.querySelector("[data-rich-note][data-held]")) return;
      if (hitSection) {
        rect = sectionFocusRect(st.grid, hitSection);
        target = { kind: "section", id: hitSection.id };
      } else if (obj) {
        rect = objectWorldRect(obj);
        target = { kind: "object", id: obj.id };
        if ("sourceTableId" in obj) cap = 1;
      } else if (secEl?.dataset.sectionId && st.sections[secEl.dataset.sectionId]) {
        const s = st.sections[secEl.dataset.sectionId];
        rect = sectionFocusRect(st.grid, s);
        target = { kind: "section", id: s.id };
      }
      if (target && rect) {
        const frame = frameOf(rect, cap);
        if (frame && zoom.goal < frame.scale * 0.85) {
          e.stopPropagation();
          e.preventDefault();
          if (target.kind === "object") setActiveObject(target.id);
          else if (target.kind === "section") setActiveSection(target.id);
          requestSnap(target);
        } else if (hit?.object && obj && "text" in obj && getUi().role !== "viewer" && !activeBoard()?.isReadOnly) {
          // A press can still become a drag. Only the framed double-click hands the note to its web editor.
          e.preventDefault();
          e.stopPropagation();
          setActiveObject(hit.object);
          putInUse(hit.object);
        }
        return;
      }
      // the void: step in around the pointer
      const r = containerRef.current?.getBoundingClientRect();
      if (r) zoomAt(e.clientX - r.left, e.clientY - r.top, 2);
    },
    [frameOf, zoom, zoomAt, runeHit],
  );

  // ----- the floor pushes the view aside -----
  // when a pane opens (or a session or search does), what you were looking at
  // slides over to stay in the middle of the paper that's left
  const lastInsets = useRef(insets);
  useEffect(() => {
    const prev = lastInsets.current;
    lastInsets.current = insets;
    const dx = (insets.left - prev.left - (insets.right - prev.right)) / 2;
    const dy = (insets.top - prev.top - (insets.bottom - prev.bottom)) / 2;
    if (dx || dy) camera.to(camera.x.goal + dx, camera.y.goal + dy);
  }, [insets.left, insets.right, insets.top, insets.bottom, camera]); // eslint-disable-line react-hooks/exhaustive-deps

  // ----- render -----
  const size = gridSize(state.grid);
  const xo = trackOffsets(state.grid.cols);
  const yo = trackOffsets(state.grid.rows);
  const sections = Object.values(state.sections);
  // how far the sections stand in from their tracks (the grid's room): the grab areas and the empty cells keep it too
  const inset = sectionInset(state.grid);

  return (
    <div
      ref={containerRef}
      className={`grid-viewport ctx-${state.focusLevel}${rune ? " is-rune" : ""}`}
      data-waiting={waitingFor || undefined}
      onPointerDown={onPointerDown}
      onPointerDownCapture={(e) => {
        // Space held, or the middle or right button: the grid takes the pointer before any card can
        // except ⌃/⌘ on a section line (with Space or without): that picks lines (GridGutters)
        const onLine = (e.ctrlKey || e.metaKey) && (e.target as HTMLElement).closest(".gutter-knob");
        if (!onLine && (spaceHeld.current || e.button === 1 || e.button === 2)) {
          // (Rune hears a right press on its canvas all the same: its sections answer a right-click themselves)
          const runes = runeRef.current && e.button === 2 && (e.target as HTMLElement).id === "foundation-rune";
          if (!runes) e.stopPropagation();
          onPointerDown(e);
        }
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
      onDoubleClickCapture={onDoubleClickCapture}
    >
      {/* the cards live above the paper but under the floor: masked out where the floor is.
          The floor's edges are set (and transition) on the mask alone: on the viewport, every card under
          it restyled on each frame of a pane opening */}
      {rune && <RuneSurface />}
      {waitingFor && <Loading size="page" paper>{`Opening ${boardName ?? "the grid"}`}</Loading>}
      <div className="world-mask" style={{ "--floor-t": `${maskTop}px`, "--floor-r": `${maskRight}px`, "--floor-b": `${insets.bottom}px` } as CSSProperties}>
      <div ref={worldRef} className={"world" + (state.expandedSection && state.sections[state.expandedSection] ? " has-expanded" : "")}>
        {/* Rune draws the grid, its cells and sections on its own canvas; here the web renderer does */}
        {!rune && (<>
        {/* ----- grid chrome: track lines + spreadsheet labels ----- */}
        <div className="grid-frame" style={{ width: size.w, height: size.h }} />
        {/* track lines only where they divide sections — never across a merged one */}
        {gutterRuns(state.grid, sections)
          .filter((g) => !g.interior)
          .map((g) =>
            g.axis === "col" ? (
              <div key={`l${g.axis}${g.index}:${g.from}`} className="grid-line-v" style={{ left: xo[g.index + 1], top: yo[g.from], height: yo[g.to + 1] - yo[g.from] }} />
            ) : (
              <div key={`l${g.axis}${g.index}:${g.from}`} className="grid-line-h" style={{ top: yo[g.index + 1], left: xo[g.from], width: xo[g.to + 1] - xo[g.from] }} />
            ),
          )}
        {state.grid.cols.map((w, i) => (
          <div key={`hc${i}`} className="track-label track-label-col" style={{ left: xo[i], width: w }}>
            {colName(i)}
          </div>
        ))}
        {state.grid.rows.map((h, i) => (
          <div key={`hr${i}`} className="track-label track-label-row" style={{ top: yo[i], height: h }}>
            {i + 1}
          </div>
        ))}

        {/* empty grid cells — dashed targets you can fill or drop onto */}
        {emptyCells().map(({ c, r }) => {
          const rect = gridCellRect(state.grid, c, r);
          return (
            <div
              key={`empty${c},${r}`}
              className="empty-cell"
              style={{
                left: rect.x + inset,
                top: rect.y + inset,
                width: rect.w - inset * 2,
                height: rect.h - inset * 2,
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openContextMenu(e.clientX, e.clientY, [
                  {
                    icon: "+",
                    label: `Create section at ${colName(c)}${r + 1}`,
                    action: () => createSectionAt(c, r),
                  },
                  {
                    icon: "✦",
                    label: "Create it and ask an agent to build it…",
                    agent: true,
                    action: () => {
                      createSectionAt(c, r);
                      // the section just made is the one in use
                      const id = getState().activeSectionId;
                      if (id) openSectionAgents(id, true);
                    },
                  },
                ], { kind: "Empty cell", name: `${colName(c)}${r + 1}`, el: e.currentTarget });
              }}
            >
              <span className="empty-cell-label">
                {colName(c)}
                {r + 1}
              </span>
              <motion.button
                className="empty-cell-add"
                whileHover={{ scale: 1.12 }}
                whileTap={{ scale: 0.85 }}
                transition={{ type: "spring", stiffness: 480, damping: 24 }}
                title="Create a section here"
                onClick={() => createSectionAt(c, r)}
              >
                + Section
              </motion.button>
            </div>
          );
        })}

        {/* highlight while a section is dragged toward a cell */}
        {state.sectionDragTarget?.edge &&
          (() => {
            const e = state.sectionDragTarget.edge;
            const band = 120;
            const rect =
              e === "left" ? { x: -band - 12, y: 0, w: band, h: size.h }
              : e === "right" ? { x: size.w + 12, y: 0, w: band, h: size.h }
              : e === "top" ? { x: 0, y: -band - 12, w: size.w, h: band }
              : { x: 0, y: size.h + 12, w: size.w, h: band };
            return (
              <div className="cell-drop-highlight is-edge" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}>
                <span>{state.sectionDragTarget.label ?? `Append along the ${e} of the board`}</span>
              </div>
            );
          })()}
        {state.sectionDragTarget && !state.sectionDragTarget.edge &&
          (() => {
            const { c, r } = state.sectionDragTarget;
            const rect = gridCellRect(state.grid, c, r);
            return (
              <div
                className="cell-drop-highlight"
                style={{ left: rect.x + 6, top: rect.y + 6, width: rect.w - 12, height: rect.h - 12 }}
              >
                {state.sectionDragTarget.label && <span>{state.sectionDragTarget.label}</span>}
              </div>
            );
          })()}

        {sections.map((s) => (
          <SectionView
            key={s.id}
            section={s}
            grid={state.grid}
            active={state.activeSectionId === s.id}
            canRemove={sections.length > 1}
            getScale={getScale}
            zoomSpring={zoom}
          />
        ))}

        {/* the section lines: grab areas, the whole line lit while it's used, lines picked to move together */}
        <GridGutters grid={state.grid} sections={sections} xo={xo} yo={yo} inset={inset} zoom={zoom} onPan={panBy} />

        </>)}
        {rune && (
          <RuneIslands
            sections={sections}
            grid={state.grid}
            activeSectionId={state.activeSectionId}
            engaged={ui.engaged}
            readOnly={ui.role === "viewer" || !!activeBoard()?.isReadOnly}
            getScale={getScale}
            zoomSpring={zoom}
          />
        )}

        <WireLayers />
        {/* what agents did: this window follows the grid's marks (the cards draw them), and one run's path */}
        <TrailLayer />
        <PeerCursors />
        <MeetingPortals />
        <CrewCursors />
        {/* while a build is watched: who was at work, on the card they were working on */}
        <BuildMarks />
      </div>
      </div>

      {/* an agent brought you somewhere (or asks to): Back / Go */}
      <div className="crew-guide-slot" style={{ left: insets.left, right: insets.right, top: insets.top }}>
        <LevelBar boardName={boardName} />
        <CrewGuide />
        <CrewFollow />
        <ScreenLead />
      </div>

      {/* the bottom bar, in three places (2026-12-10, Josh: "the bottom bar that floats can be contextually relevant to the
          grid"; shell/GridToolbar.tsx): search bottom left, the tool pill in the middle, talk, the menu of the rest and the
          council bottom right; search opens out of the middle, over the grid faded. Its room is the open paper less the grid's council when it stands at the right */}
      <SearchShade />
      <div className="hud-room" data-with-council={councilBoard || undefined} style={{
        left: insets.left,
        right: insets.right + (councilBoard ? ui.councilW : 0),
        bottom: insets.bottom,
        "--hud-top": `${insets.top}px`,
        "--hud-bottom": `${insets.bottom}px`,
        "--council-clearance": `${councilBoard && !ui.councilW ? Math.max(0, ui.councilH - 60) : 0}px`,
        "--hud-rise": "var(--council-clearance)",
      } as CSSProperties}>
      {/* sections picked together with Shift: merge or split them (PickedSections.tsx) */}
      <PickedSections />
      <motion.div
        className="hud"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 210, damping: 22, delay: 0.05 }}
        data-hud
      >
        <div className="hud-left">
          <HudSearch />
          <RuneMark />
        </div>
        <div className="tool-dock">
          <ToolPill far={far} zoomTo100={() => zoomAroundCenter(1 / zoom.goal)} />
          <HuddleTray docked />
        </div>
        <HudRight zoomNow={() => zoom.goal} zoomTo100={() => zoomAroundCenter(1 / zoom.goal)} />
        <SearchStage />
      </motion.div>
      </div>
    </div>
  );
}
