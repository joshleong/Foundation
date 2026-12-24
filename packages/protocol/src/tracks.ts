/**
 * A grid's tracks as the people and the agents who change them see them (2026-12-23, the owner: "a section should be
 * put between sections" and "give the whole thing room to breathe"): the room kept between sections, and a track
 * opened between two others. The client's store and the server's tools both do it here, so a section put on a line by
 * a press and one put there by an agent land the same way.
 *
 * `cols` and `rows` are the drawn sizes, the room round each section included: a grid given more room has wider
 * tracks, and every section in it keeps the size it had. Everything that reads offsets off the tracks (the lines, the
 * wires, the camera, a replay) follows without knowing about the room.
 */

import type { GridTracks } from "./index.ts";

/** the room between sections, least first. "close" is how a grid is unless someone changes it, and is never written */
export const GRID_ROOMS = ["close", "open", "wide"] as const;
export type GridRoom = (typeof GRID_ROOMS)[number];

/** how far a section stands in from its tracks, world px: half the room between two of them */
export const ROOM_INSET: Record<GridRoom, number> = { close: 20, open: 48, wide: 96 };

/** a band across the grid (a section put across a whole line): as low, or as narrow, as a person can drag a track */
export const BAND_PX = { row: 340, col: 420 } as const;

/** a grid's room, from tracks any device may have written */
export const roomOf = (grid: { room?: unknown } | undefined): GridRoom => {
  const room = grid?.room;
  return room === "open" || room === "wide" ? room : "close";
};
export const sectionInset = (grid: { room?: unknown } | undefined): number => ROOM_INSET[roomOf(grid)];

/** a track's size in this grid, from its size in a close one: a new section comes out as large as anywhere */
export const trackPx = (grid: { room?: unknown } | undefined, px: number): number => px + 2 * (sectionInset(grid) - ROOM_INSET.close);

/** the grid with this much room between its sections, every section the size it was */
export function withRoom(grid: GridTracks, room: GridRoom): GridTracks {
  const by = 2 * (ROOM_INSET[room] - sectionInset(grid));
  const { room: _was, ...rest } = grid;
  // a track another build left smaller than its room is not turned inside out
  const grow = (px: number) => Math.max(2 * ROOM_INSET.close + 1, px + by);
  return { ...rest, cols: grid.cols.map(grow), rows: grid.rows.map(grow), ...(room === "close" ? {} : { room }) };
}

export interface Span {
  c0: number;
  r0: number;
  c1: number;
  r1: number;
}

/** a stretch of a section line: line `line` is the far edge of track `line` (−1: the grid's near edge), `from`–`to` the tracks it runs along */
export interface LineStretch {
  axis: "col" | "row";
  line: number;
  from: number;
  to: number;
}

export type SectionSide = "right" | "below" | "left" | "above";

/** the stretch of line along one side of a section */
export const stretchBy = (s: Span, side: SectionSide): LineStretch =>
  side === "right" || side === "left"
    ? { axis: "col", line: side === "right" ? s.c1 : s.c0 - 1, from: s.r0, to: s.r1 }
    : { axis: "row", line: side === "below" ? s.r1 : s.r0 - 1, from: s.c0, to: s.c1 };

/** how far a stretch can go along its line, both ways, before a section lies across it */
export function runOf(grid: GridTracks, sections: readonly Span[], at: LineStretch): { from: number; to: number } {
  const last = (at.axis === "col" ? grid.rows : grid.cols).length - 1;
  const across = (k: number) =>
    sections.some((s) => (at.axis === "col" ? s.c0 <= at.line && s.c1 > at.line && s.r0 <= k && k <= s.r1 : s.r0 <= at.line && s.r1 > at.line && s.c0 <= k && k <= s.c1));
  let { from, to } = at;
  while (from > 0 && !across(from - 1)) from--;
  while (to < last && !across(to + 1)) to++;
  return { from, to };
}

/** the line two neighbours share, and the stretch of it they both stand on; null when they aren't side by side */
export function lineBetween(a: Span, b: Span): LineStretch | null {
  const shared = (a0: number, a1: number, b0: number, b1: number) => ({ from: Math.max(a0, b0), to: Math.min(a1, b1) });
  const cols = shared(a.c0, a.c1, b.c0, b.c1);
  const rows = shared(a.r0, a.r1, b.r0, b.r1);
  if (cols.from <= cols.to) {
    if (a.r1 + 1 === b.r0) return { axis: "row", line: a.r1, ...cols };
    if (b.r1 + 1 === a.r0) return { axis: "row", line: b.r1, ...cols };
  }
  if (rows.from <= rows.to) {
    if (a.c1 + 1 === b.c0) return { axis: "col", line: a.c1, ...rows };
    if (b.c1 + 1 === a.c0) return { axis: "col", line: b.c1, ...rows };
  }
  return null;
}

/**
 * Open a new track on a line: sections past it move along, a section across it grows over it. `span` is where a
 * section on the stretch then stands. The sections come back in the order given, the ones that didn't change as they were.
 */
export function openTrack<S extends Span>(grid: GridTracks, sections: readonly S[], at: LineStretch, size: number): { grid: GridTracks; sections: S[]; span: Span } {
  const k = at.line + 1;
  const [key, lo, hi] = at.axis === "col" ? (["cols", "c0", "c1"] as const) : (["rows", "r0", "r1"] as const);
  const tracks = [...grid[key].slice(0, k), size, ...grid[key].slice(k)];
  const moved = sections.map((s) => (s[hi] < k ? s : { ...s, [lo]: s[lo] >= k ? s[lo] + 1 : s[lo], [hi]: s[hi] + 1 }));
  const span = at.axis === "col" ? { c0: k, c1: k, r0: at.from, r1: at.to } : { c0: at.from, c1: at.to, r0: k, r1: k };
  return { grid: { ...grid, [key]: tracks }, sections: moved, span };
}
