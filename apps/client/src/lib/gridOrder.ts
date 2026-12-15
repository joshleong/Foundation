/**
 * The order grids stand in the side menu, and which kinds are folded (2026-12-15, Josh: "I should be able to
 * re-arrange the grids on the left panel in all grids, and also organize and collapse by type").
 *
 * The shape: for each parent (a grid's id, or "" for the top of a list), the ids in the order the person put them.
 * It is this person's, on this device: arranging your menu writes no board and changes no one else's. A grid the
 * order doesn't name yet (a new one, one filed in from elsewhere) stands after the named ones, by name.
 */

import { useSyncExternalStore } from "react";

export type GridOrder = Record<string, string[]>;
export type Beside = "before" | "after";

const ORDER_KEY = "foundation-grid-order";
const FOLD_KEY = "foundation-grid-kinds-folded";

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

// ---------- kept on this device ----------

function read<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

let order: GridOrder = typeof localStorage === "undefined" ? {} : read<GridOrder>(ORDER_KEY, {});
let folded: string[] = typeof localStorage === "undefined" ? [] : read<string[]>(FOLD_KEY, []);
const subs = new Set<() => void>();
const ping = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

export function setOrder(parent: string, ids: string[]) {
  order = { ...order, [parent]: ids };
  localStorage.setItem(ORDER_KEY, JSON.stringify(order));
  ping();
}
export const useGridOrder = () => useSyncExternalStore(subscribe, () => order);

export function flipKind(kind: string) {
  folded = folded.includes(kind) ? folded.filter((k) => k !== kind) : [...folded, kind];
  localStorage.setItem(FOLD_KEY, JSON.stringify(folded));
  ping();
}
export const useFoldedKinds = () => useSyncExternalStore(subscribe, () => folded);
