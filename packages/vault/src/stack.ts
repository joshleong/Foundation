/**
 * Where each card of the wallet is. The stack fans down with the front card whole at its foot; one drawn
 * out stands at the top with its lines under it, and the rest drop into a pile at the bottom edge.
 */
export interface Place {
  y: number;
  scale: number;
}
export interface Laid {
  places: Place[];
  /** how tall the whole stack is; more than the room it has means it scrolls */
  height: number;
}
/** a card's head: what stays in sight of it in the stack, and the least of that a press can find */
export const HEAD = 56;
const HEAD_MIN = 48;
const PILE = 3;
const PILE_STEP = 8;
/** the pile's height at the foot, which an open card's lines end above */
export const PILE_ROOM = 44;

/** `n` cards back to front, each `card` tall, in `room`; `open` is the one drawn out */
export function lay(n: number, card: number, room: number, open: number | null): Laid {
  if (open === null) {
    const step = n < 2 ? 0 : Math.min(HEAD, Math.max(HEAD_MIN, (room - card) / (n - 1)));
    return { places: Array.from({ length: n }, (_, i) => ({ y: i * step, scale: 1 })), height: n ? (n - 1) * step + card : 0 };
  }
  const rest = n - 1;
  const places = Array.from({ length: n }, (_, i): Place => {
    if (i === open) return { y: 0, scale: 1 };
    // only the front few show an edge; the ones behind stand exactly under them
    const fromFront = Math.min(PILE - 1, rest - 1 - (i > open ? i - 1 : i));
    return { y: room - PILE_ROOM + (PILE - 1 - fromFront) * PILE_STEP, scale: 1 - fromFront * 0.03 };
  });
  return { places, height: room };
}

/** a drag let go: far enough or fast enough counts, up to draw a card out and down to put it back */
export function letGo(dy: number, speed: number, open: boolean): boolean {
  const toward = open ? 1 : -1;
  return dy * toward > 56 || (speed * toward > 0.5 && dy * toward > 12);
}
