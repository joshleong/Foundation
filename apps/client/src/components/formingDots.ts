/**
 * The dots a wait is drawn with (Loading.tsx): a small piece of the grid's own paper, forming. Ripples cross it, and
 * each leaves the dots standing in another shape: a section, a wire between two cards, a chart. Which shapes, in what
 * order and from where each ripple starts are read from the words it stands over: the same words, the same dots.
 *
 * Everything here is a number from a place and a time, so a test can hold it. A place is -1 to 1 across the figure.
 */
export const SHAPES = ["ring", "section", "diamond", "plus", "sections", "wire", "chart", "wave"] as const;
export type Shape = (typeof SHAPES)[number];

export interface Figure {
  order: Shape[];
  /** where each shape's ripple starts */
  from: Array<[number, number]>;
  /** the chart's five bars, 0 to 1 */
  bars: number[];
}

/** a shape's turn, in seconds */
export const TURN = 2.4;
/** how far a ripple travels in a second, and how wide it is */
const SPEED = 1.9;
const WIDTH = 0.34;

export function figureOf(words: string): Figure {
  let seed = 2166136261;
  for (const c of words) seed = Math.imul(seed ^ c.codePointAt(0)!, 16777619);
  const roll = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = [...SHAPES];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  // the first ripple starts in the middle, where the grid begins to form
  const from = order.map((_, i): [number, number] => (i ? [roll() * 1.6 - 0.8, roll() * 1.6 - 0.8] : [0, 0]));
  return { order, from, bars: [0, 1, 2, 3, 4].map(() => 0.25 + roll() * 0.75) };
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const box = (x: number, y: number, cx: number, cy: number, w: number, h: number) => Math.max(Math.abs(x - cx) - w, Math.abs(y - cy) - h);

/** how full the dot at (x, y) is in a shape; `cell` is the distance between two dots */
export function inShape(shape: Shape, x: number, y: number, cell: number, bars: number[], t = 0): number {
  const line = (d: number) => clamp(1.2 - Math.abs(d) / (cell * 0.75));
  const fill = (d: number) => clamp(1 - d / cell);
  switch (shape) {
    case "ring":
      return line(Math.hypot(x, y) - 0.92);
    case "section":
      return line(box(x, y, 0, 0, 1, 1));
    case "diamond":
      return line((Math.abs(x) + Math.abs(y) - 1) * Math.SQRT1_2);
    case "plus":
      return fill(Math.min(box(x, y, 0, 0, 1, 0), box(x, y, 0, 0, 0, 1)));
    case "sections":
      // one tall, two beside it, a dot's row between them
      return Math.abs(x) <= 1 && Math.abs(y) <= 1 && Math.abs(x) > cell / 2 && (x < 0 || Math.abs(y) > cell / 2) ? 1 : 0;
    case "wire":
      return Math.max(fill(Math.hypot(x + 0.8, y + 0.6) - 0.22), fill(Math.hypot(x - 0.8, y - 0.6) - 0.22), Math.abs(x) < 0.8 ? line((y - 0.6 * Math.sin((x / 0.8) * (Math.PI / 2))) * 0.8) : 0);
    case "chart": {
      // five columns, each on the dots nearest its place
      const i = Math.round((x + 1) * 2);
      return i >= 0 && i < bars.length && Math.abs(x + 1 - i / 2) < cell / 2 ? clamp((y - 1 + bars[i] * 2) / cell + 0.5) : 0;
    }
    case "wave":
      return line((y - 0.6 * Math.sin(x * 3 + t * 2.2)) * 0.7);
  }
}

/** how much of the grid is there yet at this distance from the middle: it forms outward from it */
export const formed = (d: number, t: number) => ease((t * 2.4 - d) / 0.7);

/** a ripple that started `age` seconds ago, where it has travelled to */
export const ripple = (d: number, age: number) => (age < 0 ? 0 : Math.exp(-(((d - age * SPEED) / WIDTH) ** 2)) * clamp(1.3 - age * 0.75));

/** the dot at (x, y), `t` seconds in: 0 is the paper's own dot, 1 as large as they get */
export function dotAt(f: Figure, x: number, y: number, cell: number, t: number): number {
  const turn = Math.max(0, Math.floor(t / TURN));
  const age = t - turn * TURN;
  const at = turn % f.order.length;
  const d = Math.hypot(x - f.from[at][0], y - f.from[at][1]);
  // behind the ripple stands the new shape, ahead of it still the last one
  const passed = ease((age * SPEED - d) / WIDTH + 0.5);
  const near = Math.abs(x) <= 1 + cell / 2 && Math.abs(y) <= 1 + cell / 2;
  const now = near && passed > 0 ? inShape(f.order[at], x, y, cell, f.bars, t) : 0;
  const last = near && passed < 1 && turn > 0 ? inShape(f.order[(turn - 1) % f.order.length], x, y, cell, f.bars, t) : 0;
  return clamp(Math.max(last + (now - last) * passed, ripple(d, age) * 0.7));
}
