/**
 * Whether a person's formatting row is out (2026-12-15, Josh: "you can make that menu collapsible to maintain the
 * minimal look of the interface"; 2026-12-22: "a expanded menu by default, but still can be collapsed"): open, as it
 * is until a person folds it, a selected note's formatting is out under it and a table's while cells are picked;
 * folded, they show one button on their bar (Aa) and nothing under their foot. One setting for both, the person's own: kept on the server (`format.bar`, apps/server/src/prefs.ts) so it
 * follows them to another device, and on this device so it is right before the server answers. Foundation Beta's
 * server keeps no such preference: there it is this device's.
 *
 * The keys work either way (⌘B, ⌘I, ⌘U in a note and on a table's picked cells): folding hides the row, not what it does.
 */

import { useSyncExternalStore } from "react";
import { FLOWFORM } from "../backend/line";
import { api } from "./api";

const KEY = "foundation.format-bar";
const PREF = "format.bar";

let open = typeof localStorage === "undefined" || localStorage.getItem(KEY) !== "folded";
const subs = new Set<() => void>();
const ping = () => subs.forEach((f) => f());

function keep(next: boolean) {
  if (next === open) return;
  open = next;
  try {
    localStorage.setItem(KEY, next ? "open" : "folded");
  } catch { /* private window: this tab only */ }
  ping();
}

let loading: Promise<void> | null = null;
function load() {
  if (FLOWFORM || loading) return;
  loading = api<{ prefs?: Record<string, unknown> }>("/api/prefs").then(
    (r) => {
      const v = r.prefs?.[PREF];
      // an older server keeps no such preference: this device's stands
      if (v === "open" || v === "folded") keep(v === "open");
    },
    () => {
      loading = null;
    },
  );
}

/** open or fold the row, for this person everywhere */
export function setFormatBarOpen(next: boolean) {
  keep(next);
  if (FLOWFORM) return;
  void api("/api/prefs", { method: "POST", json: { key: PREF, value: next ? "open" : "folded" } }).catch(() => undefined);
}

export const formatBarOpen = () => open;

/** whether the formatting row is out, re-rendering when it is opened or folded (here or in another card) */
export function useFormatBarOpen(): boolean {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      load();
      return () => subs.delete(fn);
    },
    () => open,
    () => true,
  );
}
