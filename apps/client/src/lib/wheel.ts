import { looksLikeTrackpad, type WheelLike as TimedWheel } from "./wheelKind";

export type WheelLike = Omit<TimedWheel, "timeStamp">;
type WheelAction = "zoom" | "pan";
export type WheelMode = WheelAction | "auto";
const KEY = "foundation-wheel";

export function wheelMode(): WheelMode {
  try {
    const mode = localStorage.getItem(KEY);
    if (mode === "pan" || mode === "zoom") return mode;
  } catch { /* private window */ }
  return "auto";
}

export function setWheelMode(m: WheelMode) {
  try {
    localStorage.setItem(KEY, m);
  } catch { /* private window */ }
}

// Keep the stream through its glide. Only a first coarse pixel step can be either a notch or a fast swipe.
export const GESTURE_GAP_MS = 160;
export const NOTCH_WAIT_MS = 24;

export interface WheelGesture {
  until: number;
  owner: "grid" | "card";
  plain: WheelAction | null;
}

export function newGesture(): WheelGesture {
  return { until: -Infinity, owner: "grid", plain: null };
}

export function touchGesture(g: WheelGesture, now: number): boolean {
  const fresh = now > g.until;
  g.until = now + GESTURE_GAP_MS;
  if (fresh) {
    g.plain = null;
    g.owner = "grid";
  }
  return fresh;
}

export function gestureAction(g: WheelGesture, e: WheelLike, mode: WheelMode): WheelAction | "wait" {
  if (e.ctrlKey || e.metaKey) return "zoom";
  if (e.shiftKey) return "pan";
  if (g.plain) return g.plain;
  if (mode === "pan" || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return (g.plain = "pan");
  if (mode === "zoom" || e.deltaMode !== 0) return (g.plain = "zoom");
  if (looksLikeTrackpad(e)) return (g.plain = "pan");
  return "wait";
}
