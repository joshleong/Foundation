/**
 * A table folded to its bar (2026-12-23, the owner: "tables can be collapsed"): the control on the bar, what the bar
 * says while folded, and how the sheet goes and comes back.
 *
 * Folding is the table's own (`folded` in the board document: everyone sees it so). Someone who can't write the grid
 * opens a folded table for themself instead (store.ts peekTable), and nothing is written. The sheet stays mounted, and
 * a chart, a map or a formula reads its cells all the same.
 */

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { getState, hasHeaderRow, peekTable, setObjectFolded, setTableShown, type TableMeta } from "../state/store";

/** "9 rows, 5 columns": the rows under its header */
export function tableSizeWords(t: Pick<TableMeta, "id" | "cols" | "rows" | "headerRow">): string {
  const rows = t.rows - (hasHeaderRow(t) ? 1 : 0);
  return `${rows} row${rows === 1 ? "" : "s"}, ${t.cols} column${t.cols === 1 ? "" : "s"}`;
}

/** the chevron at the head of the bar; nothing where there is nothing to fold (pinned, or open to someone who can't write) */
export function TableFoldToggle({ table, canWrite }: { table: TableMeta; canWrite: boolean }) {
  const folded = !!table.folded;
  if (table.pinned || (!canWrite && !getState().tables[table.id]?.folded)) return null;
  return <FoldButton name={table.name} folded={folded} onToggle={() => (canWrite ? setObjectFolded(table.id, !folded) : peekTable(table.id, folded))} />;
}

export function FoldButton({ name, folded, onToggle }: { name: string; folded: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="table-fold"
      aria-expanded={!folded}
      aria-label={folded ? `Open ${name}` : `Fold ${name}`}
      data-tip={folded ? "Open the table" : "Fold the table to its bar"}
      data-table-fold
      onClick={onToggle}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2.5 4.25 6 7.75l3.5-3.5" />
      </svg>
    </button>
  );
}

/**
 * The sheet's height and its ink ease together as it folds and opens, the card's width with them; a fold turned round
 * half way goes back from where it is. Returns whether the sheet is drawn: it is until a fold has finished.
 */
export function useTableFold(folded: boolean, width: number, sheet: RefObject<HTMLElement | null>, card: RefObject<HTMLElement | null>): boolean {
  const [away, setAway] = useState(folded);
  /** as it last stood on screen */
  const was = useRef({ folded, width, h: 0 });
  useLayoutEffect(() => {
    const el = sheet.current;
    const root = card.current;
    const from = was.current;
    if (from.folded === folded) {
      from.width = width;
      return;
    }
    from.folded = folded;
    const still = !el || !root || typeof el.animate !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) {
      from.width = width;
      setAway(folded);
      return;
    }
    const full = el.scrollHeight;
    const css = getComputedStyle(root);
    const timing = { duration: parseFloat(css.getPropertyValue("--dur-pane")) || 280, easing: css.getPropertyValue("--ease-land").trim() || "ease-out" };
    const h0 = folded ? from.h || full : from.h;
    const run = [
      el.animate([{ height: `${h0}px`, opacity: folded ? 1 : 0, overflow: "clip" }, { height: `${folded ? 0 : full}px`, opacity: folded ? 0 : 1, overflow: "clip" }], timing),
      root.animate([{ width: `${from.width}px` }, { width: `${width}px` }], timing),
    ];
    run[0].onfinish = () => {
      from.h = 0;
      from.width = width;
      setAway(folded);
    };
    return () => {
      if (run[0].playState !== "running") return;
      from.h = el.offsetHeight;
      from.width = root.offsetWidth;
      run.forEach((a) => a.cancel());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a width that changes while it is open is the resize's own
  }, [folded]);
  return !(folded && away);
}

/** under a long table: every row, or the first few again. Someone who can't write opens it for themself (peekTable) */
export function TableFoot({ table, canWrite }: { table: TableMeta; canWrite: boolean }) {
  const open = !!table.allRows;
  return (
    <button type="button" className="table-foot" aria-expanded={open} data-table-rows onClick={() => (canWrite ? setTableShown(table.id, { allRows: !open }) : peekTable(table.id, !open))}>
      {open ? "Show fewer rows" : `Show all ${table.rows - (hasHeaderRow(table) ? 1 : 0)} rows`}
    </button>
  );
}
