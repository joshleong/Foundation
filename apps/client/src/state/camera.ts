/**
 * The grid camera, published for overlays (peer cursors, the agent layer,
 * presentation mode) without React re-renders: GridViewport writes here on
 * every camera frame; overlays subscribe and write styles directly.
 */

export interface Camera {
  x: number;
  y: number;
  scale: number;
  /** viewport rect in client coords */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** below this zoom the board is drawn small: a wire's pulse rests (GridViewport markCamera, shell.css) */
export const FAR_ZOOM = 0.35;

/**
 * The resolution the board is painted at when it is drawn small (plan webkit-frames, 2026-12-07). A scaled-down
 * layer is still painted at full size: fitted at 18 % on a Retina screen, a studio's sections were some thirty times
 * the pixels shown, and WebKit (the Mac app's engine) dropped to 40–50 fps painting them as they came into view.
 * So the board's zoom is split in two: CSS `zoom` at one of these steps, which paints at that size, and the
 * transform's scale for the rest (GridViewport paintCamera).
 *
 * At rest the step is never below the zoom (the board is never left painted smaller than shown), and it falls only
 * once the zoom is under 45 % of it: a step is a layout and a repaint of the whole board (~240 ms on a studio in
 * WebKit), and a zoom resting near a boundary must not flip it back and forth. While the camera moves the step
 * rises only when the board would be shown at more than twice what it is painted at: zooming in, the board is
 * soft for a moment and sharpens when the camera rests, as a map does, and the gesture keeps its frames. At 50 %
 * and above it is 1, and nothing differs from before.
 */
export const RASTER_STEPS = [1, 0.5, 0.25, 0.125] as const;
const RASTER_FALL = 0.45;
export const RASTER_SOFT = 2;
export function rasterStep(scale: number, current: number, moving = false): number {
  let step = current;
  // up: the smallest step that still covers the zoom
  if (scale > step * (moving ? RASTER_SOFT : 1)) step = [...RASTER_STEPS].reverse().find((s) => s >= scale) ?? 1;
  // down: a step at a time, while the zoom is well under the next one
  for (const s of RASTER_STEPS) if (s < step && scale < step * RASTER_FALL && s >= scale) step = s;
  return step;
}

/**
 * WebKit always needs the step: Chromium paints most scaled-down layers at the size they're shown, and a step there
 * is a layout an ordinary board has no use for (an 80 ms frame in a pinch, measured 2026-12-07). WebKit is the Mac
 * app and Safari. A board past PAINTS_WHOLE needs it in Chromium too, below.
 */
export function paintsScaledLayersInFull(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  return /AppleWebKit\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua);
}

/**
 * The largest board (its own pixels, width times height) Chromium paints whole when drawn small. Its cards, wires and
 * lines are layers of their own, kept at full size, and past its memory for tiles it leaves the rest blank for good:
 * a grid of 35 sections (9,700 × 8,200) showed under half its cards, 25 seconds on, on a desktop graphics card
 * (2026-12-22). Past this the step is taken there as well, once the camera rests, so a zoom keeps its frames.
 */
export const PAINTS_WHOLE = 40_000_000;
export function largeBoardStep(scale: number, current: number, moving: boolean): number {
  return moving && scale <= current * RASTER_SOFT ? current : rasterStep(scale, current, moving);
}

export const camera: Camera = { x: 0, y: 0, scale: 0.5, left: 0, top: 0, width: 0, height: 0 };
const camListeners = new Set<(c: Camera) => void>();

// The viewport's rect is measured when it changes (a ResizeObserver, and window resizes), never per camera
// frame: reading it on every frame forced a layout of the whole board each time (≈390 ms of a pane opening
// on a 200-card board, measured in e2e/frames.spec.ts).
let tracked: HTMLElement | null = null;
let untrack = () => {};
function measureViewport(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  camera.left = r.left;
  camera.top = r.top;
  camera.width = r.width;
  camera.height = r.height;
}
function track(el: HTMLElement) {
  untrack();
  tracked = el;
  measureViewport(el);
  const remeasure = () => {
    if (tracked !== el) return;
    measureViewport(el);
    for (const fn of camListeners) fn(camera);
  };
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(remeasure);
  ro?.observe(el);
  window.addEventListener("resize", remeasure);
  untrack = () => {
    ro?.disconnect();
    window.removeEventListener("resize", remeasure);
    tracked = null;
  };
}

export function publishCamera(x: number, y: number, scale: number, el: HTMLElement | null) {
  camera.x = x;
  camera.y = y;
  camera.scale = scale;
  if (el && el !== tracked) track(el);
  for (const fn of camListeners) fn(camera);
}

export function onCamera(fn: (c: Camera) => void) {
  camListeners.add(fn);
  return () => {
    camListeners.delete(fn);
  };
}

// ---------- a camera that moves by itself (a watched build, timeline/BuildWatch.tsx), and a person's hand on it ----------

let drive: ((x: number, y: number, scale: number) => void) | null = null;
/** the viewport says how it is moved (GridViewport) */
export function setCameraDriver(fn: typeof drive) {
  drive = fn;
}
export function driveCamera(x: number, y: number, scale: number) {
  drive?.(x, y, scale);
}
const handListeners = new Set<() => void>();
/** a person moved the view: a drag, a wheel, a finger, a key, a framing they asked for */
export function noteHand() {
  for (const fn of handListeners) fn();
}
export function onHand(fn: () => void) {
  handListeners.add(fn);
  return () => void handListeners.delete(fn);
}

/** viewport-local px → grid world px */
export function toWorld(vx: number, vy: number) {
  return { x: (vx - camera.x) / camera.scale, y: (vy - camera.y) / camera.scale };
}

// ---------- local pointer, in world coords (throttled for awareness) ----------

const ptrListeners = new Set<(p: { x: number; y: number } | null) => void>();
let lastSent = 0;
let pending: ReturnType<typeof setTimeout> | null = null;
let latest: { x: number; y: number } | null = null;

export function publishPointer(vx: number | null, vy: number | null) {
  latest = vx === null || vy === null ? null : toWorld(vx, vy);
  const now = performance.now();
  const flush = () => {
    pending = null;
    lastSent = performance.now();
    for (const fn of ptrListeners) fn(latest);
  };
  if (now - lastSent > 50) flush();
  else if (!pending) pending = setTimeout(flush, 50 - (now - lastSent));
}

export function onPointer(fn: (p: { x: number; y: number } | null) => void) {
  ptrListeners.add(fn);
  return () => {
    ptrListeners.delete(fn);
  };
}
