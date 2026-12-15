/**
 * The row picked in each table on this device (0 is the header row; null: none), so a card fed by the table can
 * follow it: a checklist with a model lights the part on the picked row (panels/ChecklistModel.tsx). The device's
 * own, never the board's.
 */
import { useSyncExternalStore } from "react";

const rows = new Map<string, number>();
const subs = new Set<() => void>();

export function setTableRowPick(table: string, row: number | null) {
  if ((rows.get(table) ?? null) === row) return;
  if (row === null) rows.delete(table);
  else rows.set(table, row);
  for (const s of subs) s();
}

export function useTableRowPick(table: string | null | undefined): number | null {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => (table ? (rows.get(table) ?? null) : null),
  );
}
