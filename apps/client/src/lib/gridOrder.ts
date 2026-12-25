/**
 * The order grids stand in the side menu, and which kinds are folded (2026-12-15, Josh: "I should be able to
 * re-arrange the grids on the left panel in all grids, and also organize and collapse by type").
 *
 * The shape: for each parent (a grid's id, or "" for the top of a list), the ids in the order the person put them.
 * It is this person's and follows them from device to device (Josh: "sync it"): kept on the server among their
 * own preferences (`menu.grid-order`, `menu.kinds-folded`; apps/server/src/prefs.ts, GET/POST /api/prefs), with
 * this device's copy drawn first so the menu never waits. Arranging your menu writes no board and changes no one
 * else's. A grid the order doesn't name yet (a new one, one filed in from elsewhere) stands after the named ones,
 * by name. The Beta line's server keeps no preferences: there the order stays on the device.
 */

import { useSyncExternalStore } from "react";
import { api } from "./api";
import { FLOWFORM } from "../backend/line";

export { ordered, orderedIds, orderedPaths, parentPath, placeBeside, placePath, sortedRows, zoneOf, MENU_SORTS, type Beside, type MenuSort } from "./gridOrderLogic";
import { MENU_SORTS, type MenuSort } from "./gridOrderLogic";
import { flipPin, keepMarks, readMarks, type GridMark, type GridMarks } from "./gridMarksLogic";

export type GridOrder = Record<string, string[]>;

const ORDER_KEY = "foundation-grid-order";
const FOLD_KEY = "foundation-grid-kinds-folded";
const ORDER_PREF = "menu.grid-order";
const FOLD_PREF = "menu.kinds-folded";
const SORT_KEY = "foundation-grid-sort";
/** how All Grids is sorted, and whether it stands in kind groups: ["name"], ["changed", "flat"]; none is your order, by kind */
const SORT_PREF = "menu.sort";
/** the icon and colour a person gave each grid, and the grids they pinned (2026-12-24; gridMarksLogic.ts) */
const MARKS_KEY = "foundation-grid-marks";
const MARKS_PREF = "menu.grid-marks";
const PINS_KEY = "foundation-grid-pins";
const PINS_PREF = "menu.pinned";
/** the grids folded in the tree: this device's only, as what is open on it is */
const SHUT_KEY = "foundation-grid-shut";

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
let sortWords: string[] = typeof localStorage === "undefined" ? [] : read<string[]>(SORT_KEY, []);
let marks: GridMarks = typeof localStorage === "undefined" ? {} : readMarks(read<Record<string, string[]>>(MARKS_KEY, {}));
let pins: string[] = typeof localStorage === "undefined" ? [] : read<string[]>(PINS_KEY, []);
const subs = new Set<() => void>();
const ping = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  if (!loading) void loadMenuOrder();
  return () => void subs.delete(f);
};

const keepOrder = (next: GridOrder) => {
  order = next;
  localStorage.setItem(ORDER_KEY, JSON.stringify(order));
};
const keepSort = (next: string[]) => {
  sortWords = next;
  localStorage.setItem(SORT_KEY, JSON.stringify(sortWords));
};
const holdMarks = (next: GridMarks) => {
  marks = next;
  localStorage.setItem(MARKS_KEY, JSON.stringify(keepMarks(marks)));
};
const holdPins = (next: string[]) => {
  pins = next;
  localStorage.setItem(PINS_KEY, JSON.stringify(pins));
};
const keepFolded = (next: string[]) => {
  folded = next;
  localStorage.setItem(FOLD_KEY, JSON.stringify(folded));
};

