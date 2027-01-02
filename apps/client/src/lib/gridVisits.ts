/**
 * Who was on each grid lately (2026-12-27; server gridsigns.ts), for the side menu's rows. Read while its grids show,
 * and again whenever who is where changes: that is the only time a visit begins or ends.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { GridVisit } from "@foundation/protocol";
import { api } from "./api";
import { useWhereabouts } from "./whereabouts";

let visits: Record<string, GridVisit[]> = {};
const subs = new Set<() => void>();

async function load() {
  try {
    const r = await api<{ visits: Record<string, GridVisit[]> }>("/api/grids/visits");
    visits = r.visits ?? {};
    for (const fn of subs) fn();
  } catch {
    /* an older server, or signed out: nobody is said to have been anywhere */
  }
}
if (typeof window !== "undefined")
  window.addEventListener("foundation-signout", () => {
    visits = {};
    for (const fn of subs) fn();
  });

export function useGridVisits(live: boolean): Record<string, GridVisit[]> {
  const where = useWhereabouts();
  useEffect(() => {
    if (!live) return;
    // someone going from one grid to another is two changes in a row: one look
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [live, where]);
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => visits,
  );
}
