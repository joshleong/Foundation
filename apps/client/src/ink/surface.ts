/**
 * Cards drawn from marks while they are small (look.ts, marks.ts, paint.ts). An element handed here keeps its page:
 * it still holds the words, takes the presses and answers a search. Under HAND_OVER of its own size a canvas behind
 * it, painted at the size it has on screen, shows in its place, and the element is see-through (`data-inked`), so the
 * browser has none of its cells to paint.
 *
 * A panel, a chart or a text card is handed here for its words alone: the page goes on drawing its shapes, icons and
 * pictures, whatever they are, and only its letters are see-through, with a canvas of them over it.
 *
 * What it costs: a card is read once, when it is near that size and changed, one a frame. While the camera moves a
 * canvas is painted again for each 12 % of zoom, within BUDGET_MS a frame (one a frame in WebKit), the one furthest out
 * of date first; between times the browser scales it. It is painted into a canvas that keeps its size for half an octave
 * of zoom (`roomFor`): a canvas that changes size is laid out, layered and handed to the graphics card again, and all of
 * them did that all the way through a zoom (2026-12-31). When the camera rests each is painted exactly, on whole device
 * pixels.
 *
 * A frame asks the page where things are before it changes any of them, and a moving camera asks only about a card it
 * has not measured: to be asked between two changes, the browser lays the whole grid out again each time.
 *
 * Foundation Beta draws its small cards as bars, as it did (far-detail.css): there, nothing is handed over.
 */
import { useEffect } from "react";
import { onLook } from "@foundation/ui";
import { FLOWFORM } from "../backend/line";
import { whenStill } from "../lib/still";
import { camera, onCamera, paintsScaledLayersInFull } from "../state/camera";
import { HAND_BACK, drawnAsInk } from "./look";
import { LIVE, readMarks, upright, type InkMarks } from "./marks";
import { forgetFonts, paintMarks } from "./paint";

const BUDGET_MS = 2;
/** how many a moving camera paints in a frame. WebKit draws a canvas after the script is done with it, where the budget
 *  can't see: far out every card comes due at once, and 14 to 30 of them took it 30 to 70 ms (2026-12-27) */
const MOVING_PAINTS = paintsScaledLayersInFull() ? 1 : Infinity;
const REPAINT = 0.12;
/** while the camera moves: the device px to one of the card's own a canvas is made for, the next half octave up */
const roomFor = (k: number): number => 2 ** (Math.ceil(Math.log2(k) * 2) / 2);
const REST_MS = 140;
/** read this far before it is needed, so the hand-over waits for nothing */
const READ_AHEAD = 1.3;
/** a card that never stops changing is read a tenth of the time at most */
const REREAD = 9;
/** a card found turned is looked at again after this long, this many times */
const TURNED_MS = 120;
const TURNED_MOST = 16;
/** no canvas is larger than this many device px: a card that needs more is still large enough to read */
const MOST = 6_000_000;

interface Surface {
  el: HTMLElement;
  /** only its words are drawn here */
  words: boolean;
  canvas: HTMLCanvasElement | null;
  marks: InkMarks | null;
  /** its page changed since it was read */
  stale: boolean;
  /** when it was read, and how long that took: one that changes all the time is read again no more than it is worth */
  readAt: number;
  cost: number;
  /** times it was found turned when it was to be read */
  turned: number;
  /** it holds something only the page can draw (a cell being written, a film); undefined: to be looked for */
  held: boolean | undefined;
  seen: boolean;
  ink: boolean;
  /** its px on screen to one of its own, at a camera scale of 1 (its section's fit) */
  unit: number;
  /** where it is: in its parent and its own size, in its own px, and its corner on the screen when it was measured */
  box: { x: number; y: number; w: number; h: number; left: number; top: number };
  /** the rest it was measured at (`rests`); MOVING: on the way there; 0: to be measured */
  measured: number;
  /** the size it was last painted for (0: not since it was read), and whether that was at rest */
  at: number;
  exact: boolean;
  /** where its canvas stands, as last written */
  css: string;
}
const surfaces = new Map<HTMLElement, Surface>();
let frame = 0;
/** the camera is on its way. Its rest is counted in frames drawn (lib/still.ts): a stalled one, as the board repaints at
 *  a step, passed for the end of the zoom and every card was painted exactly in the middle of it */
let moving = false;
const still = whenStill(REST_MS, () => {
  moving = false;
  wake();
});
/** counts the camera's moves, so that each card is measured once for each time it comes to rest */
let rests = 1;
const MOVING = -1;

const wake = () => {
  if (!frame && surfaces.size) frame = requestAnimationFrame(tick);
};
/** someone is typing in it, or it shows something that moves by itself: the page draws it */
const busy = (s: Surface) =>
  s.words ? s.el.contains(document.activeElement) : (s.el.isContentEditable && s.el === document.activeElement) || (s.held ??= s.el.querySelector(`.cell-editor, ${LIVE}`) !== null);
