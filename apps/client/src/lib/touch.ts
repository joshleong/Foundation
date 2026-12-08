/**
 * A finger on Foundation (2026-12-07, Josh: "appropriate size buttons, interactions"): what a touch means where
 * the mouse has a wheel, a right button and a hover. Three things, and nothing here runs for a mouse or a pen:
 *
 *  - **A long press is the right click.** iOS sends no `contextmenu` for a held finger, so one is sent here, to
 *    whatever is under it: every menu that opens on a right click (a card's, a section's, a tab's, a row's) opens
 *    on a hold, from the handlers it already has. `installLongPress`, once, for the whole window.
 *  - **On the grid, one finger moves the paper and two fingers zoom it**, from anywhere, cards and sections
 *    included: on a phone the sections cover the screen and there is no bare paper to pull. A finger that lifts
 *    where it landed is a tap, and the thing under it gets the press it would have had. `installTouchGrid`, on the
 *    grid's own element; the camera is the grid's to move (GridViewport.tsx hands the three moves in).
 *  - **The keyboard takes the bottom of the screen, not the page.** The visual viewport is the part still in
 *    view; while a keyboard is up the app is that tall, so the composer and the bar stand on the keyboard's edge.
 *    `installKeyboardFit`, once.
 *
 * A handle keeps its own drag: a card's bar, an edge or a corner that resizes, a gutter (`OWN`).
 *
 * A card under a finger (the mouse's ⌘-click, lib/cardUse.ts): a tap on a card puts it in use, and a tap anywhere
 * else or a pan of the paper lets it go. While it is in use, one finger that starts on it scrolls what is in it
 * (the same panes Alt-wheel scrolls, lib/cardScroll.ts); a card with nothing to scroll that takes the pointer itself
 * (a map, a live page, a terminal) gets its touches untouched.
 */

import { cardRootOf, hasRoom, panesUnder } from "./cardScroll";

/** how long a finger rests before it is a long press, and how far it may wander and still be a press */
export const HOLD_MS = 480;
export const SLOP = 10;

/** a held finger opened a menu: its lift is not a tap */
let held: number | null = null;

const editing = (t: Element | null) => {
  const f = document.activeElement;
  return !!t && !!f && f !== document.body && f.contains(t) && ((f as HTMLElement).isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName));
};

export function installLongPress(): () => void {
  let press: { id: number; x: number; y: number; target: Element; timer: number } | null = null;
  const drop = () => {
    if (press) window.clearTimeout(press.timer);
    press = null;
  };
  /** the lift after a hold lands on whatever opened under the finger: it presses nothing */
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const fire = () => {
    const p = press;
    press = null;
    if (!p || !p.target.isConnected) return;
    held = p.id;
    window.addEventListener("click", swallow, { capture: true, once: true });
    p.target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, view: window, button: 2, buttons: 0, clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y }));
  };
  const down = (e: PointerEvent) => {
    // (the press the grid sends on for a tap is not a finger coming down)
    if (e.pointerType !== "touch" || !e.isTrusted) return;
    // a second finger: this is a pinch, not a press
    if (press || !e.isPrimary || !(e.target instanceof Element) || editing(e.target)) return drop();
    held = null;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target, timer: window.setTimeout(fire, HOLD_MS) };
  };
  const move = (e: PointerEvent) => {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) drop();
  };
  const up = (e: PointerEvent) => {
    if (press?.id === e.pointerId) drop();
    if (held === e.pointerId) {
      // no click follows a lift that moved: the swallow would otherwise wait for the next real one
      window.setTimeout(() => {
        held = null;
        window.removeEventListener("click", swallow, true);
      }, 350);
    }
  };
  // Android's own long press: the browser's menu event is the one that counts
  const native = (e: MouseEvent) => {
    if (e.isTrusted) drop();
  };
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
  window.addEventListener("contextmenu", native, true);
  return () => {
    drop();
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
    window.removeEventListener("contextmenu", native, true);
  };
}

