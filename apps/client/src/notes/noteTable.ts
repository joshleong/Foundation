/**
 * A table in a note, changed in place: the surface's own `<table>`, which reads back as a markdown table (its first row
 * is the header, always). Every one of these leaves the caret in a cell, or says where it goes.
 */

export type Cell = HTMLTableCellElement;

export const tableHtml = (cols = 3, rows = 2) => {
  const row = (tag: "th" | "td") => `<tr>${`<${tag}><br></${tag}>`.repeat(cols)}</tr>`;
  return `<div class="md-table"><table><thead>${row("th")}</thead><tbody>${row("td").repeat(rows)}</tbody></table></div>`;
};

/** the cell the caret is in */
export function caretCell(root: HTMLElement): Cell | null {
  const n = window.getSelection()?.anchorNode;
  const cell = (n instanceof Element ? n : n?.parentElement)?.closest<Cell>("th, td") ?? null;
  return cell && root.contains(cell) ? cell : null;
}

const tableOf = (cell: Cell) => cell.closest("table")!;
const blank = (tag: string) => {
  const c = document.createElement(tag) as Cell;
  c.innerHTML = "<br>";
  return c;
};

/** a row under this one (a header's goes first in the body); returns the cell under the caret's */
export function addRow(cell: Cell): Cell {
  const table = tableOf(cell);
  const row = document.createElement("tr");
  for (let i = 0; i < table.rows[0].cells.length; i++) row.append(blank("td"));
  const from = cell.parentElement as HTMLTableRowElement;
  if (from.parentElement?.tagName === "THEAD") (table.tBodies[0] ?? table.createTBody()).prepend(row);
  else from.after(row);
  return row.cells[cell.cellIndex];
}

/** a column to the right of this one */
export function addColumn(cell: Cell): Cell {
  const at = cell.cellIndex;
  for (const row of tableOf(cell).rows) row.cells[at]?.after(blank(row.cells[at].tagName));
  return cell.nextElementSibling as Cell;
}

/** the row goes; the header stays, since a markdown table has one. Where the caret goes, or null when nothing was done */
export function removeRow(cell: Cell): Cell | null {
  const row = cell.parentElement as HTMLTableRowElement;
  if (row.parentElement?.tagName === "THEAD") return null;
  const table = tableOf(cell);
  const next = table.rows[row.rowIndex + 1] ?? table.rows[row.rowIndex - 1];
  const at = cell.cellIndex;
  row.remove();
  return next?.cells[at] ?? null;
}

/** the column goes, unless it is the only one */
export function removeColumn(cell: Cell): Cell | null {
  const at = cell.cellIndex;
  const beside = (cell.nextElementSibling ?? cell.previousElementSibling) as Cell | null;
  if (!beside) return null;
  for (const row of [...tableOf(cell).rows]) row.cells[at]?.remove();
  return beside;
}

/** the cell after or before this one in reading order; null past either end */
export function besideCell(cell: Cell, by: 1 | -1): Cell | null {
  const all = [...tableOf(cell).querySelectorAll<Cell>("th, td")];
  return all[all.indexOf(cell) + by] ?? null;
}

/** the cell under this one; null under the last row */
export function underCell(cell: Cell): Cell | null {
  return tableOf(cell).rows[(cell.parentElement as HTMLTableRowElement).rowIndex + 1]?.cells[cell.cellIndex] ?? null;
}
