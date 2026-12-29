/**
 * The board takes its step (state/camera.ts rasterStep) in one frame, and its cards after it, a section a frame
 * (2026-12-28). A step is a CSS `zoom` on the whole board, so WebKit laid out and painted every card at once: a studio
 * stood still for 180 to 320 ms, up to three times a zoom.
 *
 * Each section's body hangs from a stand of its own (SectionView `.section-stand`). As the board steps, a stand takes
 * the opposite zoom and a scale to match: its cards keep the size they are painted at, so WebKit neither lays them out
 * nor paints them, and they stand where they stood. Then the stands let go, one a frame, the nearest the middle of the
 * window first. While the camera moves they all hold on, since they are painted already, but for one on the screen drawn
 * at more than RASTER_SOFT times what it is painted at. At rest none holds anything: a point on the screen is a point on
 * the board as it always was.
 *
 * The stand is a layer whether it holds or not (App.css): becoming one is a repaint of all that is on it. WebKit
 * alone has them, and not on Beta.
 */
import { FLOWFORM } from "../backend/line";
import { RASTER_SOFT, camera, onCamera, paintsScaledLayersInFull } from "../state/camera";
import { whenStill } from "./still";
import { GESTURE_GAP_MS } from "./wheel";

export const HAS_STANDS = !FLOWFORM && paintsScaledLayersInFull();

interface Stand {
  el: HTMLElement;
  /** the step its cards are painted at */
  step: number;
  /** its middle and half its size on the board, as the board last stepped */
  x: number;
  y: number;
  w: number;
  h: number;
  /** its place and size in its section */
  box: { left: number; top: number; width: number; height: number };
}
const stands = new Set<Stand>();
let board = 1;
let frame = 0;
let moving = false;

const wake = () => {
  if (!frame) frame = requestAnimationFrame(letGo);
};
const rested = whenStill(GESTURE_GAP_MS, () => {
  moving = false;
  if (held().length) wake();
});
const held = () => [...stands].filter((s) => s.step !== board);

function place(s: Stand) {
  const { el } = s;
  // held already, it is as it was
  if (!el.style.zoom) {
    // to the fraction: a body half a pixel larger is laid out and painted again
    const at = getComputedStyle(el);
    s.box = { left: parseFloat(at.left), top: parseFloat(at.top), width: parseFloat(at.width), height: parseFloat(at.height) };
  }
  const r = el.getBoundingClientRect();
  const { left, top, x, y, scale } = camera;
  s.w = r.width / 2 / scale;
  s.h = r.height / 2 / scale;
  s.x = (r.left - left - x) / scale + s.w;
  s.y = (r.top - top - y) / scale + s.h;
}
function draw({ el, step, box }: Stand) {
  const k = step / board;
  const { style } = el;
  style.zoom = k === 1 ? "" : String(k);
  style.transform = k === 1 ? "" : `scale(${1 / k})`;
  // its own zoom is on its place too, and its size is no longer its section's
  style.inset = k === 1 ? "" : `${box.top / k}px auto auto ${box.left / k}px`;
  style.width = k === 1 ? "" : `${box.width}px`;
  style.height = k === 1 ? "" : `${box.height}px`;
}

/** one lets go, and the next frame the next */
function letGo() {
  frame = 0;
  const { x, y, scale, width, height } = camera;
  let first: Stand | undefined;
  let near = Infinity;
  let waiting = 0;
  for (const s of held()) {
    waiting++;
    const dx = Math.abs(s.x * scale + x - width / 2);
    const dy = Math.abs(s.y * scale + y - height / 2);
    const seen = dx < width / 2 + s.w * scale && dy < height / 2 + s.h * scale;
    if (moving && !(seen && scale > s.step * RASTER_SOFT)) continue;
    if (Math.hypot(dx, dy) >= near) continue;
    near = Math.hypot(dx, dy);
    first = s;
  }
  if (first) {
    first.step = board;
    draw(first);
  }
  // with every one of them waiting for the camera, its next move or its rest asks again
  if (first && waiting > 1) wake();
}

/** the board is about to be painted at another step: called before it is written (GridViewport paintCamera) */
export function boardSteps(step: number) {
  for (const s of stands) place(s);
  board = step;
  for (const s of stands) {
    // with no card on it there is nothing to spare
    if (!s.el.querySelector(".obj-slot")) s.step = board;
    draw(s);
  }
  if (stands.size) wake();
}

let stop: (() => void) | undefined;
/** a section's stand, while it is on the grid. Returns its removal */
export function boardStand(el: HTMLElement): () => void {
  const s: Stand = { el, step: board, x: 0, y: 0, w: 0, h: 0, box: { left: 0, top: 0, width: 0, height: 0 } };
  stands.add(s);
  stop ??= onCamera(() => {
    moving = true;
    rested.moved();
    if (held().length) wake();
  });
  return () => {
    stands.delete(s);
    if (stands.size) return;
    stop?.();
    stop = undefined;
    rested.stop();
    moving = false;
  };
}
