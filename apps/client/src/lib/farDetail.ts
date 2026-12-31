/**
 * What a section draws when it is too small to read (2026-12-18, Josh: "the data does not need to be visible at all
 * zoom levels, keep it more spatial"). A section says how small it is drawn, and the styles
 * (components/far-detail.css) put its cards' tools away and draw names at a size that still reads. The words in its
 * cards answer their own size, card by card, at every zoom (ink/surface.ts).
 *
 * Marks on the section's card, each written only when it changes:
 *   data-far-head  the camera is far out: the section's name is drawn larger and its tools rest
 *   data-far       its cards are drawn small (the camera's scale times the section's fit)
 *   data-far-hk, data-far-k   how much larger its own name and its cards' names are drawn to stay readable, as the
 *                  number of a step (NAME_STEPS)
 *   data-far-turn  what rests is going (`out`) or coming (`in`): 2026-12-23, Josh: "Zooming and reformatting size could
 *                  be smoother, perhaps a cross fade". It fades out, the look changes while nothing shows, and the
 *                  names fade in; the papers stay. A change of mind on the way fades back from where it is.
 * `--far-pad` is the room its cards are drawn with at the section's edge, where its name lines up with them.
 *
 * What it costs (docs/evidence/2026-12-23_zoom-crossfade/): a step is an attribute the names alone answer, never a
 * custom property on the section, which restyled every cell in it. And only a section on the screen is marked while
 * the camera moves; the others are marked as they come near it, or one at a time once the zoom rests.
 */
import { FLOWFORM } from "../backend/line";
import { inkFit, inkTurn } from "../ink/surface";
import { prefersReducedMotion } from "../physics/spring";
import { camera, onCamera, paintsScaledLayersInFull } from "../state/camera";
import { CONTENT_PAD } from "../state/store";
import { whenStill } from "./still";
import { GESTURE_GAP_MS } from "./wheel";

/** drawn under this, a card rests its tools and wears its name; it comes back a little above, so a zoom resting here doesn't flicker */
export const FAR_WORDS = 0.5;
export const FAR_WORDS_BACK = 0.56;
/** names grow to stay about this share of their own size on screen, up to FAR_NAME_MAX times */
const FAR_NAME_AT = 0.86;
export const FAR_NAME_MAX = 4;
/** how many steps a name grows in, each about 6 % (far-detail.css has a rule for each). A step is set as it is, not eased
 *  to: easing twelve larger ones set every name on the grid in type again on every frame of a zoom (2026-12-31) */
export const NAME_STEPS = 24;
const STEP = FAR_NAME_MAX ** (1 / NAME_STEPS);
/** what rests goes in --dur-press and the names come in --dur-quick (tokens.css; far-detail.css) */
export const TURN_OUT_MS = 80;
export const TURN_IN_MS = 160;
/** a section off the screen is marked this long after the zoom rests, then the next */
const REST_MS = 320;
const REST_STEP_MS = 40;

/** was it far, and is it now: with the gap between the two thresholds */
export function isFar(scale: number, was: boolean): boolean {
  return was ? scale < FAR_WORDS_BACK : scale < FAR_WORDS;
}

/** which step a name is drawn at: 0 is as written, NAME_STEPS is FAR_NAME_MAX times */
export function nameStep(scale: number): number {
  const want = Math.min(FAR_NAME_MAX, Math.max(1, FAR_NAME_AT / Math.max(scale, 0.01)));
  return Math.round(Math.log(want) / Math.log(STEP));
}
/** how much larger a name is drawn at a step (the numbers in far-detail.css) */
export const nameScale = (step: number): number => Math.round(STEP ** step * 100) / 100;

interface Entry {
  el: HTMLElement;
  fit: number;
  /** on the screen, or close to it */
  seen: boolean;
  /** what its size asks for, and what is drawn: they differ while a turn is on its way */
  want: boolean;
  far: boolean;
  farHead: boolean;
  k: number;
  hk: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  frame: number;
}
const entry = (el: HTMLElement, fit: number, seen: boolean): Entry => ({ el, fit, seen, want: false, far: false, farHead: false, k: 0, hk: 0, timer: undefined, frame: 0 });
const sections = new Map<string, Entry>();
let stop: (() => void) | null = null;

function setAttr(el: HTMLElement, name: string, value: string | null) {
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
}
function setStep(e: Entry, which: "k" | "hk", step: number) {
  if (e[which] === step) return;
  e[which] = step;
  setAttr(e.el, `data-far-${which}`, step ? String(step) : null);
}

function drawFar(e: Entry) {
  if (e.far === e.want) return;
  e.far = e.want;
  setAttr(e.el, "data-far", e.far ? "1" : null);
  inkTurn(e.el);
  if (!e.far) setStep(e, "k", 0);
}

/** something in the section that fades (the first of them: they go together); on Beta the words do, for its bars */
const FADES = FLOWFORM ? ".sheet, .note-rendered" : ".card-maker";
const showing = (e: Entry) => {
  const el = e.el.querySelector(FADES);
  return !!el && Number(getComputedStyle(el).opacity) > 0.05;
};
/** once a fade has run. A browser starts a fade when it first draws it, which on a loaded machine is frames late: the
 *  look waits until what fades has gone (`gone`), four times as long at most */