/** what keeps its own drag under a finger: a handle made to be pulled, and the bars over the grid */
const OWN = ".frame-header, .frame-edge, .frame-corner, .map-resize, .gutter, .hud-room, .viewport-toolbar, .crew-guide-slot, [data-touch-own]";

export interface TouchGridMoves {
  /** a finger took the paper (a card in use lets go, as it does for the wheel) */
  begin(): void;
  /** the paper moves with the finger */
  pan(dx: number, dy: number): void;
  /** two fingers: scale by `ratio` about their middle (client px), which itself moved by dx, dy */
  pinch(cx: number, cy: number, ratio: number, dx: number, dy: number): void;
  /** the last finger left, at this speed (px/s): the paper glides on */
  end(vx: number, vy: number): void;
  /** this element is in a card that is in use */
  own?(target: Element): boolean;
  /** a finger came down and lifted on this element without moving: after the press it would have had */
  tap?(target: Element): void;
}

/** the panes of the card under a finger that have more than fits, nearest first */
const scrollersAt = (target: Element): HTMLElement[] => {
  const card = cardRootOf(target);
  return card ? panesUnder(target, card) : [];
};

/**
 * One finger pans, two fingers zoom, a tap is the press it would have been. The press itself is held back from
 * what is under the finger until it is known to be a tap, so no card arms a drag of its own under a pan.
 */
