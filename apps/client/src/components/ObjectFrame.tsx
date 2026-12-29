import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CardBar, CardButton, CardMore, CardPill, CardRestore, CardTray, isCardControl } from "./CardChrome";
import { getUi } from "../state/ui";
import { FLOWFORM } from "../backend/line";
import { effectivePos, getObject, liveObjPos, setActiveObject, setFlowCarry, setObjectFloat, setObjectFolded, setObjectSide, setResizing, sideOf } from "../state/store";
import { carriesInFlow, flowCarryEnd, flowHover, flowLand, liftToFront, pointerIn } from "../lib/flowCarry";
import { dockClear, dockDrop, dockHover } from "../lib/dockGuide";
import { CARD_REMOVE, openCardMore } from "./cardMenu";
import type { MenuItem } from "./menuLayout";
import { Spring2D, presets } from "../physics/spring";
import { countRender } from "../state/renders";
import { LIFT, startCarry, type Carry } from "../lib/carry";
import { dragLean } from "../lib/pickupMath";
import { FullscreenBar, FullscreenButton, useFullscreenCard } from "./Fullscreen";
import { closeExpandedFile } from "../lib/cardUse";
import { useCardLook } from "../lib/cardLook";
import { Settle } from "./Settle";
import { CardTrail } from "../shell/TrailMarks";
import { ResizeOutline } from "./ResizeOutline";
import "./card-feel.css";

/** which edge or corner is pulled: east, south, west, and the two bottom corners */
type ResizeDir = "e" | "s" | "w" | "sw" | "se";