/** small enough to be drawn here, or soon to be */
const near = (s: Surface) => !s.unit || camera.scale * s.unit < HAND_BACK * READ_AHEAD;

function setInk(s: Surface, on: boolean) {
  if (s.ink === on) return;
  s.ink = on;
  if (on) s.el.setAttribute("data-inked", s.words ? "words" : "");
  else s.el.removeAttribute("data-inked");
  s.canvas?.toggleAttribute("data-shown", on);
}

function measure(s: Surface) {
  const { el } = s;
  const r = el.getBoundingClientRect();
  s.box = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, left: r.left, top: r.top };
  if (s.box.w && r.width) s.unit = r.width / s.box.w / camera.scale;
}

/**
 * Where a card is painted before it is laid on its own canvas. Naming a font on a canvas that is on the page has the
 * browser settle the page's styles first, a third of a millisecond each and up to twenty; off the page it asks nothing.
 * It was more of a zoom than all the drawing (2026-12-31: 1.2 s of ten).
 */
let draft: CanvasRenderingContext2D | null = null;
function draftOf(w: number, h: number): CanvasRenderingContext2D | null {
  draft ??= document.createElement("canvas").getContext("2d");
  if (draft && draft.canvas.width < w) draft.canvas.width = w;
  if (draft && draft.canvas.height < h) draft.canvas.height = h;
  return draft;
}

function paint(s: Surface, exact: boolean) {
  const m = s.marks!;
  const { box } = s;
  const dpr = devicePixelRatio || 1;
  const scale = camera.scale * s.unit;
  const shown = scale * dpr;
  const k = exact ? shown : roomFor(shown);
  if (!s.canvas) {
    s.canvas = document.createElement("canvas");
    s.canvas.className = s.words ? "ink is-words" : "ink";
    s.canvas.setAttribute("aria-hidden", "true");
    if (s.words) s.el.after(s.canvas);
    else s.el.before(s.canvas);
  }
  const c = s.canvas;
  // at rest its pixels are the screen's: it starts on a whole one, and the card's own fraction goes in the drawing
  const b = m.bleed * k;
  const part = (at: number) => (exact ? at - Math.floor(at) : 0);
  const dx = part(box.left * dpr - b);
  const dy = part(box.top * dpr - b);
  const w = Math.ceil(m.w * k + 2 * b + dx);
  const h = Math.ceil(m.h * k + 2 * b + dy);
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const css = `left:${box.x - m.bleed - dx / k}px;top:${box.y - m.bleed - dy / k}px;width:${w / k}px;height:${h / k}px;border-radius:${m.radius}`;
  if (css !== s.css) c.style.cssText = s.css = css;
  const ctx = c.getContext("2d");
  const draft = draftOf(w, h);
  if (!ctx || !draft) return;
  paintMarks(draft, m, k, dpr, dx + b, dy + b, shown);
  ctx.globalCompositeOperation = "copy";
  ctx.drawImage(draft.canvas, 0, 0, w, h, 0, 0, w, h);
  s.at = scale;
  s.exact = exact;
}

function tick(now: number) {
  frame = 0;
  const dpr = devicePixelRatio || 1;
  let more = false;
  let read = 0;
  const due: Array<{ s: Surface; by: number }> = [];
  const turn: Array<[Surface, boolean]> = [];
  for (const s of surfaces.values()) {
    if (!s.seen) continue;
    if (!s.measured || (!moving && s.measured !== rests)) {
      measure(s);
      s.measured = moving ? MOVING : rests;
    }
    const scale = camera.scale * s.unit;
    const area = s.box.w * s.box.h * (scale * dpr) ** 2;
    const small = scale > 0 && area < MOST && near(s) && !busy(s);
    const want = small && drawnAsInk(scale, s.ink);
    if (!want) turn.push([s, false]);
    if (s.stale && small && (want || !moving)) {
      const from = performance.now();
      // one a frame; a moving camera waits only for a card that has nothing to show yet
      if (read || (s.marks && (moving || now - s.readAt < s.cost * REREAD))) more = true;
      else if (s.turned < TURNED_MOST && !upright(s.box.w, s.box.h, s.el.getBoundingClientRect())) {
        // still settling into its place: looked at again in a moment. One that stays askew is read as it is
        s.turned++;
        s.measured = 0;
        setTimeout(wake, TURNED_MS);
      } else {
        read++;
        s.turned = 0;
        s.marks = readMarks(s.el, s.words);
        s.readAt = now;
        s.cost = performance.now() - from;
        s.stale = false;
        s.at = 0;
      }
    }
    if (!want || !s.marks) continue;
    const by = !s.at ? Infinity : Math.abs(Math.log(scale / s.at));
    if (by > REPAINT || (!moving && (by > 1e-4 || !s.exact))) due.push({ s, by });
    else turn.push([s, true]);
  }
  for (const [s, on] of turn) setInk(s, on);
  due.sort((a, b) => b.by - a.by);
  const t0 = performance.now();
  let left = moving ? MOVING_PAINTS : Infinity;
  for (const { s } of due) {
    if (left-- <= 0 || performance.now() - t0 > BUDGET_MS) {
      more = true;
      break;
    }
    paint(s, !moving);
    setInk(s, true);
  }
  if (more) wake();
}

