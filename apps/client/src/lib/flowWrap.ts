/**
 * A Flow section's cards, wrapped like the words of a page (2026-12-14, Josh: "flow mode that like a website continues
 * to wrap things in the section and shows a flow of items much like a flex box css website").
 *
 * - Each card keeps its own size. They run left to right in the order given, `gap` apart, and a card that would pass
 *   the room's right edge starts the next row. A row is as tall as its tallest card; rows are `gap` apart.
 * - A card wider than the room stands alone on its row and runs past the edge (the section then draws smaller).
 * - A carried card lands at a slot: its place in the order. The slot under a point is the card whose middle the
 *   point is before, on the row the point is in; past a row's last card it is the slot after that card.
 *
 * Pure: sizes in, places out. Content px are from the room's top left.
 */

export interface FlowItem {
  id: string;
  w: number;
  h: number;
}
export interface FlowRow {
  y: number;
  h: number;
  /** the index, in the order given, of the row's first card and of the one after its last */
  from: number;
  to: number;
}
export interface Wrapped {
  pos: Map<string, { x: number; y: number }>;
  rows: FlowRow[];
  /** how far the cards reach */
  w: number;
  h: number;
}

/** lay `items` out in rows inside a room `width` wide whose left edge is at `x0` */
export function wrap(items: readonly FlowItem[], x0: number, width: number, gap: number): Wrapped {
  const pos = new Map<string, { x: number; y: number }>();
  const rows: FlowRow[] = [];
  let x = 0;
  let y = 0;
  let rowH = 0;
  let from = 0;
  let w = 0;
  items.forEach((it, i) => {
    if (i > from && x + it.w > width + 0.5) {
      rows.push({ y, h: rowH, from, to: i });
      y += rowH + gap;
      x = 0;
      rowH = 0;
      from = i;
    }
    pos.set(it.id, { x: x0 + x, y });
    w = Math.max(w, x + it.w);
    x += it.w + gap;
    rowH = Math.max(rowH, it.h);
  });
  if (items.length) rows.push({ y, h: rowH, from, to: items.length });
  return { pos, rows, w, h: items.length ? y + rowH : 0 };
}

/**
 * The slot a point is at, among cards already wrapped (the carried card not among them): 0 is before the first,
 * `items.length` after the last.
 */
export function slotAt(items: readonly FlowItem[], laid: Wrapped, gap: number, px: number, py: number): number {
  if (!laid.rows.length) return 0;
  // the row the point is in: each row owns half the gap above and below it; above the first is the first, below the last the last
  let row = laid.rows[laid.rows.length - 1];
  for (const r of laid.rows) {
    if (py < r.y + r.h + gap / 2) {
      row = r;
      break;
    }
  }
  for (let i = row.from; i < row.to; i++) {
    const p = laid.pos.get(items[i].id)!;
    if (px < p.x + items[i].w / 2) return i;
  }
  return row.to;
}

/** `items` with the one called `id` taken out and put in again at `slot` (counted without it) */
export function moved<T extends { id: string }>(items: readonly T[], id: string, slot: number, carried?: T): T[] {
  const me = items.find((it) => it.id === id) ?? carried;
  const rest = items.filter((it) => it.id !== id);
  if (!me) return rest;
  const at = Math.max(0, Math.min(rest.length, slot));
  return [...rest.slice(0, at), me, ...rest.slice(at)];
}

/**
 * A place in the order between two neighbours: the number a card is written with so it sorts between them
 * (`ObjectBaseDoc.flowAt`; only the order matters). `before` and `after` are the neighbours' own numbers.
 */
export function orderBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return 0;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}
