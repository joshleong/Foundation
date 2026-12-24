/**
 * Charts on the one tool surface (tools.ts spreads these into TOOLS, so runTool's request_id replay, viewer refusal and
 * audit row apply as to any tool). A chart holds which table and which columns (protocol charts.ts), never a number, so
 * both tools check the spec against the table as it stands and answer with what the chart shows, in words.
 */

import { z } from "zod";
import type * as Y from "yjs";
import { boardMaps, CHART_SERIES_MAX, CHART_STATUSES, CHART_TYPES, chartDocFrom, chartOf, describeChart, type ChartDoc, type PanelDoc, type PanelKind, type TableDoc } from "@foundation/protocol";
import { editBoard, getBoard } from "./boards.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

interface Helpers {
  addPanel(ctx: ToolCtx, p: { section?: string; panel: PanelKind; name: string; w?: number; h?: number; chart?: ChartDoc }): PanelDoc;
  touch(ctx: ToolCtx, objectId: string | undefined, text: string): void;
}

const seriesSchema = z
  .array(z.union([z.string().min(1).max(200), z.object({ column: z.string().min(1).max(200), status: z.enum(CHART_STATUSES).optional() })]))
  .min(1)
  .max(CHART_SERIES_MAX)
  .describe(`the columns to draw, by header, at most ${CHART_SERIES_MAX}: "Revenue", or { column, status } when one series is projected or simulated and another isn't`);
const statusSchema = z.enum(CHART_STATUSES).describe("projected or simulated: every series that doesn't say its own is drawn dashed or lighter and named so. Say it whenever the numbers aren't measured or booked");
const spec = {
  type: z.enum(CHART_TYPES).describe("bar (amounts side by side), stacked (parts of a whole), line (over time) or area (one or two series over time; areas overlap, they don't stack)"),
  x: z.string().min(1).max(200).describe("the column along the bottom, by header: a month, an hour, a name"),
  unit: z.string().max(20).describe("what bare numbers in the cells are in: $, $M (the cells are millions), %, MW. A cell that says its own ($1.2M, 3.2 MW) is read as it says"),
  axis: z.string().max(60).describe("the y axis's title, in a word or two"),
  rows: z.number().int().min(1).max(5000).describe("how many rows under the header are data, so a total row under them is left out"),
  w: z.number().min(240).max(2400),
  h: z.number().min(180).max(1600),
};

type SeriesIn = Array<string | { column: string; status?: ChartDoc["series"][number]["status"] }>;
interface SpecIn {
  table?: string;
  type?: ChartDoc["type"];
  x?: string;
  series?: SeriesIn;
  status?: ChartDoc["series"][number]["status"];
  unit?: string;
  axis?: string;
  rows?: number;
}

function tableOn(doc: Y.Doc, ref: string): TableDoc {
  const tables = [...boardMaps(doc).objects.values()].filter((o): o is TableDoc => o?.kind === "table");
  const named = tables.filter((t) => t.id === ref || String(t.name).trim().toLowerCase() === ref.trim().toLowerCase());
  const t = tables.find((x) => x.id === ref) ?? named[0];
  if (!t) throw new HttpError(404, `No table “${ref}” on this grid${tables.length ? `. Its tables: ${tables.slice(0, 12).map((x) => `“${x.name}” (${x.id})`).join(", ")}` : ": make one with add_table first"}`);
  if (t.id !== ref && named.length > 1) throw new HttpError(409, `${named.length} tables are named “${ref}”: say which by id (${named.map((x) => x.id).join(", ")})`);
  return t;
}

/** the spec a call asks for, over what the card has; refused in words when the table can't answer it (an empty table may fill later) */
function specFor(doc: Y.Doc, was: ChartDoc | null, i: SpecIn): ChartDoc {
  const series = i.series?.map((s) => (typeof s === "string" ? { column: s } : s)) ?? was?.series;
  const next = chartDocFrom({
    ...(was ?? {}),
    ...Object.fromEntries(Object.entries(i).filter(([k, v]) => v !== undefined && k !== "status")),
    series: series?.map((s) => ({ column: s.column, status: i.series ? (s.status ?? i.status) : (i.status ?? s.status) })),
    table: i.table !== undefined ? tableOn(doc, i.table).id : was?.table,
  });
  if (!next) throw new HttpError(400, "A chart needs a table, an x column and at least one series column, by their headers");
  const { data } = chartOf(doc, { chart: next });
  if (!data.ok && data.code !== "empty") throw new HttpError(400, data.why);
  return next;
}

