/**
 * A card's size and a table's cells, for agents (2026-12-22). Until now an agent could make a card and not size it, or
 * fill a table and not correct a cell: a swarm rebuilt the table beside the first and marked the old one superseded
 * (docs/grids/README.md). `size_card` is what a person's pull on a corner or a column's edge does, within the same
 * bounds; `set_cells` writes named cells and leaves every other as it was.
 */

import { z } from "zod";
import { boardMaps, COLUMN_TYPES, gridPlaceFrom, LAYOUT_COLUMNS_MAX, sectionModeFrom, TABLE_MAX_COLS, TABLE_MAX_ROWS, tableCellMap, type ColumnType, type TableDoc } from "@foundation/protocol";
import { editBoard } from "./boards.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

/** as far as a person's own pull goes (client store.ts COL_MIN … ROW_MAX) */
const COL = { min: 56, max: 960 };
const ROW = { min: 28, max: 480 };
const MAX_COLS = TABLE_MAX_COLS;
const MAX_ROWS = TABLE_MAX_ROWS;

/** "B3" → its column and row (0-based), or null */
export function cellAt(ref: string): { c: number; r: number } | null {
  const m = /^\s*([A-Za-z]{1,3})([1-9]\d{0,4})\s*$/.exec(ref);
  if (!m) return null;
  let c = 0;
  for (const ch of m[1].toUpperCase()) c = c * 26 + ch.charCodeAt(0) - 64;
  return { c: c - 1, r: Number(m[2]) - 1 };
}

const pick = (ctx: ToolCtx, id: string, doc: Parameters<Parameters<typeof editBoard>[2]>[0]) => {
  const m = boardMaps(doc);
  const o = m.objects.get(id);
  if (!o) throw new HttpError(404, `no card ${id} on this grid`);
  if (m.sections.get(o.sectionId)?.archived) throw new HttpError(409, "That card is in an archived section");
  return { m, o };
};
const tableOf = (ctx: ToolCtx, id: string, doc: Parameters<typeof pick>[2]) => {
  const { m, o } = pick(ctx, id, doc);
  if (o.kind !== "table") throw new HttpError(400, `“${o.name}” isn't a table`);
  return { m, t: o as TableDoc };
};

