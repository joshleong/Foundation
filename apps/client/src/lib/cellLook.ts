/**
 * How a table's cell is drawn from its format and its marks, the same on the card (components/TableView.tsx) and in the
 * full-size sheet (sheets/SheetGrid.tsx): attributes and custom properties that format-bar.css gives their look.
 */
import type { CSSProperties } from "react";
import { edgesOf, formatCellNumber, type CellFormat, type CellTone, type MarkLook } from "@foundation/protocol";
import type { Cell } from "../engine/workbook";
import { formatValue } from "./cellText";

/** each tone's data colour, the same in every place a tone is drawn */
export const TONE_VIZ: Record<CellTone, number> = { good: 3, warn: 2, bad: 6, info: 1, violet: 4, teal: 5, grey: 7 };
export const TONE_NAMES: Record<CellTone, string> = { good: "Green", warn: "Amber", bad: "Red", info: "Blue", violet: "Violet", teal: "Teal", grey: "Grey" };

export function cellAttrs(f: CellFormat, mark?: MarkLook | null) {
  return {
    "data-mark": mark?.tone,
    "data-bar": mark?.bar ? true : undefined,
    "data-scale": mark?.scale ? true : undefined,
    "data-bold": f.bold || undefined,
    "data-italic": f.italic || undefined,
    "data-line": f.underline && f.strike ? "both" : f.underline ? "under" : f.strike ? "strike" : undefined,
    "data-align": f.align,
    "data-valign": f.valign,
    "data-ink": f.ink,
    "data-fill": f.fill,
    "data-num": f.num,
    "data-wrap": f.wrap || undefined,
    "data-border": f.border || undefined,
    "data-edges": edgesOf(f) || undefined,
  };
}

export function cellStyle(f: CellFormat, mark?: MarkLook | null): CSSProperties | undefined {
  if (!f.size && !mark?.bar && !mark?.scale) return undefined;
  return {
    ...(f.size ? { "--cell-size": `${f.size}px` } : {}),
    ...(mark?.bar ? { "--bar-tone": `var(--viz-${TONE_VIZ[mark.bar.tone]})`, "--bar-at": `${(mark.bar.at * 100).toFixed(1)}%` } : {}),
    ...(mark?.scale ? { "--scale-tone": `var(--viz-${TONE_VIZ[mark.scale.tone]})`, "--scale-at": `${(4 + mark.scale.at * 48).toFixed(1)}%` } : {}),
  } as CSSProperties;
}

/** a cell's value in words, as its format shows it */
export function cellWords(cell: Cell | undefined, f: CellFormat, year = false): string {
  if (!cell) return "";
  if (cell.error) return cell.error;
  return ((f.num || f.dp !== undefined) && formatCellNumber(cell.value, f.num, undefined, f)) || formatValue(cell.value, year);
}
