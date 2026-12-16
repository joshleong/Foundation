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

/**
 * How All Grids is sorted (2026-12-15, Josh: "re-sortable by different types"): your own order (what you dragged),
 * by name, or by when a grid last changed. Sorting never rewrites your order: back on "Your order", it is as you left it.
 */
export type MenuSort = "manual" | "name" | "changed";
export const MENU_SORTS: readonly MenuSort[] = ["manual", "name", "changed"];

/** rows as the sort says (your order: `ordered`) */
export function sortedRows<T extends { id: string; name: string; updated_at?: number }>(rows: T[], kept: string[] | undefined, sort: MenuSort): T[] {
  if (sort === "manual") return ordered(rows, kept);
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  return [...rows].sort(sort === "name" ? byName : (a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0) || byName(a, b));
}

/** ids in the order kept (the kind groups): named ones first as kept, the rest as given */
export function orderedIds(ids: readonly string[], kept: string[] | undefined): string[] {
  const at = new Map((kept ?? []).map((id, i) => [id, i]));
  const given = new Map(ids.map((id, i) => [id, i]));
  return [...ids].sort((a, b) => (at.get(a) ?? 1e6 + given.get(a)!) - (at.get(b) ?? 1e6 + given.get(b)!));
}

/** a grid's section paths ("A › B"), as kept: a section stands with its parent, siblings as kept (the rest by name) */
export const PATH_SEP = " › ";
const chain = (p: string) => p.split(PATH_SEP).map((_, i, s) => s.slice(0, i + 1).join(PATH_SEP));
export const parentPath = (p: string) => p.split(PATH_SEP).slice(0, -1).join(PATH_SEP);
export function orderedPaths(paths: string[], kept: string[] | undefined): string[] {
  const at = new Map((kept ?? []).map((p, i) => [p, i]));
  const sib = (a: string, b: string) => {
    const ia = at.get(a);
    const ib = at.get(b);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return a.localeCompare(b);
  };
  return [...paths].sort((a, b) => {
    if (!a || !b) return a ? 1 : b ? -1 : 0; // what stands outside any section comes first
    const ca = chain(a);
    const cb = chain(b);
    for (let i = 0; i < Math.min(ca.length, cb.length); i++) if (ca[i] !== cb[i]) return sib(ca[i], cb[i]);
    return ca.length - cb.length;
  });
}
/** the kept list once section `id` stands before or after its sibling `target` */
export function placePath(paths: string[], kept: string[] | undefined, id: string, target: string, at: Beside): string[] {
  const all = orderedPaths(paths.filter(Boolean), kept);
  const sibs = placeBeside(all.filter((p) => parentPath(p) === parentPath(target)), id, target, at);
  return [...sibs, ...all.filter((p) => !sibs.includes(p))];
}
