/**
 * Columns of sections (2026-12-22, Josh: "a series of sections in a vertical column"; docs/agent-harness.md §6): a
 * whole grid's sections laid as columns on one set of rows, in one change. add_section opens tracks one at a time and
 * can't say how wide or tall; this says all of it, and says it again as the content grows. Cards never move between
 * sections and none is removed.
 */

import { z } from "zod";
import { boardMaps, DEFAULT_COL_W, DEFAULT_ROW_H, uid, type SectionDoc } from "@foundation/protocol";
import { editBoard } from "./boards.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

/** the least and most a person's own drag gives a track (client store.ts MIN_COL_W, MIN_ROW_H, resizeTracks) */
const COL = { min: 420, max: 2600 };
const ROW = { min: 340, max: 2400 };

interface Spec {
  columns: Array<{ width?: number; sections: Array<{ name: string; rows?: number }> }>;
  row_heights?: number[];
}

export function layColumns(boardId: string, spec: Spec) {
  const names = spec.columns.flatMap((c) => c.sections.map((s) => s.name.trim().toLowerCase()));
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new HttpError(400, `“${twice}” is named twice: a section stands in one place`);
  return editBoard(boardId, "agent", (doc) => {
    const m = boardMaps(doc);
    const top = [...m.sections.values()].filter((s) => !s.parent && !s.archived);
    const find = (ref: string) => {
      const byId = top.find((s) => s.id === ref);
      const named = top.filter((s) => s.name.trim().toLowerCase() === ref.trim().toLowerCase());
      if (!byId && named.length > 1) throw new HttpError(409, `two sections are called “${ref}”: name it by its id`);
      return byId ?? named[0];
    };
    const placed = new Set<string>();
    const made: string[] = [];
    const out: SectionDoc[] = [];
    let rows = 1;
    spec.columns.forEach((col, c) => {
      let r = 0;
      for (const s of col.sections) {
        const span = s.rows ?? 1;
        const had = find(s.name);
        if (had && placed.has(had.id)) throw new HttpError(400, `“${had.name}” is named twice: a section stands in one place`);
        const next: SectionDoc = { ...(had ?? { id: uid("sec"), name: s.name.trim() }), c0: c, c1: c, r0: r, r1: r + span - 1 } as SectionDoc;
        if (!had) made.push(next.name);
        placed.add(next.id);
        out.push(next);
        r += span;
      }
      rows = Math.max(rows, r);
    });
    // a section on the grid the columns don't name would be drawn over: nothing is moved until all have a place
    const left = top.filter((s) => !placed.has(s.id));
    if (left.length) throw new HttpError(409, `give every section on the grid a place: ${left.map((s) => `“${s.name}”`).join(", ")} ${left.length === 1 ? "has" : "have"} none`);
    for (const s of out) m.sections.set(s.id, s);
    const heights = Array.from({ length: rows }, (_, i) => Math.round(spec.row_heights?.[i] ?? DEFAULT_ROW_H));
    m.grid.set("tracks", { cols: spec.columns.map((c) => Math.round(c.width ?? DEFAULT_COL_W)), rows: heights });
    return { made, sections: out.map((s) => ({ id: s.id, name: s.name, column: s.c0 + 1, row: s.r0 + 1, ...(s.r1 > s.r0 ? { rows: s.r1 - s.r0 + 1 } : {}) })) };
  });
}

export function columnTools({ touch }: { touch(ctx: ToolCtx, objectId: string | undefined, text: string): void }): BoardTool[] {
  return [
    {
      name: "lay_columns",
      description:
        "Lay the whole grid out as columns of sections, each read top to bottom, on one shared set of rows: name every column's sections in order, and sections not there yet are made. A section can cover several rows (`rows`). Widths and row heights are in grid px (a section's cards are drawn smaller when they don't fit, so give a full section more room). Every section on the grid must be named; cards stay in their sections. Call it again to change sizes or order.",
      schema: z.object({
        columns: z.array(z.object({ width: z.number().min(COL.min).max(COL.max).optional(), sections: z.array(z.object({ name: z.string().trim().min(1).max(80), rows: z.number().int().min(1).max(12).optional() })).min(1).max(24) })).min(1).max(12),
        row_heights: z.array(z.number().min(ROW.min).max(ROW.max)).max(48).optional().describe("each row's height, top to bottom (1160 when left out)"),
        request_id: z.string().optional(),
      }),
      write: true,
      run: (ctx, i: Spec) => {
        const out = layColumns(ctx.boardId, i);
        touch(ctx, undefined, `laid the grid out in ${i.columns.length} columns of ${out.sections.length} sections${out.made.length ? `, ${out.made.length} of them new` : ""}`);
        return out;
      },
    },
  ];
}