/** the server's order is the person's; a lone device's order from before it was kept there goes up once */
const isEmpty = (o: GridOrder) => !Object.values(o).some((ids) => ids.length);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
let loading: Promise<void> | null = null;
let loadedAt = 0;
export function loadMenuOrder(force = false): Promise<void> {
  if (FLOWFORM) return (loading ??= Promise.resolve());
  if (loading && !force) return loading;
  loadedAt = Date.now();
  loading = api<{ lists?: Record<string, unknown>; maps?: Record<string, unknown> }>("/api/prefs")
    .then((r) => {
      const m = r.maps?.[ORDER_PREF];
      const theirs: GridOrder = {};
      if (m && typeof m === "object" && !Array.isArray(m)) for (const [k, ids] of Object.entries(m)) theirs[k] = strings(ids);
      if (!r.maps || !(ORDER_PREF in r.maps)) return; // an older server: this device's copy stands
      if (isEmpty(theirs) && !isEmpty(order)) save(ORDER_PREF, order);
      else keepOrder(theirs);
      const kinds = strings(r.lists?.[FOLD_PREF]);
      if (!kinds.length && folded.length) save(FOLD_PREF, folded);
      else keepFolded(kinds);
      // an older server keeps no sort: this device's stands
      if (r.lists && SORT_PREF in r.lists) keepSort(strings(r.lists[SORT_PREF]));
      // the marks and the pins, the same way: an older server keeps neither, a lone device's go up once
      const m2 = r.maps[MARKS_PREF];
      if (m2 && typeof m2 === "object") {
        const kept = readMarks(Object.fromEntries(Object.entries(m2).map(([id, v]) => [id, strings(v)])));
        if (!Object.keys(kept).length && Object.keys(marks).length) save(MARKS_PREF, keepMarks(marks));
        else holdMarks(kept);
      }
      if (r.lists && PINS_PREF in r.lists) {
        const kept = strings(r.lists[PINS_PREF]);
        if (!kept.length && pins.length) save(PINS_PREF, pins);
        else holdPins(kept);
      }
      ping();
    })
    .catch(() => undefined);
  return loading;
}

let saving = Promise.resolve();
/** saved in order; a refused save puts back what the server has */
function save(key: string, value: unknown) {
  if (FLOWFORM) return;
  saving = saving.then(() =>
    api("/api/prefs", { method: "POST", json: { key, value } }).then(
      () => undefined,
      () => void loadMenuOrder(true),
    ),
  );
}

// back on this window after a while, the menu takes up what was arranged on another device
if (typeof window !== "undefined") window.addEventListener("focus", () => subs.size && Date.now() - loadedAt > 30_000 && void loadMenuOrder(true));

export function setOrder(parent: string, ids: string[]) {
  const next = { ...order, [parent]: ids };
  if (!ids.length) delete next[parent];
  keepOrder(next);
  ping();
  save(ORDER_PREF, order);
}
/** several parents at once, one save (a sort frozen into your order when you drag while sorted) */
export function setOrders(lists: Record<string, string[]>) {
  const next = { ...order };
  for (const [parent, ids] of Object.entries(lists)) {
    if (ids.length) next[parent] = ids;
    else delete next[parent];
  }
  keepOrder(next);
  ping();
  save(ORDER_PREF, order);
}
export const useGridOrder = () => useSyncExternalStore(subscribe, () => order);

export function flipKind(kind: string) {
  keepFolded(folded.includes(kind) ? folded.filter((k) => k !== kind) : [...folded, kind]);
  ping();
  save(FOLD_PREF, folded);
}
export const useFoldedKinds = () => useSyncExternalStore(subscribe, () => folded);

export interface MenuSorting {
  sort: MenuSort;
  /** in groups by kind (Grids, Presentations, Apps, Web pages) */
  byKind: boolean;
}
let sorting: MenuSorting = { sort: "manual", byKind: true };
const readSorting = (): MenuSorting => {
  const sort = (MENU_SORTS as readonly string[]).includes(sortWords[0] ?? "") ? (sortWords[0] as MenuSort) : "manual";
  const byKind = !sortWords.includes("flat");
  if (sort !== sorting.sort || byKind !== sorting.byKind) sorting = { sort, byKind };
  return sorting;
};
export function setSorting(next: Partial<MenuSorting>) {
  const s = { ...readSorting(), ...next };
  keepSort([s.sort, ...(s.byKind ? [] : ["flat"])]);
  ping();
  save(SORT_PREF, sortWords);
}
export const useMenuSorting = () => useSyncExternalStore(subscribe, readSorting);

/** the icon and colour of one grid; nothing left of either is the usual mark again */
export function setMark(id: string, next: GridMark) {
  const all = { ...marks, [id]: next };
  if (!next.icon && !next.tint) delete all[id];
  holdMarks(all);
  ping();
  save(MARKS_PREF, keepMarks(marks));
}
const NONE: GridMark = {};
export const useGridMark = (id: string | undefined): GridMark => useSyncExternalStore(subscribe, () => (id && marks[id]) || NONE);

export function setPins(ids: string[]) {
  holdPins(ids);
  ping();
  save(PINS_PREF, pins);
}
export const togglePin = (id: string) => setPins(flipPin(pins, id));
export const usePins = () => useSyncExternalStore(subscribe, () => pins);

export const readShut = (): Set<string> => new Set(typeof localStorage === "undefined" ? [] : strings(read(SHUT_KEY, [])));
export const keepShut = (ids: Set<string>) => localStorage.setItem(SHUT_KEY, JSON.stringify([...ids].slice(-500)));
