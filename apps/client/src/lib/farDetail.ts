/**
 * What a section draws when it is too small to read (2026-12-18, Josh: "the data does not need to be visible at all
 * zoom levels, keep it more spatial"). Words drawn under about 6 px are noise, and WebKit, painting the board at a
 * step (state/camera.ts rasterStep), sets them wider than their cells. So a section says how small it is drawn, and
 * the styles (components/far-detail.css) draw its cards as their shape: a table's cells and a note's lines as bars,
 * names at a size that still reads.
 *
 * Two marks on the section's card, each written only when it flips:
 *   data-far-head  the camera is far out: the section's name is drawn larger and its tools rest
 *   data-far       its cards are drawn small (the camera's scale times the section's fit)
 * and two steps beside them, `data-far-hk` and `data-far-k`: how much larger a name is drawn to stay readable, in a
 * few coarse steps. The step is a mark, and the styles set its number on the names alone: as a variable on the
 * section it was inherited, so each step restyled every element of every card (21 ms on 200 cards, 2026-12-21).
 * `--far-pad` is the room its cards are drawn with at the section's edge, where its name lines up with them: written
 * as the section goes far out, not at a step.
 */
import { camera, onCamera, paintsScaledLayersInFull } from "../state/camera";
import { CONTENT_PAD } from "../state/store";
import { whenStill } from "./still";
import { GESTURE_GAP_MS } from "./wheel";

/** drawn under this, a card's words give way to bars; it comes back a little above, so a zoom resting here doesn't flicker */
export const FAR_WORDS = 0.5;
export const FAR_WORDS_BACK = 0.56;
/** names grow to stay about this share of their own size on screen, up to FAR_NAME_MAX times */
const FAR_NAME_AT = 0.86;
export const FAR_NAME_MAX = 4;
export const FAR_STEPS = [1, 1.25, 1.6, 2, 2.5, 3.2, FAR_NAME_MAX] as const;

/** was it far, and is it now: with the gap between the two thresholds */
export function isFar(scale: number, was: boolean): boolean {
  return was ? scale < FAR_WORDS_BACK : scale < FAR_WORDS;
}

/** how much larger a name is drawn at this scale: the step nearest to keeping it readable */
export function nameStep(scale: number): number {
  const want = Math.min(FAR_NAME_MAX, Math.max(1, FAR_NAME_AT / Math.max(scale, 0.01)));
  let best: number = FAR_STEPS[0];
  for (const s of FAR_STEPS) if (Math.abs(s - want) < Math.abs(best - want)) best = s;
  return best;
}

interface Entry {
  el: HTMLElement;
  fit: number;
  far: boolean;
  farHead: boolean;
  k: number;
  hk: number;
}
const sections = new Map<string, Entry>();
let stop: (() => void) | null = null;

function mark(e: Entry, scale: number) {
  const farHead = isFar(scale, e.farHead);
  const far = isFar(scale * e.fit, e.far);
  const hk = farHead ? nameStep(scale) : 1;
  const k = far ? nameStep(scale * e.fit) : 1;
  if (farHead !== e.farHead) {
    e.farHead = farHead;
    if (farHead) {
      e.el.dataset.farHead = "1";
      e.el.style.setProperty("--far-pad", `${Math.round(CONTENT_PAD * e.fit)}px`);
    }
    else delete e.el.dataset.farHead;
  }
  if (far !== e.far) {
    e.far = far;
    if (far) e.el.dataset.far = "1";
    else delete e.el.dataset.far;
  }
  if (hk !== e.hk) {
    e.hk = hk;
    if (hk === 1) delete e.el.dataset.farHk;
    else e.el.dataset.farHk = String(hk);
  }
  if (k !== e.k) {
    e.k = k;
    if (k === 1) delete e.el.dataset.farK;
    else e.el.dataset.farK = String(k);
  }
}

/**
 * The board is about to be painted anew at another step (GridViewport paintCamera, WebKit alone): the sections are
 * marked in the same frame, so it is painted once, as it will read at this scale. Marked at any other moment of the
 * zoom they'd cost a whole paint of their own (60-175 ms).
 */
export function farRepaint(scale: number) {
  for (const s of sections.values()) mark(s, scale);
}

function watchScale() {
  const defer = paintsScaledLayersInFull();
  let scale = camera.scale;
  const paint = () => farRepaint(scale);
  const settled = whenStill(GESTURE_GAP_MS, paint);
  const unsubscribe = onCamera((c) => {
    if (scale === c.scale) return;
    scale = c.scale;
    if (!defer) return paint();
    // Changing the inherited type size at every step repaints the entire section in WebKit.
    // Let the camera move immediately, then style the labels once at the final scale (or with a repaint: farRepaint).
    settled.moved();
  });
  return () => {
    settled.stop();
    unsubscribe();
  };
}

/** a section's card, while it is on the grid: marked now and as the camera moves. Returns its removal */
export function watchFar(id: string, el: HTMLElement, fit: number): () => void {
  const e: Entry = { el, fit, far: false, farHead: false, k: 1, hk: 1 };
  sections.set(id, e);
  mark(e, camera.scale);
  stop ??= watchScale();
  return () => {
    if (sections.get(id) !== e) return;
    sections.delete(id);
    delete el.dataset.far;
    delete el.dataset.farHead;
    delete el.dataset.farK;
    delete el.dataset.farHk;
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
  if (e.farHead) e.el.style.setProperty("--far-pad", `${Math.round(CONTENT_PAD * fit)}px`);
  mark(e, camera.scale);
}