/** everything is read and painted anew: the look changed, or the type arrived */
function anew() {
  for (const s of surfaces.values()) s.stale = true;
  wake();
}
/** a section is drawn at another size (its fit moved): each card `within` it is measured again */
export function inkFit(within: HTMLElement) {
  let any = false;
  for (const s of surfaces.values()) if (within.contains(s.el)) {
    s.measured = 0;
    any = true;
  }
  if (any) moved();
}
/** a section went far or came back: a card in it that shows something else then (`data-far-own`) is read again */
export function inkTurn(section: HTMLElement) {
  for (const s of surfaces.values()) if (section.contains(s.el) && s.el.querySelector("[data-far-own]")) s.stale = true;
  wake();
}
function moved() {
  rests++;
  moving = true;
  still.moved();
  wake();
}

let stopAll: (() => void) | null = null;
let looks: IntersectionObserver | null = null;
function start() {
  let scale = camera.scale;
  const offs = [
    // a pan alone changes nothing that is drawn, but a canvas is set on whole pixels again when it ends
    onCamera((c) => {
      const zoomed = c.scale !== scale;
      scale = c.scale;
      rests++;
      if (!zoomed) for (const s of surfaces.values()) s.exact = false;
      if (zoomed || scale < HAND_BACK) moved();
    }),
    // twice: at once, and when the colours have finished turning
    onLook(() => {
      anew();
      setTimeout(anew, 450);
    }),
  ];
  looks = new IntersectionObserver((list) => {
    for (const i of list) {
      const s = surfaces.get(i.target as HTMLElement);
      if (!s) continue;
      if (i.isIntersecting && !s.seen) s.measured = 0;
      s.seen = i.isIntersecting;
    }
    wake();
  }, { rootMargin: "20%" });
  void document.fonts?.ready.then(() => {
    forgetFonts();
    anew();
  });
  stopAll = () => {
    for (const off of offs) off();
    looks?.disconnect();
    looks = null;
    still.stop();
    moving = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    draft = null;
  };
}

/** draws `el` from its marks while it is small, or its `words` alone. Returns its removal */
export function inkSurface(el: HTMLElement, words = false): () => void {
  if (FLOWFORM || typeof IntersectionObserver === "undefined") return () => {};
  if (!stopAll) start();
  const s: Surface = { el, words, canvas: null, marks: null, stale: true, readAt: -Infinity, cost: 0, turned: 0, held: undefined, seen: false, ink: false, unit: 0, box: { x: 0, y: 0, w: 0, h: 0, left: 0, top: 0 }, measured: 0, at: 0, exact: false, css: "" };
  const changed = () => {
    s.stale = true;
    s.held = undefined;
    s.measured = 0;
    if (s.seen && near(s)) wake();
  };
  // (its own fade, as it is handed over, is not a change to it)
  const settled = (e: Event) => {
    if (e.type !== "transitionend" || e.target !== el) changed();
  };
  const page = new MutationObserver((list) => {
    if (list.some((m) => m.target !== el || (m.attributeName !== "data-inked" && m.attributeName !== "class"))) changed();
  });
  page.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
  const size = new ResizeObserver(changed);
  size.observe(el);
  // a cell that lit up when it changed is read again once it has gone out; a picture once it is in
  const events = ["animationend", "transitionend", "load", "scroll", "focusin", "focusout"] as const;
  for (const e of events) el.addEventListener(e, settled, { capture: true, passive: true });
  surfaces.set(el, s);
  looks!.observe(el);
  return () => {
    page.disconnect();
    size.disconnect();
    looks?.unobserve(el);
    for (const e of events) el.removeEventListener(e, settled, { capture: true });
    el.removeAttribute("data-inked");
    s.canvas?.remove();
    surfaces.delete(el);
    if (!surfaces.size) {
      stopAll?.();
      stopAll = null;
    }
  };
}

/** the element is drawn from its marks while it is small */
export function useInk(el: HTMLElement | null) {
  useEffect(() => (el ? inkSurface(el) : undefined), [el]);
}

/** a ref: the element's words are drawn from their marks while it is small, and the page draws the rest */
export const inkWords = (el: HTMLElement | null) => (el ? inkSurface(el, true) : undefined);
