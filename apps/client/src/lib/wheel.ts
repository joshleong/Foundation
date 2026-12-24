import { IS_MAC } from "./keys";
import { looksLikeTrackpad, type WheelLike as TimedWheel } from "./wheelKind";

export type WheelLike = Omit<TimedWheel, "timeStamp">;
type WheelAction = "zoom" | "pan";
export type WheelMode = WheelAction | "auto";
const KEY = "foundation-wheel";

/**
 * What the wheel does until someone chooses (Settings → General). A wheel zooms (2026-11-18, 2026-12-20, Josh:
 * "scroll-wheel should be zoom"). A Mac is used by its trackpad, where the same setting made every up or down swipe
 * a zoom and every sideways one a pan (2026-12-22, Josh: "the two finger pan gets caught on zoom sometimes"): there
 * two fingers pan, and a pinch or a mouse's wheel zooms.
 */
export const defaultWheelMode = (mac = IS_MAC): WheelMode => (mac ? "auto" : "zoom");

export function wheelMode(): WheelMode {
  try {
    const mode = localStorage.getItem(KEY);
    if (mode === "pan" || mode === "auto" || mode === "zoom") return mode;
  } catch { /* private window */ }
  return defaultWheelMode();
}

export function setWheelMode(m: WheelMode) {
  try {
    localStorage.setItem(KEY, m);
  } catch { /* private window */ }
}

// Keep the stream through its glide. Only a first coarse pixel step can be either a notch or a fast swipe.
export const GESTURE_GAP_MS = 160;
export const NOTCH_WAIT_MS = 24;

/**
 * How far a pinch has to go to break into a pan, as a log of its scale (about 8 %), and how fast what it has gone is
 * forgotten. Two fingers panning never keep exactly their distance, and macOS reports the drift as a pinch.
 */
export const PINCH_BREAKS = 0.08;
const DRIFT_FADES_MS = 250;

export interface WheelGesture {
  until: number;
  owner: "grid" | "card";
  plain: WheelAction | null;
  /** `plain` was guessed from one coarse step: a trackpad's step after it corrects it */
  guessed: boolean;
  /** two fingers were panning until then */
  panUntil: number;
  /** a pinch while they pan: how far it has drifted, when that was, and whether it has broken through */
  pinch: { drift: number; at: number; on: boolean };
}

const noPinch = () => ({ drift: 0, at: -Infinity, on: false });

export function newGesture(): WheelGesture {
  return { until: -Infinity, owner: "grid", plain: null, guessed: false, panUntil: -Infinity, pinch: noPinch() };
}

/** `now` is the event's own time: a frame that stalls delivers a swipe late, and it is still one swipe */
export function touchGesture(g: WheelGesture, now: number): boolean {
  const fresh = now > g.until;
  g.until = Math.max(g.until, now + GESTURE_GAP_MS);
  if (fresh) {
    g.plain = null;
    g.guessed = false;
    g.owner = "grid";
    g.pinch = noPinch();
  }
  return fresh;
}

/** one coarse step stood alone: call it a notch, or a swipe's first step, until the next one says otherwise */
export function guessGesture(g: WheelGesture, action: WheelAction) {
  g.plain = action;
  g.guessed = true;
}

/** a mouse's wheel on macOS turns in tenths of a line: 4.000244140625 px and its multiples, never a whole number */
const macNotch = (e: WheelLike) => {
  const n = Math.abs(e.deltaY) / 4;
  return e.deltaMode === 0 && e.deltaX === 0 && n >= 1 && !Number.isInteger(e.deltaY) && Math.abs(n - Math.round(n)) < 1e-3;
};

export function gestureAction(g: WheelGesture, e: WheelLike, mode: WheelMode): WheelAction | "wait" {
  if (e.ctrlKey || e.metaKey) return "zoom";
  if (e.shiftKey) return "pan";
  const fingers = looksLikeTrackpad(e) && !macNotch(e);
  if (g.plain && !(g.guessed && fingers)) return g.plain;
  g.guessed = false;
  if (mode === "pan" || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return (g.plain = "pan");
  if (mode === "zoom" || e.deltaMode !== 0 || macNotch(e)) return (g.plain = "zoom");
  if (fingers) return (g.plain = "pan");
  return "wait";
}

/** two fingers just panned */
export function notePan(g: WheelGesture, now: number) {
  g.panUntil = now + GESTURE_GAP_MS;
}

/** a pinch begins with nothing behind it */
export function startPinch(g: WheelGesture) {
  g.pinch = noPinch();
}

/**
 * How much of a pinch's step to zoom by. On its own a pinch follows the fingers. While they pan it is held (1) until
 * it has gone PINCH_BREAKS within a moment, and starts from there, so the grid never jumps by what was held back.
 */
export function pinchStep(g: WheelGesture, ratio: number, now: number): number {
  const p = g.pinch;
  if (p.on || now > g.panUntil) {
    p.on = true;
    return ratio;
  }
  p.drift = p.drift * Math.exp(-Math.max(0, now - p.at) / DRIFT_FADES_MS) + Math.log(ratio);
  p.at = now;
  p.on = Math.abs(p.drift) >= PINCH_BREAKS;
  return 1;
}
