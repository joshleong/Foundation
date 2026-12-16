/**
 * The council's own geometry and rules, apart from its view so they can be tested (Council.tsx): how a piece of it
 * keeps clear of what's around it, and what the light on a tag turns through (2026-12-15).
 */

/** a box on the screen, in window pixels */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/**
 * How far a piece of the council must move to keep clear of what's around it (2026-12-15, Josh: "aware of other UI around
 * it"): back inside the open paper (`room`: under the top bar, between the side panes, over the timeline), then off each
 * thing in `away` (the bottom bar's pills), by the shorter way out that stays in the room. Window pixels.
 */
export function clearOf(r: Rect, room: Rect, away: Rect[], gap = 8): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;
  if (r.right > room.right - gap) dx = room.right - gap - r.right;
  if (r.left + dx < room.left + gap) dx = room.left + gap - r.left;
  if (r.top < room.top + gap) dy = room.top + gap - r.top;
  else if (r.bottom > room.bottom - gap) dy = room.bottom - gap - r.bottom;
  for (const a of away) {
    const m = { left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy };
    if (m.right <= a.left || m.left >= a.right || m.bottom <= a.top || m.top >= a.bottom) continue;
    const up = a.top - gap - m.bottom;
    const down = a.bottom + gap - m.top;
    dy += m.top + up >= room.top + gap && (-up <= down || m.bottom + down > room.bottom - gap) ? up : down;
  }
  return { dx: Math.round(dx), dy: Math.round(dy) };
}
/** what the light over a head turns through: its model's mark, where it runs, how it stands */
export type Facet = "source" | "where" | "state";
/** the facets a seat's light shows, in turn; one it can't be reached by stays on its pulled plug */
export function lightFacets(seat: { where?: "cloud" | "local"; offline?: boolean }): Facet[] {
  if (seat.offline) return ["state"];
  return seat.where ? ["source", "where", "state"] : ["source", "state"];
}