interface Props {
  id: string;
  title: string;
  byline?: ReactNode;
  pos: { x: number; y: number };
  width: number;
  float: boolean;
  isActive?: boolean;
  getScale(): number;
  onMove(x: number, y: number): void;
  onResize?(dw: number, dh: number): void;
  onRemove(): void;
  /** The common action beside Expand. File cards use the tray toggle in this slot. */
  primary?: ReactNode;
  /** Additional items at the top of More, resolved on demand. */
  moreItems?: (button: HTMLElement) => MenuItem[];
  /** Pictures own their More menu. A null button replaces the normal actions with crop controls. */
  customMore?: React.ReactElement | null;
  children: ReactNode;
  bodyClass?: string;
  /** extra class on the card (e.g. panel kind) */
  cardClass?: string;
  /** a card of words: drawn small, its name stands over its top edge at a size that reads (lib/farDetail.ts) */
  farName?: boolean;
  /** data-* attributes on the anchor (panels: data-panel-id for drag-to-connect) */
  data?: Record<string, string>;
  /** rendered outside the clipped body, positioned against the card (ports) */
  overlay?: ReactNode;
  /** Cards without a title are picked up anywhere on their face. */
  chrome?: "bar" | "icons";
  /** for `icons` chrome: a click on the card's body (a video plays or pauses) */
  onTap?(): void;
  /** a double-click on a card picked up anywhere (it holds the press, so the double-click lands on the card itself) */
  onOpen?(e: { clientX: number; clientY: number; currentTarget: HTMLElement }): void;
  /** a card of words: with the mouse it is picked up anywhere on its face, as well as by its bar (NoteView.tsx) */
  grabFace?: boolean;
  /** what its full screen button says it opens ("See the picture"); Full screen when not given */
  fullLabel?: string;
  /** full screen: an address to open in a tab from its bar */
  openUrl?: string;
  /** A removal that could lose someone’s work opens this confirmation first. */
  confirmRemove?: { name: string; note: string };
  /** false: no grip mark at the head of the bar (the whole bar still drags) */
  grip?: boolean;
  /** file actions in the bottom row */
  tray?: ReactNode;
  /** the tray is out when the card is selected, until it is folded with File tools */
  trayStartsOpen?: boolean;
  /** dropped onto another card's face, it goes into that card (a picture onto a picture: a stack; MediaView.tsx) */
  dropOnto?: DropOnto;
  /** the top card of a pile: a tab at its top edge, and what comes apart as it is drawn off (then it is in the hand) */
  peel?: { label: string; hint: string; off(): void };
  /** drawn behind the card, in its place (the notes lying under it) */
  behind?: ReactNode;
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

export function FileToolsButton({ open, onClick }: { open: boolean; onClick?: () => void }) {
  return (
    <CardButton
      label="File tools"
      tip={open ? "Hide file tools" : "Show file tools"}
      aria-expanded={open}
      className={open ? "is-on" : undefined}
      data-card-tools
      onClick={onClick}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden>
        <path d="M2 5h2m4 0h6M2 11h6m4 0h2" />
        <circle cx="6" cy="5" r="2" />
        <circle cx="10" cy="11" r="2" />
      </svg>
    </CardButton>
  );
}

/**
 * Drag a title to move a card, or pick up pictures, videos and single-line text
 * by the face. A press on a tool never begins a drag or plays a video.
 */
export function ObjectFrame({
  id,
  title,
  byline,
  pos,
  width,
  float,
  isActive,
  getScale,
  onMove,
  onResize,
  onRemove,
  primary,
  moreItems,
  customMore,
  children,
  bodyClass,
  cardClass,
  farName,
  data,
  overlay,
  chrome = "bar",
  onTap,
  onOpen,
  grabFace,
  openUrl,
  fullLabel,
  confirmRemove,
  grip,
  tray,
  trayStartsOpen = false,
  dropOnto,
  behind,
  peel,
  onRename,
}: Props) {
  const [trayOpen, setTrayOpen] = useState(trayStartsOpen);
  const [renaming, setRenaming] = useState(false);
  const renameDropped = useRef(false);
  const titleRef = useRef<HTMLSpanElement>(null);
  countRender("ObjectFrame");
  const fullscreen = useFullscreenCard() === id;
  const expandedFile = fullscreen && !document.fullscreenElement;
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!expandedFile) return;
    // A board switch or remote removal can unmount the card while expanded.
    const card = cardRef.current;
    if (card) return () => closeExpandedFile(card);
  }, [expandedFile, id]);
  const dropRef = useRef(dropOnto);
  dropRef.current = dropOnto;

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

  // snapped to its cells, folded or laid out anew, its look before fades over the new one (Settle.tsx)
  const look = useCardLook(id);
  const spring = useMemo(
    () => new Spring2D(look.from?.x ?? pos.x, look.from?.y ?? pos.y, presets.drag),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  );

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const apply = (x: number, y: number) => {
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      liveObjPos.set(id, { x, y });
      const d = dragRef.current;
      if (d.active && d.moved && cardRef.current) {
        cardRef.current.style.rotate = `${dragLean(spring.x.goal - x, d.scale).toFixed(2)}deg`;
      }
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

  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0, scale: 1, carry: null as Carry | null, dragged: false, fromFlow: false });

  const onHeaderDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button > 0) return; // -1: the move that pulls a card off its pile, its press already down
      // full screen, nothing moves; a viewer's card stays where it is
      if (fullscreen || getUi().role === "viewer") return;
      if (isCardControl(e.target) && !(e.currentTarget as HTMLElement).matches(".pile-tab")) return;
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
      // By its face the press may still be a tick, a link's or the first of a double-click: the card gives under it, and
      // comes up into the hand (and takes the pointer) once it is carried.
      if ((e.currentTarget as HTMLElement).classList.contains("frame-body")) {
        rootRef.current?.classList.add("is-pressed");
        const up = () => {
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", up);
          rootRef.current?.classList.remove("is-pressed");
          if (!d.moved) d.active = false;
        };
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
        return;
      }
      rootRef.current?.classList.add("dragging");
      if (cardRef.current) cardRef.current.style.scale = `var(--held-scale, ${LIFT})`; // over a pile it draws in (note-pile.css)
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch { /* synthetic */ }
    },
    [spring, id, fullscreen],
  );

  const onHeaderMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d.active) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return; // still a tap
        d.moved = true;
        if (rootRef.current?.classList.contains("is-pressed")) {
          rootRef.current.classList.remove("is-pressed");
          rootRef.current.classList.add("dragging");
          if (cardRef.current) cardRef.current.style.scale = `var(--held-scale, ${LIFT})`; // over a pile it draws in (note-pile.css)
          try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } catch { /* synthetic */ }
        }
        const was = getObject(id);
        // in an organized section a card in the flow stays in it while carried: the others make room where it would
        // land, and it lands there (2026-12-12, Josh: "I don't see a ghost of the place where the object will land or
        // the flow system"). Anywhere else, grabbing it floats it, as before
        d.fromFlow = carriesInFlow(id);
        if (was && sideOf(was)) {
          // off a side it is drawn at its own place and scale again: it starts from where it stood, and is a card
          // of the flow again (it can be pinned back at either edge)
          const p = effectivePos(was);
          d.origX = p.x;
          d.origY = p.y;
          spring.set(p.x, p.y);
          setObjectSide(id, null);
        }
        if (!float && !d.fromFlow) setObjectFloat(id, true); // grabbing undocks it from its side
        // where cards lie over each other, the one picked up comes to the front (2026-12-13, Josh)
        if (!d.fromFlow) liftToFront(id);
        const anchor = rootRef.current;
        const card = cardRef.current;
        // out of its section, it lifts out and can land in another (lib/carry.ts)
        if (anchor && card) d.carry = startCarry(id, anchor, card, e.clientX, e.clientY);
      }
      // out of its section the carry says where it lands (lib/carry.ts sets the cells it would take in another)
      if (d.carry?.move(e.clientX, e.clientY)) {
        d.scale = 0; // only the copy in the hand leans outside the section
        dropRef.current?.clear();
        return dockClear();
      }
      // over the face of a card that takes it (a picture onto a picture), it goes into that card, not to a dock
      if (rootRef.current && dropRef.current?.hover(e.clientX, e.clientY, rootRef.current)) {
        dockClear();
        if (d.fromFlow) setFlowCarry(id, null);
      }
      // where it can dock in its section, lit as the pointer nears one (lib/dockGuide.ts); in the flow, the place
      // under the pointer, which the others make room for
      const s = getScale();
      const nx = Math.max(0, d.origX + (e.clientX - d.startX) / s);
      const ny = Math.max(0, d.origY + (e.clientY - d.startY) / s);
      // at a side's edge, that side's place (lib/dockGuide.ts); in the cells, the cells it would land in, which the
      // cards in its way move out of
      if (dockHover(id, e.clientX, e.clientY, rootRef.current) || !d.fromFlow) {
        if (d.fromFlow) setFlowCarry(id, null);
      } else flowHover(id, nx, ny, pointerIn(rootRef.current, e.clientX, e.clientY));
      d.scale = s;
      spring.to(nx, ny);
    },
    [spring, getScale, float, id],
  );

  const onHeaderUp = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    rootRef.current?.classList.remove("dragging");
    if (cardRef.current) {
      cardRef.current.style.rotate = "";
      cardRef.current.style.scale = "";
    }
    const carry = d.carry;
    d.carry = null;
    // where it was carried to in its flow (if it was), and the flow stops making room
    const flowTo = d.fromFlow ? flowCarryEnd(id) : null;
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
      const rest = now && !sideOf(now) ? effectivePos(now) : { x: 0, y: 0 };
      spring.to(rest.x, rest.y);
      return;
    }
    if (d.moved && d.fromFlow) {
      // into the flow, at the place it was carried to (or back to its own); it glides into its slot
      d.dragged = true;
      const rest = flowLand(id, !!flowTo && e.type !== "pointercancel") ?? { x: d.origX, y: d.origY };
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
    if (e.button !== 0 || getUi().role === "viewer") return;
    e.stopPropagation();
    const d = resizeRef.current;
    d.active = true;
    d.dir = ((e.currentTarget as HTMLElement).dataset.dir as ResizeDir | undefined) ?? "se";
    d.startX = e.clientX;
    d.startY = e.clientY;
    rootRef.current?.classList.add("is-resizing");
    setResizing(id);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch { /* synthetic */ }
  }, [id]);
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
    setResizing(null);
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
    onLostPointerCapture: onResizeUp,
  };

  // the tab of a pile's top card: a short pull takes the card off, and from there it is carried like any other
  const [peeling, setPeeling] = useState(false);
  const pull = useRef<{ x: number; y: number; id: number } | null>(null);
  const tabEnd = (e: React.PointerEvent) => {
    pull.current = null;
    setPeeling(false);
    onHeaderUp(e);
  };
  const tabHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      pull.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch { /* synthetic */ }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const p = pull.current;
      if (p && p.id === e.pointerId) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
        pull.current = null;
        setPeeling(true);
        peel?.off();
        onHeaderDown(e);
        dragRef.current.startX = p.x;
        dragRef.current.startY = p.y;
      }
      onHeaderMove(e);
    },
    onPointerUp: tabEnd,
    onPointerCancel: tabEnd,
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
      className={`frame-anchor chrome-${chrome}${chrome === "bar" ? " bar-rise" : ""}${tray && !folded ? " has-tray" : ""}${confirming ? " is-confirming" : ""}${folded ? ` is-folded${FLOWFORM ? "" : " is-quiet"}` : ""}`}
      style={{ width }}
      {...Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]))}
    >
      {!folded && !fullscreen && behind}
      <motion.div
        ref={cardRef}
        className={"frame-card fs-able" + (expandedFile ? " is-expanded-file" : "") + (isActive ? " ctx-active" : "") + (cardClass ? ` ${cardClass}` : "")}
        initial={look.again ? false : { scale: 0.94, opacity: 0, y: 8 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
        onPointerDown={(e) => {
          setActiveObject(id);
          if (chrome === "icons") onHeaderDown(e);
        }}
        {...(chrome === "icons" && { onPointerMove: onHeaderMove, onPointerUp: onHeaderUp, onPointerCancel: onHeaderUp })}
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
                onOpen(e);
              }
            : undefined
        }
      >
        {fullscreen ? <FullscreenBar id={id} title={title} url={openUrl} /> : <CardTrail id={id} />}
        {chrome === "bar" && (
          <CardBar
            grip={grip}
            title={renaming && onRename ? (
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
            {byline}
          </CardBar>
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
        <div
          className={"frame-body " + (bodyClass ?? "")}
          hidden={folded}
          // a finger on a card pans the paper, as before: the mouse and the pen pick it up
          // and words being written in are the caret's: a drag over them picks words out
          {...(grabFace && !fullscreen && { ...dragHandlers, onPointerDown: (e: React.PointerEvent) => e.pointerType !== "touch" && !(e.target as HTMLElement).isContentEditable && onHeaderDown(e) })}
        >
          {children}
        </div>
        {/* its name, for when the section is drawn too small to read its words (lib/farDetail.ts, far-detail.css) */}
        {farName && !folded && !fullscreen && <span className="far-name" aria-hidden>{title}</span>}
        {(peel || peeling) && !folded && !fullscreen && (
          <button type="button" className="pile-tab" aria-label={peel?.label ?? title} data-pile-take {...tabHandlers}>
            <i />
            {peel && <span aria-hidden>{peel.hint}</span>}
          </button>
        )}
        {!fullscreen && (isActive || folded) && (
          <CardPill
            getScale={getScale}
            label={`${title} tools`}
            full={!folded && customMore !== null && <FullscreenButton id={id} says={fullLabel} />}
          >
            {folded
              ? getUi().role !== "viewer" && <CardRestore onClick={() => setObjectFolded(id, false)} />
              : tray ? <FileToolsButton open={trayOpen} onClick={() => setTrayOpen((open) => !open)} /> : primary}
            {customMore === undefined ? (
              <CardMore onClick={(e) => openCardMore(id, e.currentTarget, folded ? [] : moreItems?.(e.currentTarget))} />
            ) : customMore}
          </CardPill>
        )}
        {tray && !folded && <CardTray className={fullscreen || (isActive && trayOpen) ? "is-out" : undefined}>{tray}</CardTray>}
        {!folded && overlay}
        {onResize && !folded && !fullscreen && (
          <>
            <div className="frame-edge is-e" data-dir="e" aria-hidden {...resizeHandlers} />
            <div className="frame-edge is-s" data-dir="s" aria-hidden {...resizeHandlers} />
            {float && <div className="frame-edge is-w" data-dir="w" aria-hidden {...resizeHandlers} />}
            {float && <div className="frame-edge is-sw" data-dir="sw" aria-hidden {...resizeHandlers} />}
            <div className="map-resize" data-dir="se" {...resizeHandlers} data-tip="Resize" />
            {isActive && !FLOWFORM && <div className="pill-resize" data-dir="se" aria-hidden {...resizeHandlers} />}
            {!FLOWFORM && getUi().role !== "viewer" && <ResizeOutline />}
          </>
        )}
      </motion.div>
      <Settle of={cardRef} at={look.at} live={look.live} id={id} />
    </div>
  );
}

