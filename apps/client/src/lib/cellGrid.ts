/**
 * A Grid section's cells, and the rules a card follows in them (protocol layout.ts says why; 2026-12-13, Josh: "images
 * and notes should be pushing each other out of the way about the same for their size … if there is a particularly
 * large item on the right, perhaps a small item can't push a larger item out of the way and cause a re-flow").
 *
 * - The room is cut into `cols` equal cells, rows as tall as a cell is wide. A card covers whole cells: its span is
 *   its own size rounded to cells (at least one, at most the width); a table, a Text and a minimized card keep their
 *   own size and take every cell they reach, so none lies over its neighbour.
 * - A card stands at the cell it was put in. Nothing moves on its own: no card closes up a gap another left.
 * - A card never put anywhere takes the first free place that fits it (top to bottom, left to right), in the order
 *   given: a new card fills the first gap.
 * - A carried card lands at the cell under it. A card it would cover moves straight down, by just enough to clear it,
 *   if it is no bigger (in cells) than the carried one; a bigger card never moves, and the carried card takes the
 *   nearest place where it covers none bigger than itself. What a moved card then covers moves down in turn.
 *
 * `fixed` (optional): cells something else stands on and nobody moves (on the Beta line, a card a room left floating
 * at its own place); the cards keep clear of them.
 *
 * Pure: sizes and places in, places out. Content px are from the room's top left; cells count from 0.
 */
import { LAYOUT_CELL_AUTO, LAYOUT_GAP_DEFAULT, type GridPlace, type QuickHow, type SectionLayout } from "@foundation/protocol";
import { wrap } from "./flowWrap";

export interface GridSpec {
  /** the room's left edge (content px): past a column docked to the left side */
  x0: number;
  cols: number;
  /** a cell's width and height, content px */
  cell: number;
  gap: number;
}
export interface Cell extends GridPlace {
  /** span, in cells */
  w: number;
  h: number;
}
export interface Item {
  id: string;
  w: number;
  h: number;
  /** where it was put (none: the first free place) */
  at?: GridPlace;
  /** a table that only just reaches its last column: a card put there steps one cell to the right, if it can */
  spills?: boolean;
}

export const pitchOf = (s: GridSpec) => s.cell + s.gap;

/** the cells a room this wide is cut into, by the section's layout */
export function gridSpec(x0: number, roomW: number, layout?: SectionLayout): GridSpec {
  const gap = layout?.gap ?? LAYOUT_GAP_DEFAULT;
  const n = layout?.columns;
  if (n) return { x0, cols: n, gap, cell: Math.max(24, (roomW - gap * (n - 1)) / n) };
  return { x0, gap, cell: LAYOUT_CELL_AUTO, cols: Math.max(1, Math.floor((roomW + gap) / (LAYOUT_CELL_AUTO + gap))) };
}

/** how many cells a length takes (rounded: a card snaps to the nearest whole cell), at least one */
export const spanOf = (px: number, s: GridSpec, max = Infinity) => Math.max(1, Math.min(max, Math.round((px + s.gap) / pitchOf(s))));
/** how many cells a length reaches into (rounded up: what stands in them is clear of its neighbours), at least one */
export const reachOf = (px: number, s: GridSpec) => Math.max(1, Math.ceil((px + s.gap) / pitchOf(s) - 1e-6));
/** the length of that many cells, the gaps between them included */
export const spanPx = (n: number, s: GridSpec) => n * s.cell + (n - 1) * s.gap;
/** a cell's rectangle in content px */
export const rectOf = (c: Cell, s: GridSpec) => ({ x: s.x0 + c.c * pitchOf(s), y: c.r * pitchOf(s), w: spanPx(c.w, s), h: spanPx(c.h, s) });

/** the cells a rectangle in content px reaches (a card standing at its own place, which the cells keep clear of) */
export function cellsUnder(r: { x: number; y: number; w: number; h: number }, s: GridSpec): Cell {
  const p = pitchOf(s);
  const c = Math.max(0, Math.floor((r.x - s.x0) / p));
  const rr = Math.max(0, Math.floor(r.y / p));
  return { c, r: rr, w: Math.max(1, Math.ceil((r.x + r.w - s.x0 + s.gap / 2) / p) - c), h: Math.max(1, Math.ceil((r.y + r.h + s.gap / 2) / p) - rr) };
}

/** the cell a card's top left at (x, y) snaps to, kept inside the columns for a card `w` cells wide */
export function cellAtPx(x: number, y: number, s: GridSpec, w = 1): GridPlace {
  return { c: Math.max(0, Math.min(s.cols - Math.min(w, s.cols), Math.round((x - s.x0) / pitchOf(s)))), r: Math.max(0, Math.round(y / pitchOf(s))) };
}

const overlaps = (a: Cell, b: Cell) => a.c < b.c + b.w && b.c < a.c + a.w && a.r < b.r + b.h && b.r < a.r + a.h;
const area = (a: { w: number; h: number }) => a.w * a.h;

/** the first place (top to bottom, left to right) a w×h card fits among `taken` */
export function firstFree(taken: Cell[], cols: number, w: number, h: number): GridPlace {
  w = Math.min(w, cols);
  for (let r = 0; r < 10_000; r++)
    for (let c = 0; c + w <= cols; c++) {
      const at = { c, r, w, h };
      if (!taken.some((t) => overlaps(t, at))) return { c, r };
    }
  return { c: 0, r: 0 };
}

