import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getUi } from "../state/ui";
import { CONTENT_PAD, MINI_HEADER, cardPlace, dropInFlow, effectivePos, flowIndexAt, getObject, getState, liveObjPos, requestSnap, sectionById, setActiveObject, setFlowCarry, setObjectFloat, setObjectFolded, setObjectPlace, setObjectSide } from "../state/store";
import { openNeuron } from "../neuron/open";
import { NeuronGlyph } from "../neuron/NeuronGlyph";
import { dockClear, dockDrop, dockHover } from "../lib/dockGuide";
import { CARD_REMOVE } from "./cardMenu";
import { openContextMenu } from "./ContextMenu";
import type { MenuItem } from "./menuLayout";
import { Spring2D, presets } from "../physics/spring";
import { countRender } from "../state/renders";
import { LIFT, MAX_LEAN, startCarry, type Carry } from "../lib/carry";
import { FullscreenBar, FullscreenButton, useFullscreenCard } from "./Fullscreen";
import { CardTrail } from "../shell/TrailMarks";

/**
 * Shared card frame for the lightweight primitives (notes, images, videos,
 * panels): spring drag (auto-floats when grabbed), pin/dock toggle, resize
 * handle, remove button, springy entrance.
 *
 * Cards rest clean — no menu bar. Their chrome is called by the pointer:
 * `bar` (default) slides the card's bar out above its top edge on hover;
 * `icons` (images, video) shows a few round buttons in the card's top-right
 * corner, full screen last (2026-11-24, Josh: "The expansion icon should be in
 * the top right of the card"). There's no ✕ on them: an image or a video goes
 * from its right-click menu, or with Delete while it's selected, and ⌘Z brings
 * it back (lib/gridUndo.ts).
 *
 * What a left press picks up (2026-11-17, Josh: "left mouse is always grabs,
 * where it really should only grab on the grid, or a top handle of a section
 * or a menu"): a card moves by its bar and by nothing else; a press on its
 * body is the body's own (a button, a link, a caret, a selection). An image or
 * a video has nothing of its own to press, so it is picked up anywhere on it
 * (2026-11-24, Josh: "Image cards and media cards need to be grabbable and
 * movable around the grid"); a tap on a video, without moving, still plays or
 * pauses it.
 *
 * Nothing in a card moves for its chrome (DESIGN §5 "Card chrome"; 2026-11-25,
 * Josh: "should actually animate up, not moving the text down, keep it
 * steady"; 2026-12-05: "It should not push down the cad, when rolling over"):
 * the bar slides up out of the card's top edge, its `tray` (a file's details
 * and what can be done with it) slides down out of its foot, and a note's
 * formatting does the same while it is written in (RichText.tsx). Each slides
 * on --dur-quick with no fade, and goes back the same way after a 140 ms
 * linger. The card is lifted over its neighbours while either shows
 * (`bar-linger` holds it through the slide back), and one selection ring
 * (`.frame-card::after`) goes round the card and whatever is out, on the same
 * clock.
 */
/** which edge or corner is pulled: east, south, west, and the two bottom corners */
type ResizeDir = "e" | "s" | "w" | "sw" | "se";
/** a press that is the bar's, the tray's or a resize edge's own, not the card's face (a `grabBody` card) */
const offBody = (e: React.PointerEvent) => !!(e.target as Element).closest?.(".frame-header, .frame-tray, .frame-edge, .map-resize");