export function chartTools({ addPanel, touch }: Helpers): BoardTool[] {
  return [
    {
      name: "add_chart",
      description:
        "Draw a table on this grid as a graph: a card that reads the table live, so an edited cell moves the chart and nothing is copied. Put the numbers in a table first (add_table: a header row, then rows; $1,250,000, 12.5%, 3.2 MW and formulas all read), then name it here with the column along the bottom and up to five columns to draw. One chart has one unit: two measures are two charts. Name it with the finding, as a sentence (“Storage flattens the evening peak”), not the topic. A line from the table to the chart is drawn by itself. Answers with what the chart shows in words: check it says what you meant.",
      schema: z.object({ section: z.string().optional(), name: z.string().trim().min(1).max(200).describe("the finding the chart shows; it is the chart's title"), table: z.string().min(1).max(200).describe("the table's id, or its name"), type: spec.type, x: spec.x, series: seriesSchema, unit: spec.unit.optional(), axis: spec.axis.optional(), status: statusSchema.optional(), rows: spec.rows.optional(), w: spec.w.optional(), h: spec.h.optional(), request_id: z.string().optional() }),
      write: true,
      run: (ctx: ToolCtx, { section, name, w, h, request_id: _r, ...i }: SpecIn & { section?: string; name: string; w?: number; h?: number; request_id?: string }) => {
        const doc = getBoard(ctx.boardId).doc;
        const card = addPanel(ctx, { section, panel: "chart", name, w, h, chart: specFor(doc, null, i) });
        touch(ctx, card.id, `drew the chart “${name}”`);
        return { id: card.id, section: card.sectionId, chart: card.chart, shows: describeChart(doc, card) };
      },
    },
    {
      name: "set_chart",
      description: "Change a chart: its table, columns, type, unit, axis title, what is projected or simulated, how many rows are data (rows: 0 for all of them), its title or its size. What you leave out stays. An empty unit or axis (\"\") takes it off, and status: \"none\" makes every series an ordinary one. An ordinary change: a person's ⌘Z takes it back.",
      schema: z.object({ card: z.string().describe("the chart's id"), name: z.string().trim().min(1).max(200).optional(), table: z.string().min(1).max(200).optional(), type: spec.type.optional(), x: spec.x.optional(), series: seriesSchema.optional(), unit: spec.unit.optional(), axis: spec.axis.optional(), status: z.union([statusSchema, z.literal("none")]).optional(), rows: z.number().int().min(0).max(5000).optional(), w: spec.w.optional(), h: spec.h.optional(), request_id: z.string().optional() }),
      write: true,
      run: (ctx: ToolCtx, { card, name, w, h, status, request_id: _r, ...i }: Omit<SpecIn, "status"> & { status?: SpecIn["status"] | "none"; card: string; name?: string; w?: number; h?: number; request_id?: string }) => {
        const out = editBoard(ctx.boardId, "agent", (doc) => {
          const m = boardMaps(doc);
          const o = m.objects.get(card);
          if (o?.kind !== "panel" || o.panel !== "chart") throw new HttpError(404, `No chart ${card} on this grid`);
          let was = chartDocFrom(o.chart);
          if (was && status === "none") was = { ...was, series: was.series.map(({ column }) => ({ column })) };
          const next: PanelDoc = { ...o, ...(name ? { name } : {}), ...(w ? { w } : {}), ...(h ? { h } : {}), chart: specFor(doc, was, { ...i, ...(status && status !== "none" ? { status } : {}) }) };
          m.objects.set(o.id, next);
          return next;
        });
        touch(ctx, out.id, `changed the chart “${out.name}”`);
        return { id: out.id, chart: out.chart, shows: describeChart(getBoard(ctx.boardId).doc, out) };
      },
    },
  ] as unknown as BoardTool[];
}