/** a card moved straight down from where it is until it covers none of `taken` */
function downClear(x: Cell, taken: Cell[]): Cell {
  let r = x.r;
  for (let guard = 0; guard < 10_000; guard++) {
    const hit = taken.filter((t) => overlaps(t, { ...x, r }));
    if (!hit.length) break;
    r = Math.max(...hit.map((t) => t.r + t.h));
  }
  return { ...x, r };
}

/** a card put against the last column of a table that spills into it, one cell to the right; null when that isn't all that is in its way */
function besideSpill(x: Cell, taken: Cell[], spills: Set<Cell>, cols: number): Cell | null {
  const hit = taken.filter((t) => overlaps(t, x));
  const right = { ...x, c: x.c + 1 };
  if (!hit.length || right.c + right.w > cols || hit.some((t) => !spills.has(t) || t.c + t.w - 1 !== x.c)) return null;
  return taken.some((t) => overlaps(t, right)) ? null : right;
}

/**
 * Where every card stands: those put somewhere at their cell (in the order given; one that lands on another, as two
 * people's moves at once can leave them, moves down clear of it, and one a table spills onto steps beside it), then
 * the rest in the first free place that fits.
 */
export function arrange(items: Item[], cols: number, fixed: Cell[] = []): Map<string, Cell> {
  const out = new Map<string, Cell>();
  const taken: Cell[] = [...fixed];
  const spills = new Set<Cell>();
  const put = items.filter((i) => i.at && i.at.c + Math.min(i.w, cols) <= cols);
  for (const i of put.sort((a, b) => a.at!.r - b.at!.r || a.at!.c - b.at!.c)) {
    const own = { ...i.at!, w: Math.min(i.w, cols), h: i.h };
    const aside = besideSpill(own, taken, spills, cols);
    const at = aside ?? downClear(own, taken);
    out.set(i.id, at);
    taken.push(at);
    // one that stepped aside now reaches one column further too: the next along steps with it
    if (i.spills || aside) spills.add(at);
  }
  for (const i of items) {
    if (out.has(i.id)) continue;
    const w = Math.min(i.w, cols);
    const at = { ...firstFree(taken, cols, w, i.h), w, h: i.h };
    out.set(i.id, at);
    taken.push(at);
  }
  return out;
}

/**
 * A card carried to `to` among cards standing at `cells`: where it lands, and where every other card then stands.
 * It lands at `to` unless that covers a card bigger than it; then at the nearest place that covers none.
 */
export function carryTo(cells: Map<string, Cell>, id: string, size: { w: number; h: number }, to: GridPlace, cols: number, fixed: Cell[] = []): { at: Cell; cells: Map<string, Cell> } {
  const w = Math.min(size.w, cols);
  const others = [...cells].filter(([k]) => k !== id);
  // what never moves: a card bigger than the carried one, and the places `fixed` holds
  const legal = (p: GridPlace) => !others.some(([, o]) => area(o) > area({ w, h: size.h }) && overlaps(o, { ...p, w, h: size.h })) && !fixed.some((f) => overlaps(f, { ...p, w, h: size.h }));
  let at: GridPlace = { c: Math.max(0, Math.min(cols - w, to.c)), r: Math.max(0, to.r) };
  if (!legal(at)) {
    // the nearest legal place: rings outward from where it was aimed, nearer rows first
    let best: GridPlace | null = null;
    let d = Infinity;
    const bottom = Math.max(0, ...others.map(([, o]) => o.r + o.h));
    for (let r = 0; r <= bottom + 1; r++)
      for (let c = 0; c + w <= cols; c++) {
        const dd = (c - at.c) ** 2 + 1.2 * (r - at.r) ** 2;
        if (dd < d && legal({ c, r })) {
          d = dd;
          best = { c, r };
        }
      }
    at = best ?? { c: 0, r: bottom };
  }
  const me: Cell = { ...at, w, h: size.h };
  const out = new Map<string, Cell>([[id, me]]);
  const taken: Cell[] = [me, ...fixed];
  for (const [k, o] of others.sort((a, b) => a[1].r - b[1].r || a[1].c - b[1].c)) {
    const now = downClear(o, taken);
    out.set(k, now);
    taken.push(now);
  }
  return { at: me, cells: out };
}

/** every card packed up in reading order, nothing left between them (Tidy) */
export function tidy(cells: Map<string, Cell>, cols: number): Map<string, Cell> {
  const order = [...cells].sort((a, b) => a[1].r - b[1].r || a[1].c - b[1].c);
  return arrange(order.map(([id, c]) => ({ id, w: c.w, h: c.h })), cols);
}

/**
 * Where a group of cards put down together stands: side by side, one under another, or packed, in the order given, as
 * one block in the first rows that are clear of `fixed` (the cards already there, which stay where they are).
 */
export function block(items: Item[], cols: number, how: QuickHow, fixed: Cell[] = []): Map<string, Cell> {
  const sized = items.map((i) => ({ id: i.id, w: Math.min(i.w, cols), h: i.h }));
  let own: Map<string, Cell>;
  if (how === "pack") own = arrange(sized, cols);
  else {
    // a column is rows with room for one
    const { pos } = wrap(sized, 0, how === "column" ? 0 : cols, 0);
    own = new Map(sized.map((i) => [i.id, { c: pos.get(i.id)!.x, r: pos.get(i.id)!.y, w: i.w, h: i.h }]));
  }
  const cells = [...own.values()];
  let down = 0;
  // each step passes the foot of a card in the way, so it ends below the last of them
  for (;;) {
    const hit = fixed.filter((f) => cells.some((x) => overlaps({ ...x, r: x.r + down }, f)));
    if (!hit.length) return new Map([...own].map(([id, x]) => [id, { ...x, r: x.r + down }]));
    down = Math.min(...hit.map((f) => f.r + f.h));
  }
}
