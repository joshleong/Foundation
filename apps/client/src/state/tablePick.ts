/**
 * This window's selection. A checklist follows a single row. A council ask can name the active table's cells.
 */
import { useSyncExternalStore } from "react";
import type { Range } from "../sheets/sheetOps";

const picks = new Map<string, { row: number | null; range: Range }>();
const subs = new Set<() => void>();

export function setTablePick(table: string, range: Range | null, row: number | null = null) {
  const before = picks.get(table)?.row ?? null;
  if (range) picks.set(table, { row, range });
  else picks.delete(table);
  if (before !== row) for (const s of subs) s();
}

export const tableRange = (table: string) => picks.get(table)?.range;

export function useTableRowPick(table: string | null | undefined): number | null {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => (table ? (picks.get(table)?.row ?? null) : null),
  );
}
