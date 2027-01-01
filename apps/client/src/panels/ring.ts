/**
 * How the people of a quiet huddle stand on its card (2026-12-28, Josh: "if there are a lot of people in the room and
 * the card is tall then perhaps they should start to wrap around the edges of the card in a circle"). A few people, or a
 * short card: one row along the foot. Many people on a tall card: round its edges, up both sides, open at the top where
 * the huddle's icon and its actions are. A function of the card's own size, never of how large it is drawn, so a zoom
 * moves no one.
 */
export interface Spot {
  /** where the feet are, in px from the card's top left */
  x: number;
  y: number;
  /** degrees the body leans in from upright: positive leans right (they stand at the left edge) */
  turn: number;
}
export type Arrangement = { kind: "row" } | { kind: "ring"; size: number; spots: Spot[] };

/** fewer than this stand in the row, however tall the card is */
export const RING_FROM = 9;
/** and a card shorter or narrower than this has no sides to stand along */
export const RING_HEIGHT = 560;
export const RING_WIDTH = 440;
/** how many a tall card shows before "Show all" */
export const RING_ROOM = 18;

const SIZE = { least: 46, most: 118 };
/** a shoulder's overlap: neighbours are this share of a figure apart */
const APART = 0.86;
/** the lean at the sides: past this a face is read lying down */
const LEAN = 58;

export const ringFits = (width: number, height: number) => height >= RING_HEIGHT && width >= RING_WIDTH && height >= width * 0.8;

/**
 * The spots are in the order they are given out: the middle of the foot first, then outward and up the sides in turn, so
 * whoever is seated first (you, then the agents, whose drawings end at the chest) stands upright at the foot.
 * `top` is kept clear above the highest of them.
 */
export function arrange(count: number, width: number, height: number, top = 120): Arrangement {
  if (count < RING_FROM || !ringFits(width, height)) return { kind: "row" };
  const bend = Math.min(width * 0.24, 170);
  const side = Math.max(0, height - bend - top);
  const arc = (Math.PI / 2) * bend;
  const foot = width - 2 * bend;
  const length = 2 * (side + arc) + foot;
  const size = Math.min(length / count / APART, width * 0.19, SIZE.most);
  if (size < SIZE.least) return { kind: "row" };
  // a few on a long edge stand together at the foot, not spread thin
  const step = Math.min(length / count, size * 1.12);
  const at = (d: number): Spot => {
    const s = Math.sign(d), far = Math.abs(d);
    const mid = width / 2;
    if (far <= foot / 2) return { x: mid + d, y: height, turn: -s * LEAN * 0.2 * (far / Math.max(1, foot / 2)) };
    const round = far - foot / 2;
    if (round <= arc) {
      const a = round / bend;
      return { x: mid + s * (foot / 2 + Math.sin(a) * bend), y: height - bend + Math.cos(a) * bend, turn: -s * LEAN * (0.2 + 0.8 * (round / arc)) };
    }
    return { x: s > 0 ? width : 0, y: height - bend - (round - arc), turn: -s * LEAN };
  };
  const spots = Array.from({ length: count }, (_, i) => at((i - (count - 1) / 2) * step));
  const middle = (count - 1) / 2;
  const order = spots.map((_, i) => i).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b);
  return { kind: "ring", size, spots: order.map((i) => spots[i]) };
}
