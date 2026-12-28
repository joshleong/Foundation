/** One rectangle of a grid, in the grid's own units: what a window shows, and how a screen shows all of it (lead.ts). */
export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** a view from someone's presence, read as outside data: a real rectangle, or nothing */
export function viewOf(v: unknown): ViewRect | null {
  const r = v as Partial<ViewRect> | null | undefined;
  if (!r || ![r.x, r.y, r.w, r.h].every((n) => Number.isFinite(n))) return null;
  return r.w! > 0 && r.h! > 0 ? { x: r.x!, y: r.y!, w: r.w!, h: r.h! } : null;
}

/** the picture someone has open full size, from their presence: a card's id and which of its pictures, or none */
export function pictureOf(v: unknown): { id: string; i: number } | null {
  const p = v as { id?: unknown; i?: unknown } | null | undefined;
  return p && typeof p.id === "string" && p.id.length > 0 && p.id.length <= 128 && Number.isInteger(p.i) && (p.i as number) >= 0 ? { id: p.id, i: p.i as number } : null;
}

/** the part of the grid showing in the open paper: what is left of the window between its panes and bars */
export function openView(c: { x: number; y: number; scale: number; width: number; height: number }, f: { left: number; top: number; right: number; bottom: number }): ViewRect {
  return { x: (f.left - c.x) / c.scale, y: (f.top - c.y) / c.scale, w: (c.width - f.left - f.right) / c.scale, h: (c.height - f.top - f.bottom) / c.scale };
}

/** the camera that shows all of `r` in a window this size, centred */
export function fitView(r: ViewRect, width: number, height: number) {
  const scale = Math.min(4, Math.max(0.02, Math.min(width / r.w, height / r.h)));
  return { x: width / 2 - (r.x + r.w / 2) * scale, y: height / 2 - (r.y + r.h / 2) * scale, scale };
}