export function shapeTools({ touch }: { touch(ctx: ToolCtx, objectId: string | undefined, text: string): void }): BoardTool[] {
  return [
    {
      name: "size_card",
      description:
        "Size a card as a person pulling its corner does: w and h in grid px for a note, picture, chart, page or panel. For a table instead: column_widths and row_heights (grid px, in order; null keeps the standard 148 × 40) and column_types (how each column is drawn and edited; null is text). Make a column wide enough for its words, since a long cell is cut, and a row taller than 40 wraps its words. cell stands the card at a cell of its Grid section, column c and row r counted from 0: an Auto section's cells are 80 px with 16 between them, a card covers as many as its size rounds to, and a card already there makes room by moving down. folded: true folds a card to its bar (a table's says its name, rows and columns; what reads it, such as a chart, keeps drawing), false opens it.",
      schema: z.object({
        id: z.string(),
        w: z.number().min(120).max(2400).optional(),
        h: z.number().min(40).max(2400).optional(),
        column_widths: z.array(z.number().min(COL.min).max(COL.max).nullable()).max(MAX_COLS).optional(),
        row_heights: z.array(z.number().min(ROW.min).max(ROW.max).nullable()).max(MAX_ROWS).optional(),
        column_types: z.array(z.enum(COLUMN_TYPES as unknown as [string, ...string[]]).nullable()).max(MAX_COLS).optional(),
        cell: z.object({ c: z.number().int().min(0).max(LAYOUT_COLUMNS_MAX * 8 - 1), r: z.number().int().min(0).max(10_000) }).optional(),
        folded: z.boolean().optional(),
        request_id: z.string().optional(),
      }),
      write: true,
      run: (ctx, i: { id: string; w?: number; h?: number; folded?: boolean; cell?: { c: number; r: number }; column_widths?: (number | null)[]; row_heights?: (number | null)[]; column_types?: (string | null)[] }) => {
        const name = editBoard(ctx.boardId, "agent", (doc) => {
          const { m, o } = pick(ctx, i.id, doc);
          const isTable = o.kind === "table";
          if (isTable && (i.w !== undefined || i.h !== undefined)) throw new HttpError(400, "A table is as large as its cells: give column_widths and row_heights");
          if (!isTable && (i.column_widths || i.row_heights || i.column_types)) throw new HttpError(400, `“${o.name}” isn't a table: give w and h`);
          const next = isTable
            ? { ...o, ...(i.column_widths ? { colWidths: i.column_widths } : {}), ...(i.row_heights ? { rowHeights: i.row_heights } : {}), ...(i.column_types ? { colTypes: i.column_types as (ColumnType | null)[] } : {}) }
            : { ...o, ...(i.w !== undefined ? { w: Math.round(i.w) } : {}), ...(i.h !== undefined ? { h: Math.round(i.h) } : {}) };
          // what a person's menu folds: not a picture or a Text (no bar to fold to), nor what fills or is pinned to its section
          if (i.folded && (o.kind === "media" || (o.kind === "note" && o.line) || o.pinned || m.sections.get(o.sectionId)?.host === o.id)) throw new HttpError(400, `“${o.name}” can't be folded: it has no bar of its own here`);
          const sec = m.sections.get(o.sectionId);
          if (i.cell && (!sec || sectionModeFrom(sec) !== "grid")) throw new HttpError(400, "Only a Grid section has cells: arrange_section with mode grid first");
          m.objects.set(o.id, { ...next, ...(i.cell ? { cell: gridPlaceFrom(i.cell), float: false } : {}), ...(i.folded !== undefined ? { folded: i.folded } : {}) } as never);
          return o.name;
        });
        touch(ctx, i.id, `sized “${name}”`);
        return "sized";
      },
    },
    {
      name: "set_cells",
      description:
        "Write cells of a table by their place (\"B3\": column B, row 3; row 1 is the header): text, a number or a formula, or null to empty it. Every other cell stays as it is, and the table grows to hold a cell past its edge. A table wired from another card is refilled from its wire: correct the source instead.",
      schema: z.object({ table: z.string(), cells: z.record(z.union([z.string().max(4000), z.number(), z.null()])).describe('{"B3": 42, "C3": "=B3*2"}'), request_id: z.string().optional() }),
      write: true,
      run: (ctx, i: { table: string; cells: Record<string, string | number | null> }) => {
        const entries = Object.entries(i.cells);
        if (!entries.length || entries.length > 1000) throw new HttpError(400, "Give between 1 and 1000 cells");
        const at = entries.map(([ref, v]) => {
          const p = cellAt(ref);
          if (!p || p.c >= MAX_COLS || p.r >= MAX_ROWS) throw new HttpError(400, `“${ref.slice(0, 20)}” isn't a cell: write B3`);
          return { ...p, v: v === null ? "" : String(v) };
        });
        const name = editBoard(ctx.boardId, "agent", (doc) => {
          const { m, t } = tableOf(ctx, i.table, doc);
          if ([...m.links.values()].some((l) => l.to?.panel === t.id && l.to?.port === "rows")) throw new HttpError(409, `“${t.name}” is filled from a wire: change what it is wired to`);
          const cols = Math.max(t.cols, ...at.map((p) => p.c + 1));
          const rows = Math.max(t.rows, ...at.map((p) => p.r + 1));
          if (cols !== t.cols || rows !== t.rows) m.objects.set(t.id, { ...t, cols, rows });
          const map = tableCellMap(doc, t.id);
          for (const p of at) {
            const k = `${p.c},${p.r}`;
            if (!p.v) map.delete(k);
            else if (map.get(k) !== p.v) map.set(k, p.v);
          }
          return t.name;
        });
        touch(ctx, i.table, `wrote ${entries.length} cell${entries.length === 1 ? "" : "s"} of “${name}”`);
        return "written";
      },
    },
  ];
}