interface Props {
  id: string;
  title: string;
  pos: { x: number; y: number };
  width: number;
  float: boolean;
  isActive?: boolean;
  getScale(): number;
  onMove(x: number, y: number): void;
  onResize?(dw: number, dh: number): void;
  onRemove(): void;
  headerExtras?: ReactNode;
  /**
   * The card's own items for a ⋯ on its bar (2026-12-10, Josh: "frame it and neuron view and markdown I think can be
   * put into a dropdown menu, as well as doc, let's keep the header as simple and essential on notes as possible").
   * Given, the bar is its name, its `headerExtras`, full screen, ⋯ and ✕: the ⋯ menu holds these, then Neuron view, and
   * Grid or Free float.
   */
  barMenu?: () => MenuItem[];
  children: ReactNode;
  bodyClass?: string;
  /** extra class on the card (e.g. panel kind) */
  cardClass?: string;
  /** data-* attributes on the anchor (panels: data-panel-id for drag-to-connect) */
  data?: Record<string, string>;
  /** rendered outside the clipped body, positioned against the card (ports) */
  overlay?: ReactNode;
  /** how the card's chrome appears on hover (see above) */
  chrome?: "bar" | "icons";
  /** for `icons` chrome: the buttons in its top-right corner (full screen is added last) */
  icons?: ReactNode;
  /** a `bar` card that is also picked up anywhere on its body, as an `icons` card is (a picture: MediaView.tsx) */
  grabBody?: boolean;
  /** parts of the card that pick the whole card up, by selector (a pile's showing edges: MediaView.tsx) */
  grabAt?: string;
  /** for `icons` chrome: a click on the card's body (a video plays or pauses) */
  onTap?(): void;
  /** a double-click on a card picked up anywhere (it holds the press, so the double-click lands on the card itself) */
  onOpen?(): void;
  /** what its full screen button says it opens ("See the picture"); Full screen when not given */
  fullLabel?: string;
  /** full screen: an address to open in a tab from its bar */
  openUrl?: string;
  /** removing it loses something a person paid for or made: ✕ asks first, saying this (deletes need confirm) */
  confirmRemove?: { name: string; note: string };
  /** what slides out under the card's foot on hover (a file's details and actions, a picture's fit, crop and stack; see above) */
  tray?: ReactNode;
  /** dropped onto another card's face, it goes into that card (a picture onto a picture: a stack; MediaView.tsx) */
  dropOnto?: DropOnto;
  /** its name can be changed on its bar: a double-click on the name turns it into a field (Enter keeps, Esc drops) */
  onRename?(name: string): void;
}

/**
 * A card that can be let go onto another card's face (a picture onto a picture). While it is held, `hover` says
 * whether the pointer is over a card that takes it (and lights that card); `drop` puts it in, true when it went.
 */
export interface DropOnto {
  hover(clientX: number, clientY: number, self: HTMLElement): boolean;
  drop(): boolean;
  clear(): void;
}

/** how long a risen bar's lift outlasts the pointer: its 140 ms linger and its fade (App.css) */
const RISE_LINGER = 340;

