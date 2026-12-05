/**
 * When a value last arrived on an output port, as this window saw it (2026-12-04, Josh: "focus our design on
 * the moving and representation of data"). A wire's packets used to run for as long as its source held a value,
 * which says the value exists, not that it moved. Here a delivery is a change: a port's value differs from the
 * one this window last saw. What a board already held when it was opened is not a delivery.
 *
 * Pure but for its two maps, so it's tested (test/deliveries.test.ts) and the design page can drive it.
 */

/** how long a wire's packets run after a delivery */
export const SENDING_MS = 2400;

interface Seen {
  value: unknown;
  /** when it last changed here; absent for a value the board already held when it was opened */
  at?: number;
}

const seen = new Map<string, Seen>();
let scope: string | null = null;

const keyOf = (panel: string, port: string) => `${panel}\u0000${port}`;

/** the same value, by what it holds: a board sync rebuilds a card's outputs without changing them */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Look at every card's outputs; true when some port's value arrived just now. `board` names the grid being
 * looked at: the first look at a grid only takes stock, and so does every look while it is still loading
 * (`settled` false: this device's copy first, then the server's answer, are what it held, not news).
 */
export function noteOutputs(board: string, panels: Record<string, { outputs?: Record<string, unknown> }>, now: number, settled = true): boolean {
  let first = !settled;
  if (scope !== board) {
    first = true;
    scope = board;
    seen.clear();
  }
  let arrived = false;
  for (const [id, p] of Object.entries(panels)) {
    if (!p.outputs) continue;
    for (const [port, value] of Object.entries(p.outputs)) {
      if (value === undefined) continue;
      const k = keyOf(id, port);
      const was = seen.get(k);
      if (was && same(was.value, value)) {
        was.value = value;
        continue;
      }
      seen.set(k, first ? { value } : { value, at: now });
      if (!first) arrived = true;
    }
  }
  return arrived;
}

/** when this port's value last arrived here, or undefined if it hasn't changed since the grid was opened */
export function arrivedAt(panel: string, port: string): number | undefined {
  return seen.get(keyOf(panel, port))?.at;
}

/** its packets are running: a value arrived within SENDING_MS */
export function isSending(panel: string, port: string, now: number): boolean {
  const at = arrivedAt(panel, port);
  return at !== undefined && now - at < SENDING_MS;
}

/** "arrived 12 s ago", in seconds while it's fresh so a person sees it count */
export function arrivedWords(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 2) return "arrived just now";
  if (s < 60) return `arrived ${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `arrived ${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `arrived ${h} h ago` : `arrived ${Math.round(h / 24)} d ago`;
}
