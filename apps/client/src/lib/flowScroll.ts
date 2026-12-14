/**
 * How far a Flow section is scrolled (2026-12-14, Josh: "you are able to scroll through things in the flow mode
 * panel, show the affordance for ctrl+scroll if there are items off section, and show a custom scroll bar as well").
 *
 * This window's own, never synced: two people on one grid read the same flow at their own place in it. It lives
 * outside the store, so a turn of the wheel renders nothing: the section that owns the flow moves it on the
 * compositor (components/FlowScroll.tsx), gliding on a spring, and whoever needs a card's place on screen (a wire, a drop) reads
 * `flowScrollOf`. In content px of the section, 0 at the top; the store clamps it to what the flow runs past
 * (store.scrollFlow).
 */

/** where each section's flow is going, and where it is drawn right now (the section glides it there on a spring) */
const goal = new Map<string, number>();
const shown = new Map<string, number>();
/** the sections whose flow something on screen glides: anywhere else it is where it is going at once */
const glided = new Set<string>();
/** what changed: where it is going (glide there), where it is going at once (no glide), or where it is drawn */
export type FlowScrollEvent = "goal" | "jump" | "shown";
const subs = new Set<(sectionId: string, what: FlowScrollEvent) => void>();
const tell = (id: string, what: FlowScrollEvent) => subs.forEach((f) => f(id, what));

/** where the flow is drawn now: what a wire, a drop or a hit test reads */
export const flowScrollOf = (sectionId: string): number => shown.get(sectionId) ?? 0;
/** where it is going */
export const flowScrollGoal = (sectionId: string): number => goal.get(sectionId) ?? 0;

/** `jump`: it is there at once (a card revealed for the camera to frame: the camera does the gliding) */
export function setFlowScroll(sectionId: string, y: number, jump = false) {
  const next = Math.max(0, y);
  if (Math.abs(flowScrollGoal(sectionId) - next) < 0.01 && !(jump && Math.abs(flowScrollOf(sectionId) - next) >= 0.01)) return;
  if (next === 0) goal.delete(sectionId);
  else goal.set(sectionId, next);
  tell(sectionId, jump ? "jump" : "goal");
  if (jump || !glided.has(sectionId)) showFlowScroll(sectionId, next);
}

/** the section drew its flow here (a frame of its glide) */
export function showFlowScroll(sectionId: string, y: number) {
  if (Math.abs(flowScrollOf(sectionId) - y) < 0.01) return;
  if (y === 0) shown.delete(sectionId);
  else shown.set(sectionId, y);
  tell(sectionId, "shown");
}

/** a section on screen glides its own flow from here on (until the returned function is called) */
export function glideFlowScroll(sectionId: string): () => void {
  glided.add(sectionId);
  return () => {
    glided.delete(sectionId);
    showFlowScroll(sectionId, flowScrollGoal(sectionId));
  };
}

export function onFlowScroll(f: (sectionId: string, what: FlowScrollEvent) => void): () => void {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

/**
 * Ctrl is down on the keyboard. A trackpad's pinch also arrives as a wheel with `ctrlKey`, with no key pressed:
 * that one still zooms the grid, so only a held key scrolls a Flow section (lib/wheel.ts stopped guessing the
 * device from the wheel's steps; a key that is down is not a guess).
 */
let ctrlDown = false;
export const ctrlHeld = () => ctrlDown;

if (typeof window !== "undefined") {
  const read = (e: KeyboardEvent) => {
    ctrlDown = e.ctrlKey;
  };
  window.addEventListener("keydown", read, true);
  window.addEventListener("keyup", read, true);
  window.addEventListener("blur", () => {
    ctrlDown = false;
  });
}

// ---------- the hint ----------

export const FLOW_HINT_KEY = "foundation-flow-scroll-hint";
/** scrolls of a Flow section after which its hint no longer names the key */
export const FLOW_LEARNED = 3;

/** wheels closer together than this are one scroll */
const ONE_SCROLL = 600;

/** how many times this person has scrolled a Flow section, as kept on this device (pure) */
export function readFlowWheels(raw: string | null | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

let used: number | null = null;
let lastWheel = -Infinity;
export function flowWheelsUsed(): number {
  if (used !== null) return used;
  try {
    used = readFlowWheels(localStorage.getItem(FLOW_HINT_KEY));
  } catch {
    used = 0;
  }
  return used;
}

/** the wheel scrolled a Flow section at `now`: once it has a few times, the foot's hint stops naming the key */
export function noteFlowWheel(now: number) {
  const fresh = now - lastWheel > ONE_SCROLL;
  lastWheel = now;
  if (!fresh || flowWheelsUsed() >= FLOW_LEARNED) return;
  used = flowWheelsUsed() + 1;
  try {
    localStorage.setItem(FLOW_HINT_KEY, String(used));
  } catch {
    /* private window: it lasts as long as the page */
  }
}
