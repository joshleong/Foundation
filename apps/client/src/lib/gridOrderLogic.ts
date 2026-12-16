/** The side menu's own order, as pure functions (the store that keeps it: gridOrder.ts). */

export type Beside = "before" | "after";

/** rows in the order kept for their parent: named ones first as kept, the rest after by name */
export function ordered<T extends { id: string; name: string }>(rows: T[], kept: string[] | undefined): T[] {
  const at = new Map((kept ?? []).map((id, i) => [id, i]));
  return [...rows].sort((a, b) => {
    const ia = at.get(a.id);
    const ib = at.get(b.id);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return a.name.localeCompare(b.name);
  });
}

/** the ids of a parent's rows once `id` stands before or after `target` (`id` may come from another parent) */
export function placeBeside(siblings: string[], id: string, target: string, at: Beside): string[] {
  const out = siblings.filter((s) => s !== id);
  const i = out.indexOf(target);
  if (i < 0) return [...out, id];
  out.splice(at === "before" ? i : i + 1, 0, id);
  return out;
}

/** where a pointer over a row would put what's held: above it, inside it, or below it */
export function zoneOf(y: number, top: number, height: number, canInside: boolean): Beside | "inside" {
  const f = height > 0 ? (y - top) / height : 0.5;
  if (!canInside) return f < 0.5 ? "before" : "after";
  return f < 0.28 ? "before" : f > 0.72 ? "after" : "inside";
}
