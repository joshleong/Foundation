/**
 * What presenting stops at (2026-12-11, Josh: "Advancing in presentation mode through section should go through each
 * item, and allow to go into a stack if needed but will advance through top level items in the section").
 *
 * A grid is its sections in reading order; a section is itself, then each card that lies in it, in reading order. A
 * pile is one card: going on goes past it, and its pictures are a step in (Enter), never a stop of their own.
 * Pure: shell/Present.tsx moves the camera, the tests read this.
 */

/** where the presentation is: a section, and which of its cards (-1: the section itself) */
export interface Stop {
  s: number;
  c: number;
}

export interface Placed {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** as read: by row, then across. Cards are of one row when the later one's middle is above the row's foot */
export function readingOrder<T extends Placed>(cards: readonly T[]): T[] {
  const left = [...cards].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: T[] = [];
  while (left.length) {
    const head = left[0];
    const row = left.filter((c) => c.y + Math.min(c.h, head.h) / 2 <= head.y + head.h && c.y < head.y + head.h / 2);
    out.push(...row.sort((a, b) => a.x - b.x || a.y - b.y));
    for (const c of row) left.splice(left.indexOf(c), 1);
  }
  return out;
}

/** the stop after this one, or before: through a section's cards, then on to the next section; round at the ends */
export function nextStop(at: Stop, by: 1 | -1, cards: readonly number[]): Stop {
  const n = cards.length;
  if (!n) return at;
  if (by > 0) return at.c + 1 < (cards[at.s] ?? 0) ? { s: at.s, c: at.c + 1 } : { s: (at.s + 1) % n, c: -1 };
  if (at.c >= 0) return { s: at.s, c: Math.min(at.c, cards[at.s] ?? 0) - 1 };
  const s = (at.s - 1 + n) % n;
  return { s, c: (cards[s] ?? 0) - 1 };
}