function after(e: Entry, ms: number, then: () => void, gone = false) {
  if (typeof requestAnimationFrame === "undefined") return void (e.timer = setTimeout(then, ms));
  let from = -1;
  const frame = (now: number) => {
    if (from < 0) from = now;
    if (now - from >= ms && (!gone || now - from >= ms * 4 || !showing(e))) then();
    else e.frame = requestAnimationFrame(frame);
  };
  e.frame = requestAnimationFrame(frame);
}
function drop(e: Entry) {
  clearTimeout(e.timer);
  if (e.frame) cancelAnimationFrame(e.frame);
}

/** the look changes: at once, or what rests goes, it changes while nothing shows, and the names come */
function turn(e: Entry, far: boolean, fade: boolean) {
  if (far === e.want && fade) return;
  e.want = far;
  drop(e);
  if (!fade) {
    drawFar(e);
    setAttr(e.el, "data-far-turn", null);
    return;
  }
  const come = () => {
    drawFar(e);
    setAttr(e.el, "data-far-turn", "in");
    after(e, TURN_IN_MS, () => setAttr(e.el, "data-far-turn", null));
  };
  // asked back before the look had changed: it only fades back
  if (far === e.far) return come();
  setAttr(e.el, "data-far-turn", "out");
  after(e, TURN_OUT_MS, come, true);
}

function mark(e: Entry, scale: number, fade: boolean) {
  const farHead = isFar(scale, e.farHead);
  const far = isFar(scale * e.fit, e.want);
  if (farHead !== e.farHead) {
    e.farHead = farHead;
    if (farHead) e.el.style.setProperty("--far-pad", `${Math.round(CONTENT_PAD * e.fit)}px`);
    setAttr(e.el, "data-far-head", farHead ? "1" : null);
  }
  if (far !== e.want || (!fade && far !== e.far)) turn(e, far, fade);
  setStep(e, "hk", farHead ? nameStep(scale) : 0);
  // names keep their size while they go
  if (far || !e.far) setStep(e, "k", far ? nameStep(scale * e.fit) : 0);
}

function watchScale() {
  const defer = paintsScaledLayersInFull();
  let scale = camera.scale;
  let rest: ReturnType<typeof setTimeout> | undefined;
  // the sections off the screen, one at a time
  const catchUp = (left: Entry[]) => {
    const e = left.pop();
    if (!e) return;
    if (!e.seen) mark(e, scale, false);
    rest = setTimeout(catchUp, REST_STEP_MS, left);
  };
  const paint = () => {
    const fade = !prefersReducedMotion();
    for (const e of sections.values()) if (e.seen) mark(e, scale, fade);
    clearTimeout(rest);
    rest = setTimeout(() => catchUp([...sections.values()]), REST_MS);
  };
  const settled = whenStill(GESTURE_GAP_MS, paint);
  // the scale the wait was last started at: a zoom's last hundredth, drawn over a third of a second, does not hold it back
  let waited = 0;
  const unsubscribe = onCamera((c) => {
    if (scale === c.scale) return;
    scale = c.scale;
    if (!defer) return paint();
    if (Math.abs(scale / waited - 1) < 0.01) return;
    waited = scale;
    // Changing the look at every step repaints the entire section in WebKit.
    // Let the camera move immediately, then style the labels once at the final scale.
    // Rest is counted in frames drawn (lib/still.ts): the board's own repaint outlasts a timer.
    settled.moved();
  });
  return () => {
    settled.stop();
    clearTimeout(rest);
    unsubscribe();
  };
}

/** says which sections are on the screen or within a fifth of it; without the observer (a test) all of them are */
let looks: IntersectionObserver | null | undefined;
const byEl = new WeakMap<Element, Entry>();
function look(e: Entry) {
  looks ??= typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((list) => {
    for (const i of list) {
      const e = byEl.get(i.target);
      if (!e || e.seen === i.isIntersecting) continue;
      e.seen = i.isIntersecting;
      // it comes into view as it should be, with nothing to watch change
      if (e.seen) mark(e, camera.scale, false);
    }
  }, { rootMargin: "20%" });
  byEl.set(e.el, e);
  looks?.observe(e.el);
}

/** a section's card, while it is on the grid: marked now and as the camera moves. Returns its removal */
export function watchFar(id: string, el: HTMLElement, fit: number): () => void {
  const e = entry(el, fit, typeof IntersectionObserver === "undefined");
  sections.set(id, e);
  mark(e, camera.scale, false);
  look(e);
  stop ??= watchScale();
  return () => {
    drop(e);
    if (byEl.get(el) === e) {
      byEl.delete(el);
      looks?.unobserve(el);
    }
    if (sections.get(id) !== e) return;
    sections.delete(id);
    for (const a of ["data-far", "data-far-head", "data-far-k", "data-far-hk", "data-far-turn"]) el.removeAttribute(a);
    el.style.removeProperty("--far-pad");
    if (!sections.size) {
      stop?.();
      stop = null;
    }
  };
}

/** the section's fit changed (SectionView's spring) */
export function farFit(id: string, fit: number) {
  const e = sections.get(id);
  if (!e || e.fit === fit) return;
  e.fit = fit;
  inkFit(e.el);
  if (e.farHead) e.el.style.setProperty("--far-pad", `${Math.round(CONTENT_PAD * fit)}px`);
  mark(e, camera.scale, e.seen && !prefersReducedMotion());
}

/** a section held still, turned by hand (its specimen on #/design): the same marks and the same fade */
const held = new WeakMap<HTMLElement, Entry>();
export function turnLook(el: HTMLElement, far: boolean, step: number) {
  const e = held.get(el) ?? entry(el, 1, true);
  held.set(el, e);
  turn(e, far, !prefersReducedMotion());
  if (far) setStep(e, "k", step);
}
