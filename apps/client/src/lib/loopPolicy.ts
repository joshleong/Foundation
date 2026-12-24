/**
 * Which looping videos on the screen play (2026-12-23). One rule for every one of them, a page card's recording of
 * itself and a video card alike: on screen, wide enough to read, and among the few nearest the middle. The rest show
 * their still. Pure, so it is tested as one (test/loop-policy.test.ts); lib/loops.ts measures and applies it.
 */

export interface LoopCard {
  id: string;
  /** any of it is on the screen */
  on: boolean;
  /** how wide it is drawn on the screen, in CSS pixels */
  width: number;
  /** how far it is from the middle of the screen (middleDistance) */
  distance: number;
  /** it plays now */
  playing: boolean;
  /** this person's own press on it: true plays it, false pauses it; unset, it plays if `auto` */
  asked?: boolean;
  /** it plays by itself (a video card someone stopped doesn't) */
  auto?: boolean;
}

export interface LoopRule {
  /** how many play at once */
  max: number;
  /** drawn narrower than this, a loop is a still */
  minWidth: number;
  /** this person asks for less motion: only what they press plays */
  reduced: boolean;
}

/** six at once: see docs/evidence/2026-12-23_page-loops for what more cost */
export const LOOPS_AT_ONCE = 6;
export const LOOP_MIN_WIDTH = 200;

/** a loop that plays keeps its turn until it is this much smaller, or another is this much nearer the middle */
const KEEP = 0.85;

export function chooseLoops(cards: readonly LoopCard[], rule: LoopRule): Set<string> {
  const near = (c: LoopCard) => c.distance * (c.playing ? KEEP : 1);
  return new Set(
    cards
      .filter((c) => c.on && c.width >= rule.minWidth * (c.playing ? KEEP : 1) && (c.asked ?? (c.auto !== false && !rule.reduced)))
      // one a person pressed comes before one that plays by itself
      .sort((a, b) => Number(b.asked === true) - Number(a.asked === true) || near(a) - near(b) || (a.id < b.id ? -1 : 1))
      .slice(0, rule.max)
      .map((c) => c.id),
  );
}

/** from the middle of the screen to the nearest of a card, so a wide card across the middle is at 0; its own middle settles a tie */
export function middleDistance(r: { left: number; top: number; right: number; bottom: number }, vw: number, vh: number): number {
  const [x, y] = [vw / 2, vh / 2];
  const edge = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  return edge + Math.hypot((r.left + r.right) / 2 - x, (r.top + r.bottom) / 2 - y) / 100;
}
