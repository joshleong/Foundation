/**
 * The organized section's flow, as a pure function of sizes and a layout (protocol layout.ts, SectionLayout).
 *
 * Why flex-like and not a grid of equal slots: a section's cards keep sizes of their own (a 600 px table beside a
 * 220 px note, a picture's own shape), and an equal-slot grid either shrinks them or leaves holes the width of the
 * widest. A flow keeps every card its size, and with the layout unset it is exactly the packing sections always had
 * (left to right, wrapping, 26 apart), so no board reflows. Where a person wants a real lattice of places, `columns`
 * cuts the room into equal tracks: a card starts on a track and spans as many as its width needs, and the places it
 * can take are the tracks' cells. Down (`dir: "column"`) with columns, each card takes the shortest track (masonry).
 *
 * Boxes come in flow order and their places come back in that order. `blocked` are rectangles the flow keeps clear of
 * (cards floating on the section, locked into the grid). Everything is content px, from the room's top left.
 */
import { LAYOUT_GAP_DEFAULT, type SectionLayout } from "@foundation/protocol";

export interface Box {
  w: number;
  h: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** where the flow runs: between x0 and limit across, and down to `height` (Infinity: as far as it needs) */
export interface Room {
  x0: number;
  limit: number;
  height: number;
}
export interface Packed {
  /** each box's top left, in the order given */
  pos: { x: number; y: number }[];
  /** each line the flow filled: a shelf across the room (row), or a column down it (column) */
  lines: Rect[];
  /** the equal tracks the room is cut into (columns set), else none */
  tracks: { x: number; w: number }[];
  /** the right and bottom edges the boxes reach (0 for none) */
  extent: { w: number; h: number };
}

export const gapOf = (l?: SectionLayout) => l?.gap ?? LAYOUT_GAP_DEFAULT;

/** the room cut into `columns` equal tracks */
export function tracksOf(room: Room, l?: SectionLayout): { x: number; w: number }[] {
  const c = l?.columns;
  if (!c) return [];
  const g = gapOf(l);
  const w = Math.max(1, (room.limit - room.x0 - g * (c - 1)) / c);
  return Array.from({ length: c }, (_, i) => ({ x: room.x0 + i * (w + g), w }));
}

/** how many tracks a box this wide spans (at least one, at most all) */
const spanOf = (w: number, tracks: { w: number }[], g: number) => Math.max(1, Math.min(tracks.length, Math.ceil((w + g - 0.5) / (tracks[0].w + g))));
/** the width of the cells a box this wide takes on tracks (itself, with none) */
export const cellOf = (w: number, tracks: { w: number }[], g: number) => (tracks.length ? spanOf(w, tracks, g) * (tracks[0].w + g) - g : w);
const k = (a: SectionLayout["align"] | SectionLayout["justify"]) => (a === "center" ? 0.5 : a === "end" ? 1 : 0);

export function packFlow(boxes: Box[], room: Room, layout?: SectionLayout, blocked: Rect[] = []): Packed {
  const l = layout ?? {};
  const g = gapOf(l);
  const tracks = tracksOf(room, l);
  const hit = (x: number, y: number, w: number, h: number) => blocked.find((f) => x < f.x + f.w + g && x + w + g > f.x && y < f.y + f.h + g && y + h + g > f.y);
  const pos: { x: number; y: number }[] = boxes.map(() => ({ x: room.x0, y: 0 }));
  const lines: Rect[] = [];
  if (l.dir === "column" && tracks.length) masonry(boxes, room, l, g, tracks, hit, pos, lines);
  else if (l.dir === "column") columns(boxes, room, l, g, hit, pos, lines);
  else rows(boxes, room, l, g, tracks, hit, pos, lines);
  let w = 0;
  let h = 0;
  boxes.forEach((b, i) => {
    w = Math.max(w, pos[i].x + b.w);
    h = Math.max(h, pos[i].y + b.h);
  });
  return { pos, lines, tracks, extent: { w, h } };
}

type Hit = (x: number, y: number, w: number, h: number) => Rect | undefined;

/** left to right, wrapping down: shelves (the flow sections always had, and a lattice of tracks when columns are set) */
function rows(boxes: Box[], room: Room, l: SectionLayout, g: number, tracks: { x: number; w: number }[], hit: Hit, pos: { x: number; y: number }[], lines: Rect[]) {
  const { x0, limit } = room;
  const snap = (x: number) => {
    if (!tracks.length) return x;
    const t = tracks.find((t) => t.x >= x - 0.5);
    return t ? t.x : limit + 1; // past the last track: onto the next shelf
  };
  const cellW = (w: number) => cellOf(w, tracks, g);
  let x = x0;
  let y = 0;
  let shelfH = 0;
  let line: number[] = [];
  const close = () => {
    if (!line.length) return;
    lines.push({ x: x0, y: pos[line[0]].y, w: limit - x0, h: shelfH });
    settle(line, shelfH);
    line = [];
  };
  /** spread a shelf along it (justify) and set its cards across it (align), when that keeps clear of what floats */
  const settle = (ids: number[], hgt: number) => {
    const top = pos[ids[0]].y;
    const right = Math.max(...ids.map((i) => pos[i].x + cellW(boxes[i].w)));
    const free = limit - right;
    const shift = ids.map((_, n) => {
      if (tracks.length) {
        // whole tracks, so every card stays on the lattice
        const spare = Math.floor((free + g / 2) / (tracks[0].w + g));
        const per = l.justify === "between" && ids.length > 1 ? Math.floor(spare / (ids.length - 1)) * n : Math.floor(spare * k(l.justify));
        return per * (tracks[0].w + g);
      }
      if (l.justify === "between") return ids.length > 1 ? (free / (ids.length - 1)) * n : 0;
      return free * k(l.justify);
    });
    const at = ids.map((i, n) => ({ x: pos[i].x + Math.max(0, shift[n]), y: top + (hgt - boxes[i].h) * k(l.align) }));
    if (at.some((p, n) => hit(p.x, p.y, boxes[ids[n]].w, boxes[ids[n]].h))) return; // stays at the start, clear
    ids.forEach((i, n) => (pos[i] = at[n]));
  };
  boxes.forEach((b, i) => {
    const w = cellW(b.w);
    for (let guard = 0; guard < 80; guard++) {
      if (x > x0 && x + w > limit + 0.5) {
        close();
        x = x0;
        y += shelfH + g;
        shelfH = 0;
        continue;
      }
      const f = hit(x, y, w, b.h);
      if (!f) break;
      const nx = snap(f.x + f.w + g);
      if (nx + w <= limit + 0.5) x = nx;
      else {
        close();
        x = x0;
        y = Math.max(y + g, f.y + f.h + g);
        shelfH = 0;
      }
    }
    pos[i] = { x, y };
    line.push(i);
    shelfH = Math.max(shelfH, b.h);
    x = snap(x + w + g);
  });
  close();
}

/** top to bottom, wrapping right at the room's foot */
function columns(boxes: Box[], room: Room, l: SectionLayout, g: number, hit: Hit, pos: { x: number; y: number }[], lines: Rect[]) {
  const foot = room.height;
  let x = room.x0;
  let y = 0;
  let colW = 0;
  let line: number[] = [];
  const close = () => {
    if (!line.length) return;
    const bottom = Math.max(...line.map((i) => pos[i].y + boxes[i].h));
    const free = Number.isFinite(foot) ? Math.max(0, foot - bottom) : 0;
    const at = line.map((i, n) => ({
      x: x + (colW - boxes[i].w) * k(l.align),
      y: pos[i].y + (l.justify === "between" ? (line.length > 1 ? (free / (line.length - 1)) * n : 0) : free * k(l.justify)),
    }));
    if (!at.some((p, n) => hit(p.x, p.y, boxes[line[n]].w, boxes[line[n]].h))) line.forEach((i, n) => (pos[i] = at[n]));
    lines.push({ x, y: 0, w: colW, h: Number.isFinite(foot) ? foot : bottom });
    line = [];
  };
  boxes.forEach((b, i) => {
    for (let guard = 0; guard < 80; guard++) {
      if (y > 0 && y + b.h > foot) {
        close();
        x += colW + g;
        y = 0;
        colW = 0;
        continue;
      }
      const f = hit(x, y, b.w, b.h);
      if (!f) break;
      y = f.y + f.h + g;
    }
    pos[i] = { x, y };
    line.push(i);
    colW = Math.max(colW, b.w);
    y += b.h + g;
  });
  close();
}

/** down, in tracks: each card on the shortest run of tracks it spans (a masonry wall); across its cells by align */
function masonry(boxes: Box[], room: Room, l: SectionLayout, g: number, tracks: { x: number; w: number }[], hit: Hit, pos: { x: number; y: number }[], lines: Rect[]) {
  const bottom = tracks.map(() => 0);
  boxes.forEach((b, i) => {
    const s = spanOf(b.w, tracks, g);
    let best = 0;
    let bestY = Infinity;
    for (let t = 0; t + s <= tracks.length; t++) {
      const yy = Math.max(...bottom.slice(t, t + s));
      if (yy < bestY - 0.5) {
        best = t;
        bestY = yy;
      }
    }
    const cell = s * (tracks[0].w + g) - g;
    const x = tracks[best].x + Math.max(0, cell - b.w) * k(l.align);
    let y = bestY;
    for (let guard = 0; guard < 40; guard++) {
      const f = hit(x, y, b.w, b.h);
      if (!f) break;
      y = f.y + f.h + g;
    }
    pos[i] = { x, y };
    for (let t = best; t < best + s; t++) bottom[t] = y + b.h + g;
  });
  const h = Number.isFinite(room.height) ? room.height : Math.max(0, ...bottom.map((b) => b - g));
  for (const t of tracks) lines.push({ x: t.x, y: 0, w: t.w, h });
}

/**
 * The places cards of `slot`'s size would take after the boxes, numbered in the order they fill (the next card's is 1),
 * from one packing of the boxes and as many more as start before `until` (content px down the main axis; across it,
 * for a column flow), at most `max`. A place that would lie over a card as the cards stand now is not given: where a
 * line is spread (centred, to its end, with the space between) a card joining it moves the others, and a place drawn
 * over one would say something the section isn't showing. `next` is where the next card goes, given only where that is
 * also where it is drawn: on a spread line that moves the others, it is null (the ghost of a carried card says it).
 */
export function flowSlots(boxes: Box[], room: Room, layout: SectionLayout | undefined, blocked: Rect[], slot: Box, until: number, max = 48): { next: Rect | null; slots: (Rect & { n: number })[] } {
  const now = packFlow(boxes, room, layout, blocked).pos.map((p, i) => ({ ...p, ...boxes[i] }));
  const one = packFlow([...boxes, slot], room, layout, blocked).pos[boxes.length];
  const many = packFlow([...boxes, ...Array.from({ length: max }, () => slot)], room, layout, blocked).pos.slice(boxes.length);
  const covers = (p: { x: number; y: number }) => now.some((r) => p.x < r.x + r.w - 0.5 && p.x + slot.w > r.x + 0.5 && p.y < r.y + r.h - 0.5 && p.y + slot.h > r.y + 0.5);
  const across = layout?.dir === "column" && !layout.columns;
  const slots: (Rect & { n: number })[] = [];
  for (let i = 1; i < many.length; i++) {
    const p = many[i];
    if ((across ? p.x : p.y) > until) break;
    if (!covers(p)) slots.push({ ...p, w: slot.w, h: slot.h, n: i + 1 });
  }
  const same = !!many[0] && Math.abs(many[0].x - one.x) < 1 && Math.abs(many[0].y - one.y) < 1;
  return { next: same && !covers(one) ? { ...one, w: slot.w, h: slot.h } : null, slots };
}

/**
 * Where among `rects` (the other cards, in flow order) a card carried to (px, py) lands: before the first it reads
 * before, else after them all. Reading order follows the flow: along shelves (row), down columns (column), and, on a
 * masonry wall, beside the nearest card.
 */
export function flowIndexAtPoint(rects: Rect[], px: number, py: number, layout?: SectionLayout): number {
  if (layout?.dir === "column" && layout.columns) {
    let best = -1;
    let d = Infinity;
    rects.forEach((r, i) => {
      const dd = (px - (r.x + r.w / 2)) ** 2 + (py - (r.y + r.h / 2)) ** 2;
      if (dd < d) {
        d = dd;
        best = i;
      }
    });
    if (best < 0) return 0;
    return py < rects[best].y + rects[best].h / 2 ? best : best + 1;
  }
  const column = layout?.dir === "column";
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const before = column ? px < r.x || (px <= r.x + r.w && py < r.y + r.h / 2) : py < r.y || (py <= r.y + r.h && px < r.x + r.w / 2);
    if (before) return i;
  }
  return rects.length;
}