export function ObjectFrame({
  id,
  title,
  pos,
  width,
  float,
  isActive,
  getScale,
  onMove,
  onResize,
  onRemove,
  headerExtras,
  barMenu,
  children,
  bodyClass,
  cardClass,
  data,
  overlay,
  chrome = "bar",
  icons,
  grabBody,
  grabAt,
  onTap,
  onOpen,
  openUrl,
  fullLabel,
  confirmRemove,
  tray,
  dropOnto,
  onRename,
}: Props) {
  const [renaming, setRenaming] = useState(false);
  const renameDropped = useRef(false);
  const titleRef = useRef<HTMLSpanElement>(null);
  countRender("ObjectFrame");
  const fullscreen = useFullscreenCard() === id;
  const rootRef = useRef<HTMLDivElement>(null);
  const rise = chrome === "bar";
  // a picture has no bar, but its tray slides out all the same: it lifts and lingers as a bar does
  const lifts = rise || !!tray;
  const dropRef = useRef(dropOnto);
  dropRef.current = dropOnto;

  // its chrome slides back a moment after the pointer leaves: the card stays lifted (over its neighbours, its
  // section's header) until it has gone, so it doesn't drop under them mid-slide
  const lingerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(lingerRef.current), []);
  const linger = (on: boolean) => {
    const el = rootRef.current;
    if (!lifts || !el) return;
    window.clearTimeout(lingerRef.current);
    if (on) el.classList.add("bar-linger");
    else lingerRef.current = window.setTimeout(() => el.classList.remove("bar-linger"), RISE_LINGER);
  };

  // ----- remove: a card that would lose something asks first -----
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setConfirming(false);
    };
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".frame-confirm")) setConfirming(false);
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", away, true);
    };
  }, [confirming]);
  const askRemove = () => (confirmRemove ? setConfirming(true) : onRemove());
  // the card menu's Remove comes through here, so a card that asks first still asks
  const askRef = useRef(askRemove);
  askRef.current = askRemove;
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; handled: boolean }>).detail;
      if (d.id !== id) return;
      d.handled = true;
      askRef.current();
    };
    window.addEventListener(CARD_REMOVE, on);
    return () => window.removeEventListener(CARD_REMOVE, on);
  }, [id]);
  // minimized (the card menu): its bar alone, always showing; the body is kept, not drawn
  const folded = chrome === "bar" && !!getObject(id)?.folded;

  const spring = useMemo(
    () => new Spring2D(pos.x, pos.y, presets.drag),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  );

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const apply = (x: number, y: number) => {
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      liveObjPos.set(id, { x, y });
    };
    apply(spring.x.value, spring.y.value);
    const unsub = spring.onChange(apply);
    return () => {
      unsub();
      liveObjPos.delete(id);
    };
  }, [spring, id]);

  useEffect(() => {
    if (!dragRef.current.active) spring.to(pos.x, pos.y);
  }, [pos.x, pos.y, spring]);

  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0, lastX: 0, lastT: 0, lean: 0, carry: null as Carry | null, dragged: false, fromFlow: false });

  /** the held card lifts and leans into its motion: a little physicality, not a ton (DESIGN.md §6: lean ≤ 2.5°) */
  const setLean = (deg: number, lifted: boolean) => {
    const card = rootRef.current?.querySelector<HTMLElement>(".frame-card");
    if (!card) return;
    card.style.rotate = `${deg.toFixed(2)}deg`;
    card.style.scale = lifted ? String(LIFT) : "";
  };

  const onHeaderDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      // full screen, nothing moves; a viewer's card stays where it is
      if (fullscreen || (chrome === "icons" && getUi().role === "viewer")) return;
      // a button, and the row of them (a near miss between two isn't a grab)
      if ((e.target as HTMLElement).closest("button, input, select, a, .header-actions")) return;
      e.stopPropagation();
      setActiveObject(id);
      const d = dragRef.current;
      d.moved = false;
      d.dragged = false;
      d.active = true;
      d.startX = e.clientX;
      d.startY = e.clientY;
      d.origX = spring.x.goal;
      d.origY = spring.y.goal;
      d.lastX = e.clientX;
      d.lastT = performance.now();
      d.lean = 0;
      rootRef.current?.classList.add("dragging");
      setLean(0, true);
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch { /* synthetic */ }
    },
    [spring, id, float, fullscreen, chrome],
  );

  const onHeaderMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d.active) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return; // still a tap
        d.moved = true;
        const was = getObject(id);
        // in an organized section a card in the flow stays in it while carried: the others make room where it would
        // land, and it lands there (2026-12-12, Josh: "I don't see a ghost of the place where the object will land or
        // the flow system"). Anywhere else, grabbing it floats it, as before
        const sec = was ? sectionById(was.sectionId) : undefined;
        d.fromFlow = !!was && !float && !was.side && !was.pinned && !!sec && !sec.free && sec.host !== id && getUi().role !== "viewer";
        if (was?.side && !was.float) {
          // off a side it is drawn at its own place and scale again: it starts from where it stood
          const p = effectivePos(was);
          d.origX = p.x;
          d.origY = p.y;
          spring.set(p.x, p.y);
        }
        if (!float && !d.fromFlow) setObjectFloat(id, true); // grabbing undocks it from its side
        const anchor = rootRef.current;
        const card = anchor?.querySelector<HTMLElement>(".frame-card");
        // out of its section, it lifts out and can land in another (lib/carry.ts)
        if (anchor && card) d.carry = startCarry(id, anchor, card, e.clientX, e.clientY);
      }
      if (d.carry?.move(e.clientX, e.clientY)) {
        dropRef.current?.clear();
        if (d.fromFlow) setFlowCarry(id, null);
        return dockClear();
      }
      // over the face of a card that takes it (a picture onto a picture), it goes into that card, not to a dock
      if (rootRef.current && dropRef.current?.hover(e.clientX, e.clientY, rootRef.current)) {
        dockClear();
        if (d.fromFlow) setFlowCarry(id, null);
      }
      // where it can dock in its section, lit as the pointer nears one (lib/dockGuide.ts); in the flow, the place
      // under the pointer, which the others make room for
      else if (dockHover(id, e.clientX, e.clientY, rootRef.current) || !d.fromFlow) {
        if (d.fromFlow) setFlowCarry(id, null);
      } else flowHover(id, e.clientX, e.clientY, rootRef.current);
      const s = getScale();
      spring.to(
        Math.max(0, d.origX + (e.clientX - d.startX) / s),
        Math.max(0, d.origY + (e.clientY - d.startY) / s),
      );
      const now = performance.now();
      const vx = (e.clientX - d.lastX) / Math.max(1, now - d.lastT); // px/ms
      d.lastX = e.clientX;
      d.lastT = now;
      d.lean = d.lean * 0.8 + Math.max(-MAX_LEAN, Math.min(MAX_LEAN, vx * 2)) * 0.2;
      setLean(d.lean, true);
    },
    [spring, getScale, float, id],
  );

  const onHeaderUp = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    rootRef.current?.classList.remove("dragging");
    setLean(0, false);
    const carry = d.carry;
    d.carry = null;
    // where it was carried to in its flow (if it was), and the flow stops making room
    const flowTo = d.fromFlow && getState().flowCarry?.id === id ? getState().flowCarry!.index : null;
    if (d.fromFlow) setFlowCarry(id, null);
    // let go over a card that takes it: it went into that card, and its own goes (MediaView: a stack)
    if (d.moved && e.type !== "pointercancel" && dropRef.current?.drop()) {
      dockClear();
      carry?.cancel();
      return;
    }
    dropRef.current?.clear();
    const zone = e.type === "pointercancel" ? (dockClear(), null) : dockDrop();
    if (carry && (e.type === "pointercancel" ? (carry.cancel(), false) : carry.end(e.clientX, e.clientY))) {
      // it went somewhere else (or flew back): it rests where it was picked up
      spring.set(d.origX, d.origY);
      return;
    }
    if (d.moved && zone) {
      // let go over a place to dock: a side of the section, or the flow
      d.dragged = true;
      setObjectSide(id, zone);
      // it settles into the place it was given: its slot's corner at a side, its place in the flow otherwise
      const now = getObject(id);
      const rest = now && !(now.side && !now.float) ? effectivePos(now) : { x: 0, y: 0 };
      spring.to(rest.x, rest.y);
      return;
    }
    if (d.moved && d.fromFlow) {
      // into the flow, at the place it was carried to (or back to its own); it glides into its slot
      d.dragged = true;
      if (flowTo !== null && e.type !== "pointercancel") dropInFlow(id, flowTo);
      const now = getObject(id);
      const rest = now ? effectivePos(now) : { x: d.origX, y: d.origY };
      spring.to(rest.x, rest.y);
      return;
    }
    if (d.moved) {
      // the click that ends a drag isn't a tap on the card (a video doesn't play because it was moved)
      d.dragged = true;
      onMove(spring.x.goal, spring.y.goal);
    }
  }, [spring, onMove, id]);

  // ----- resize -----
  // by its corner and by its edges (2026-11-26, Josh: "Most of the edges of notes and other panels should be
  // re-sizable"): right, bottom, and, floating, left (the card's left side moves with the edge). The top is its bar.
  const resizeRef = useRef({ active: false, startX: 0, startY: 0, dir: "se" as ResizeDir });
  const onResizeDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const d = resizeRef.current;
    d.active = true;
    d.dir = ((e.currentTarget as HTMLElement).dataset.dir as ResizeDir | undefined) ?? "se";
    d.startX = e.clientX;
    d.startY = e.clientY;
    rootRef.current?.classList.add("is-resizing");
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch { /* synthetic */ }
  }, []);
  const onResizeMove = useCallback(
    (e: React.PointerEvent) => {
      const d = resizeRef.current;
      if (!d.active || !onResize) return;
      const s = getScale();
      const dx = (e.clientX - d.startX) / s;
      const dy = (e.clientY - d.startY) / s;
      const dw = d.dir.includes("e") ? dx : d.dir.includes("w") ? -dx : 0;
      const dh = d.dir.includes("s") ? dy : 0;
      if (dw || dh) onResize(dw, dh);
      d.startX = e.clientX;
      d.startY = e.clientY;
    },
    [onResize, getScale],
  );
  const onResizeUp = useCallback(() => {
    const d = resizeRef.current;
    if (!d.active) return;
    d.active = false;
    rootRef.current?.classList.remove("is-resizing");
    // the left edge moved the card: where it now stands is kept
    if (d.dir.includes("w")) onMove(spring.x.goal, spring.y.goal);
  }, [onMove, spring]);
  // pulling the left edge: the card grows by what the store allowed (its own limits), and its left side follows
  const lastWidth = useRef(width);
  useLayoutEffect(() => {
    const grew = width - lastWidth.current;
    lastWidth.current = width;
    const d = resizeRef.current;
    if (grew && d.active && d.dir.includes("w")) spring.set(spring.x.goal - grew, spring.y.goal);
  }, [width, spring]);
  const resizeHandlers = {
    // pulling an edge isn't leaving the words: a note being written stays written in, its toolbar where it was
    // (2026-12-04, Josh: "It's hard to resize things on the mac while creating them, especially on notes")
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onPointerDown: onResizeDown,
    onPointerMove: onResizeMove,
    onPointerUp: onResizeUp,
    onPointerCancel: onResizeUp,
  };

  const dragHandlers = {
    onPointerDown: onHeaderDown,
    onPointerMove: onHeaderMove,
    onPointerUp: onHeaderUp,
    onPointerCancel: onHeaderUp,
  };

  return (
    <div
      ref={rootRef}
      className={`frame-anchor chrome-${chrome}${rise ? " bar-rise" : ""}${tray && !folded ? " has-tray" : ""}${confirming ? " is-confirming" : ""}${folded ? " is-folded" : ""}`}
      style={{ width }}
      // how small this card is drawn right now (the grid's zoom times its section's fit), for the ✕'s press area (App.css)
      onPointerEnter={(e) => {
        const el = e.currentTarget;
        if (el.offsetWidth) el.style.setProperty("--view-scale", (el.getBoundingClientRect().width / el.offsetWidth).toFixed(3));
        linger(true);
      }}
      onPointerLeave={lifts ? () => linger(false) : undefined}
      onFocus={lifts ? () => linger(true) : undefined}
      onBlur={lifts ? () => linger(false) : undefined}
      {...Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]))}
    >
      <motion.div
        className={"frame-card fs-able" + (isActive ? " ctx-active" : "") + (cardClass ? ` ${cardClass}` : "")}
        initial={{ scale: 0.94, opacity: 0, y: 8 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
        onPointerDown={(e) => {
          setActiveObject(id);
          // an image or a video is picked up anywhere on it (the corner's buttons and the resize corner excepted);
          // a picture with a bar too, by its face (its bar holds its own press)
          if (chrome === "icons" || (grabBody && !offBody(e)) || (grabAt && (e.target as Element).closest?.(grabAt))) onHeaderDown(e);
        }}
        {...(chrome === "icons"
          ? { onPointerMove: onHeaderMove, onPointerUp: onHeaderUp, onPointerCancel: onHeaderUp }
          : grabBody || grabAt
            ? { onPointerMove: (e: React.PointerEvent) => offBody(e) || onHeaderMove(e), onPointerUp: (e: React.PointerEvent) => offBody(e) || onHeaderUp(e), onPointerCancel: (e: React.PointerEvent) => offBody(e) || onHeaderUp(e) }
            : {})}
        // a tap (a press let go where it was) on a video plays or pauses it; a click is on the card, which holds the press
        onClick={
          chrome === "icons" && onTap
            ? (e) => {
                if ((e.target as Element).closest("button, .map-resize, .frame-edge, .fs-bar")) return;
                if (dragRef.current.dragged) dragRef.current.dragged = false;
                else onTap();
              }
            : undefined
        }
        onDoubleClick={
          onOpen
            ? (e) => {
                if ((e.target as Element).closest("button, .frame-edge, .fs-bar") || dragRef.current.dragged) return;
                e.stopPropagation();
                onOpen();
              }
            : undefined
        }
      >
        {fullscreen ? <FullscreenBar id={id} title={title} url={openUrl} /> : <CardTrail id={id} />}
        {chrome === "bar" && (
          <div
            className="frame-header"
            style={rise ? undefined : { height: MINI_HEADER - 4 }}
            {...dragHandlers}
            // a press on the bar is the bar's (it holds the pointer to drag by), so the double-click on the name arrives here
            onDoubleClick={
              onRename
                ? (e) => {
                    const r = titleRef.current?.getBoundingClientRect();
                    if (!r || e.clientX < r.left - 4 || e.clientX > r.right + 4 || e.clientY < r.top - 6 || e.clientY > r.bottom + 6) return;
                    e.stopPropagation();
                    renameDropped.current = false;
                    setRenaming(true);
                  }
                : undefined
            }
          >
            <div className="grip mini">
              <span />
              <span />
            </div>
            {renaming && onRename ? (
              <input
                className="frame-title frame-rename"
                aria-label={`Rename ${title}`}
                defaultValue={title}
                autoFocus
                spellCheck={false}
                maxLength={120}
                onFocus={(e) => e.target.select()}
                onPointerDown={(e) => e.stopPropagation()}
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  setRenaming(false);
                  if (!renameDropped.current && next && next !== title) onRename(next);
                }}
                onKeyDown={(e) => {
                  // the grid's own keys (and the card's) stay out of a name being typed
                  e.stopPropagation();
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  else if (e.key === "Escape") {
                    renameDropped.current = true;
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                data-card-rename
              />
            ) : (
              <span ref={titleRef} className={"frame-title" + (onRename ? " is-renamable" : "")} data-tip={onRename ? "Double-click to rename" : undefined}>
                {title}
              </span>
            )}
            <div className="header-actions">
              {!folded && headerExtras}
              {!folded && !barMenu && (
                // what's about the card itself, on its bar (DESIGN §5 Card chrome rule 9; until 2026-12-06 in the
                // right-click in a note's words, plan note-format-menu): the camera on it, and what flows in and out
                <>
                  <button type="button" className="icon-btn frame-it-btn" data-tip="Frame it" aria-label="Frame it" onClick={() => requestSnap({ kind: "object", id })}>
                    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                      <path d="M1.8 4.6V2.4c0-.3.3-.6.6-.6h2.2M9.4 1.8h2.2c.3 0 .6.3.6.6v2.2M12.2 9.4v2.2c0 .3-.3.6-.6.6H9.4M4.6 12.2H2.4c-.3 0-.6-.3-.6-.6V9.4" />
                      <circle cx="7" cy="7" r="1.6" />
                    </svg>
                  </button>
                  <button type="button" className="icon-btn neuron-btn" data-tip="Neuron view: what flows in and out" aria-label="Neuron view" onClick={() => openNeuron({ kind: "card", id })}>
                    <NeuronGlyph size={14} />
                  </button>
                </>
              )}
              {folded ? (
                <button type="button" className="icon-btn" data-tip="Restore" aria-label="Restore" onClick={() => setObjectFolded(id, false)} data-card-restore>
                  ▢
                </button>
              ) : (
                <FullscreenButton id={id} says={fullLabel} />
              )}
              {!folded && barMenu && (
                <button
                  type="button"
                  className="icon-btn frame-more"
                  aria-label="More"
                  aria-haspopup="menu"
                  data-tip="More"
                  data-card-more
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    const o = getObject(id);
                    const lies = o ? cardPlace(o) : null;
                    openContextMenu(r.left, r.bottom + 6, [
                      ...barMenu(),
                      { divider: true },
                      { icon: "⌬", label: "Neuron view", action: () => openNeuron({ kind: "card", id }) },
                      // where it lies (store.setObjectPlace): in the grid's flow, or free over the other cards
                      ...(o && !o.pinned
                        ? [
                            { divider: true as const },
                            { row: "lies", icon: "⌗", label: "Grid", short: "Grid", hint: "In the section's flow: the others make room for it", on: lies === "grid", action: () => setObjectPlace(id, "grid") },
                            { row: "lies", icon: "✥", label: "Free float", short: "Free float", hint: "Over the other cards, where you put it: nothing moves for it", on: lies === "float", action: () => setObjectPlace(id, "float") },
                          ]
                        : []),
                    ]);
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden fill="currentColor">
                    <circle cx="3.5" cy="8" r="1.3" />
                    <circle cx="8" cy="8" r="1.3" />
                    <circle cx="12.5" cy="8" r="1.3" />
                  </svg>
                </button>
              )}
              {!barMenu && <button
                type="button"
                className={"icon-btn float-btn" + (float ? " floating" : "")}
                data-tip={float ? "Dock into the section" : "Float freely"}
                aria-label={float ? "Dock into the section" : "Float freely"}
                onClick={() => setObjectFloat(id, !float)}
              >
                {float ? "✥" : "⌗"}
              </button>}
              <button type="button" className="icon-btn is-remove" data-tip={confirmRemove ? "Remove…" : "Remove"} aria-label="Remove" onClick={askRemove}>
                ✕
              </button>
            </div>
          </div>
        )}
        <AnimatePresence>
          {confirming && confirmRemove && (
            <motion.div
              className="confirm-pop frame-confirm"
              role="alertdialog"
              aria-label={`Remove ${confirmRemove.name}?`}
              initial={{ opacity: 0, y: -10, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 400, damping: 26 }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span>
                Remove <b>{confirmRemove.name}</b>? {confirmRemove.note}
              </span>
              <span className="frame-confirm-acts">
                <motion.button
                  className="confirm-btn danger"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => {
                    setConfirming(false);
                    onRemove();
                  }}
                >
                  Remove
                </motion.button>
                <motion.button className="confirm-btn" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.92 }} onClick={() => setConfirming(false)}>
                  Keep
                </motion.button>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
        {/* minimized: the content stays mounted (a page keeps its place, a terminal its shell), just not shown */}
        <div className={"frame-body " + (bodyClass ?? "")} hidden={folded}>
          {children}
        </div>
        {chrome === "icons" && !fullscreen && (
          // no bar: its few buttons wait in the top-right corner, full screen last, while the pointer is on it
          <div className="frame-corner">
            {icons}
            <FullscreenButton id={id} round />
          </div>
        )}
        {tray && !folded && !fullscreen && <div className="frame-tray">{tray}</div>}
        {!folded && overlay}
        {onResize && !folded && !fullscreen && (
          <>
            <div className="frame-edge is-e" data-dir="e" aria-hidden {...resizeHandlers} />
            <div className="frame-edge is-s" data-dir="s" aria-hidden {...resizeHandlers} />
            {float && <div className="frame-edge is-w" data-dir="w" aria-hidden {...resizeHandlers} />}
            {float && <div className="frame-edge is-sw" data-dir="sw" aria-hidden {...resizeHandlers} />}
            <div className="map-resize" data-dir="se" {...resizeHandlers} data-tip="Resize" />
          </>
        )}
      </motion.div>
    </div>
  );
}

/** a card carried in its organized section: the place in the flow under the pointer (store.flowIndexAt) */
function flowHover(id: string, clientX: number, clientY: number, anchor: HTMLElement | null) {
  const content = anchor?.closest<HTMLElement>(".section-content");
  if (!anchor || !content) return setFlowCarry(id, null);
  const k = anchor.offsetWidth ? anchor.getBoundingClientRect().width / anchor.offsetWidth : 1;
  const r = content.getBoundingClientRect();
  const at = flowIndexAt(id, (clientX - r.left) / (k || 1) - CONTENT_PAD, (clientY - r.top) / (k || 1) - CONTENT_PAD);
  setFlowCarry(id, at);
}