export function installTouchGrid(el: HTMLElement, moves: TouchGridMoves): () => void {
  const at = new Map<number, { x: number; y: number }>();
  let first: { id: number; x: number; y: number; target: Element; down: PointerEvent } | null = null;
  let mode: "idle" | "press" | "pan" | "pinch" | "scroll" = "idle";
  /** the in-use card's panes this finger scrolls (none: the finger pans the paper) */
  let panes: HTMLElement[] = [];
  let last = { x: 0, y: 0, t: 0, d: 0 };
  let v = { x: 0, y: 0 };
  const stop = (e: Event) => e.stopPropagation();
  const middle = () => {
    const [a, b] = [...at.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const down = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || !(e.target instanceof Element)) return;
    if (mode === "idle") {
      if (e.target.closest(OWN)) return;
      panes = [];
      if (moves.own?.(e.target)) {
        panes = scrollersAt(e.target);
        // in use with nothing to scroll: the card takes the finger itself (a map, a live page); a field being
        // written in that has nothing to scroll lets the finger move the paper
        if (!panes.length && !editing(e.target)) return;
      }
    }
    at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stop(e);
    if (at.size === 1) {
      first = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target, down: e };
      mode = "press";
      v = { x: 0, y: 0 };
      last = { x: e.clientX, y: e.clientY, t: performance.now(), d: 0 };
    } else if (at.size === 2) {
      if (mode === "press" || mode === "scroll") moves.begin();
      mode = "pinch";
      first = null;
      const m = middle();
      last = { x: m.x, y: m.y, t: performance.now(), d: m.d };
    }
  };
  const move = (e: PointerEvent) => {
    const p = at.get(e.pointerId);
    if (!p) return;
    stop(e);
    p.x = e.clientX;
    p.y = e.clientY;
    if (mode === "press" && first) {
      if (Math.hypot(e.clientX - first.x, e.clientY - first.y) < SLOP) return;
      last = { x: e.clientX, y: e.clientY, t: performance.now(), d: 0 };
      if (panes.length) {
        mode = "scroll";
        return;
      }
      mode = "pan";
      moves.begin();
      return;
    }
    if (mode === "scroll" && at.size === 1) {
      const dx = last.x - e.clientX;
      const dy = last.y - e.clientY;
      last = { x: e.clientX, y: e.clientY, t: performance.now(), d: 0 };
      // the pane that still has room that way; at its end the finger is held, never handed to the paper
      const pane = panes.find((p) => hasRoom(p, dx, dy));
      if (!pane) return;
      // the card is drawn at the grid's zoom: a finger's pixel is that much of the pane's own
      const k = pane.offsetHeight ? pane.getBoundingClientRect().height / pane.offsetHeight || 1 : 1;
      pane.scrollLeft += dx / k;
      pane.scrollTop += dy / k;
      return;
    }
    if (mode === "pan" && at.size === 1) {
      const now = performance.now();
      const dt = Math.max(now - last.t, 1);
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      v = { x: 0.8 * v.x + 0.2 * ((dx / dt) * 1000), y: 0.8 * v.y + 0.2 * ((dy / dt) * 1000) };
      last = { x: e.clientX, y: e.clientY, t: now, d: 0 };
      moves.pan(dx, dy);
    } else if (mode === "pinch" && at.size >= 2) {
      const m = middle();
      moves.pinch(m.x, m.y, m.d / last.d, m.x - last.x, m.y - last.y);
      last = { x: m.x, y: m.y, t: performance.now(), d: m.d };
    }
  };
  const up = (e: PointerEvent) => {
    if (!at.has(e.pointerId)) return;
    at.delete(e.pointerId);
    const was = mode;
    if (at.size === 1) {
      // one finger of a pinch is left: it carries on as a pan, from where it is
      const [p] = [...at.values()];
      mode = "pan";
      v = { x: 0, y: 0 };
      last = { x: p.x, y: p.y, t: performance.now(), d: 0 };
      return stop(e);
    }
    if (at.size) return stop(e);
    mode = "idle";
    const f = first;
    first = null;
    if (was === "press" && f && e.type === "pointerup" && held !== e.pointerId && f.target.isConnected) {
      // a tap: what is under the finger gets its press now, and this lift goes on to it
      const d = f.down;
      f.target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, view: window, pointerId: d.pointerId, pointerType: "touch", isPrimary: true, button: 0, buttons: 1, clientX: d.clientX, clientY: d.clientY, screenX: d.screenX, screenY: d.screenY, width: d.width, height: d.height, pressure: 0.5 }));
      moves.tap?.(f.target);
      return;
    }
    stop(e);
    if (was === "scroll") return;
    if (was === "pan" && e.type === "pointerup") moves.end(performance.now() - last.t < 80 ? v.x : 0, performance.now() - last.t < 80 ? v.y : 0);
    else if (was !== "press") moves.end(0, 0);
  };
  /** the press sent on for a tap comes back through here: it is not a new finger */
  const guard = (fn: (e: PointerEvent) => void) => (e: PointerEvent) => {
    if (e.isTrusted) fn(e);
  };
  const d = guard(down);
  const m = guard(move);
  const u = guard(up);
  el.addEventListener("pointerdown", d, true);
  el.addEventListener("pointermove", m, true);
  el.addEventListener("pointerup", u, true);
  el.addEventListener("pointercancel", u, true);
  return () => {
    el.removeEventListener("pointerdown", d, true);
    el.removeEventListener("pointermove", m, true);
    el.removeEventListener("pointerup", u, true);
    el.removeEventListener("pointercancel", u, true);
  };
}

/**
 * While a keyboard is up on a touch screen, the app is as tall as what is still in view (`html[data-keyboard]`,
 * `--keyboard-fit`; App.css). The page itself never scrolls: a browser that slid it up to show the caret is put back.
 */
export function installKeyboardFit(): () => void {
  const vv = window.visualViewport;
  if (!vv || !window.matchMedia) return () => {};
  const coarse = window.matchMedia("(pointer: coarse)");
  const root = document.documentElement;
  const fit = () => {
    const up = coarse.matches && Math.abs(vv.scale - 1) < 0.01 && window.innerHeight - vv.height > 120;
    if (up) {
      root.style.setProperty("--keyboard-fit", `${Math.round(vv.height)}px`);
      root.dataset.keyboard = "";
      if (vv.offsetTop > 0 || window.scrollY > 0) window.scrollTo(0, 0);
    } else if ("keyboard" in root.dataset) {
      delete root.dataset.keyboard;
      root.style.removeProperty("--keyboard-fit");
    }
  };
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  fit();
  return () => {
    vv.removeEventListener("resize", fit);
    vv.removeEventListener("scroll", fit);
  };
}
