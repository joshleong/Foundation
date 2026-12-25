/**
 * Charts on the one tool surface (tools.ts spreads these into TOOLS, so runTool's request_id replay, viewer refusal and
 * audit row apply as to any tool). A chart holds which table and which columns (protocol charts.ts), never a number, so
 * both tools check the spec against the table as it stands and answer with what the chart shows, in words.
 */

import { z } from "zod";
import type * as Y from "yjs";
import { boardMaps, CHART_HEADLINES, CHART_KINDS, CHART_PINS_MAX, CHART_SERIES_MAX, CHART_STATUSES, CHART_TYPES, chartCard, chartDocFrom, chartOf, describeChart, seriesMax, type ChartDoc, type PanelDoc, type PanelKind, type TableDoc } from "@foundation/protocol";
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
  .max(seriesMax("contours"))
  .describe(`the columns to draw, by header, at most ${CHART_SERIES_MAX} (contours, streams and heat take up to ${seriesMax("contours")}): "Revenue", or { column, status } when one series is projected or simulated and another isn't`);
const statusSchema = z.enum(CHART_STATUSES).describe("projected or simulated: every series that doesn't say its own is drawn in fine lines (projected) or dots (simulated) and named so. Say it whenever the numbers aren't measured or booked");
const spec = {
  type: z.enum(CHART_TYPES).describe(
    [
      "The kind, by the question it answers. Pick the one that shows the finding; a grid of nothing but bars says little.",
      "How much: bar; stacked (parts adding up); dots (a count you could make: columns of dots); lollipop (many rows, light); waterfall (steps that add to a total: the last row, called Total, is drawn whole); meters (a share on each row); bullet (each row against its target column); range (from one number to another, two columns); funnel (what is left at each step).",
      "Over time: line; area; step (a price or a setting that holds, then jumps); needles (one curve with its peak picked out); field (one curve as a cloud of dots, each the same amount); band (three columns: low, middle, high); contours (3 to 48 lines read as one shape); streams (many lines that cross); surface (up to five curtains in depth); timeline (two columns: start, end; dates, or numbers when unit says what they are in, as min or days; rows with one name share a lane).",
      "How things relate: scatter (x is a number column; size, group and label can name columns); slope (each row from one state to the next); heat (rows by columns); radial (hours round a clock); sankey (x is where a flow comes from, to is where it goes).",
      "How a line runs: process (each row a step in order and how long it takes one unit, up to 16: a simulation worked out from the times, with units waiting before the slowest; target names a column saying how often one is asked for).",
      "Parts of a whole: ring; waffle (a count in dots); treemap (many parts). One number: figure (the headline, with how it got there).",
    ].join(" "),
  ),
  x: z.string().min(1).max(200).describe("the column along the bottom, by header: a month, an hour, a name"),
  unit: z.string().max(20).describe("what bare numbers in the cells are in: $, $M (the cells are millions), %, MW. A cell that says its own ($1.2M, 3.2 MW) is read as it says"),
  axis: z.string().max(60).describe("the y axis's title, in a word or two"),
  rows: z.number().int().min(1).max(5000).describe("how many rows under the header are data, so a total row under them is left out"),
  to: z.string().max(200).describe("sankey: the column a flow goes to, by header (x is where it comes from)"),
  target: z.string().max(200).describe("bullet: the column each row aims at, by header, in the same unit. process: how often one is asked for, in the same unit"),
  size: z.string().max(200).describe("scatter: the column that sizes each point, by header"),
  group: z.string().max(200).describe("scatter, timeline: the column saying what each row belongs to, by header. In a timeline a group called Planned or Projected is drawn in fine lines, Simulated or Illustrative in dots"),
  label: z.string().max(200).describe("scatter: the column that names each point, by header"),
  focus: z.string().max(200).describe("the one thing the chart is about, a series by its header or a row by its name: it alone wears the accent. Left out, it is the highest"),
  headline: z.enum(CHART_HEADLINES).describe("the number the chart leads with, large, worked out from the cells: never typed, so it can't go stale"),
  pins: z.array(z.object({ at: z.string().min(1).max(200), text: z.string().trim().min(1).max(90), series: z.string().max(200).optional() })).max(CHART_PINS_MAX).describe("a few words standing on a point: { at: the row's name, text, series? }. For the why, not the value. Drawn where a chart has something along its bottom (columns, lines, areas); on the others they are read by pointing"),
  w: z.number().min(240).max(2400),
  h: z.number().min(180).max(1600),
};
/** the parts of a spec that may be left out, and taken off again with "" */
const more = { to: spec.to.optional(), target: spec.target.optional(), size: spec.size.optional(), group: spec.group.optional(), label: spec.label.optional(), focus: spec.focus.optional(), pins: spec.pins.optional() };

type SeriesIn = Array<string | { column: string; status?: ChartDoc["series"][number]["status"] }>;
interface SpecIn extends Partial<Pick<ChartDoc, "to" | "target" | "size" | "group" | "label" | "focus" | "pins">> {
  headline?: ChartDoc["headline"];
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

/** more series than the kind tells apart is refused, never cut to fit: a chart that dropped a column would lie */
function tooMany(type: ChartDoc["type"], n: number) {
  if (n > seriesMax(type)) throw new HttpError(400, `invalid input: a ${CHART_KINDS[type].words} draws at most ${seriesMax(type)} ${seriesMax(type) === 1 ? "column" : "columns"}, and ${n} were named`);
}

/** the spec a call asks for, over what the card has; refused in words when the table can't answer it (an empty table may fill later) */
function specFor(doc: Y.Doc, was: ChartDoc | null, i: SpecIn): ChartDoc {
  tooMany(i.type ?? was?.type ?? "bar", (i.series ?? was?.series)?.length ?? 0);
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

/** the size its numbers deserve (protocol chartCard), when there is something to draw */
function roomOf(doc: Y.Doc, chart: ChartDoc) {
  const { data } = chartOf(doc, { chart });
  return data.ok ? chartCard(data) : null;
}
/** said to the agent when it asked for a card much larger than the numbers fill */
const tooRoomy = (fit: ReturnType<typeof roomOf>, w?: number, h?: number) => (fit && ((w ?? 0) > fit.w * 1.35 || (h ?? 0) > fit.h * 1.35) ? { fits: `These numbers fill about ${fit.w} by ${fit.h}; a larger card stands partly empty` } : {});

export function chartTools({ addPanel, touch }: Helpers): BoardTool[] {
  return [
    {
      name: "add_chart",
      description:
        "Draw a table on this grid as a graph: a card that reads the table live, so an edited cell moves the chart and nothing is copied. Put the numbers in a table first (add_table: a header row, then rows; $1,250,000, 12.5%, 3.2 MW and formulas all read), then name it here with the column along the bottom and the columns to draw. Pick the kind that shows the finding: for anything in order (years, months, hours) that is an area, a line with its shade fading under it, and not bars. Leave w and h out and the card takes the size its numbers fill; a few values in a wide card read as empty. Say what it is about (focus), and pin the why to a point. One chart has one unit: two measures are two charts. Name it with the finding, as a sentence (“Storage flattens the evening peak”), not the topic. A line from the table to the chart is drawn by itself. Answers with what the chart shows in words: check it says what you meant.",
      schema: z.object({ section: z.string().optional(), name: z.string().trim().min(1).max(200).describe("the finding the chart shows; it is the chart's title"), table: z.string().min(1).max(200).describe("the table's id, or its name"), type: spec.type, x: spec.x, series: seriesSchema, unit: spec.unit.optional(), axis: spec.axis.optional(), status: statusSchema.optional(), rows: spec.rows.optional(), headline: spec.headline.optional(), ...more, w: spec.w.optional(), h: spec.h.optional(), request_id: z.string().optional() }),
      write: true,
      run: (ctx: ToolCtx, { section, name, w, h, request_id: _r, ...i }: SpecIn & { section?: string; name: string; w?: number; h?: number; request_id?: string }) => {
        const doc = getBoard(ctx.boardId).doc;
        const chart = specFor(doc, null, i);
        const fit = roomOf(doc, chart);
        const card = addPanel(ctx, { section, panel: "chart", name, w: w ?? fit?.w, h: h ?? fit?.h, chart });
        touch(ctx, card.id, `drew the chart “${name}”`);
        return { id: card.id, section: card.sectionId, chart: card.chart, shows: describeChart(doc, card), ...tooRoomy(fit, w, h) };
      },
    },
    {
      name: "set_chart",
      description: "Change a chart: its table, columns, type, unit, axis title, what is projected or simulated, how many rows are data (rows: 0 for all of them), what it is about, its headline, its pins, its title or its size. What you leave out stays. An empty unit, axis, focus or column (\"\") takes it off, pins: [] takes them all off, headline: \"none\" takes it off, and status: \"none\" makes every series an ordinary one. An ordinary change: a person's ⌘Z takes it back.",
      schema: z.object({ card: z.string().describe("the chart's id"), name: z.string().trim().min(1).max(200).optional(), table: z.string().min(1).max(200).optional(), type: spec.type.optional(), x: spec.x.optional(), series: seriesSchema.optional(), unit: spec.unit.optional(), axis: spec.axis.optional(), status: z.union([statusSchema, z.literal("none")]).optional(), rows: z.number().int().min(0).max(5000).optional(), headline: z.union([spec.headline, z.literal("none")]).optional(), ...more, w: spec.w.optional(), h: spec.h.optional(), request_id: z.string().optional() }),
      write: true,
      run: (ctx: ToolCtx, { card, name, w, h, status, headline, request_id: _r, ...i }: Omit<SpecIn, "status" | "headline"> & { status?: SpecIn["status"] | "none"; headline?: SpecIn["headline"] | "none"; card: string; name?: string; w?: number; h?: number; request_id?: string }) => {
        const out = editBoard(ctx.boardId, "agent", (doc) => {
          const m = boardMaps(doc);
          const o = m.objects.get(card);
          if (o?.kind !== "panel" || o.panel !== "chart") throw new HttpError(404, `No chart ${card} on this grid`);
          let was = chartDocFrom(o.chart);
          if (was && status === "none") was = { ...was, series: was.series.map(({ column }) => ({ column })) };
          if (was && headline === "none") was = { ...was, headline: undefined };
          const next: PanelDoc = { ...o, ...(name ? { name } : {}), ...(w ? { w } : {}), ...(h ? { h } : {}), chart: specFor(doc, was, { ...i, ...(status && status !== "none" ? { status } : {}), ...(headline && headline !== "none" ? { headline } : {}) }) };
          m.objects.set(o.id, next);
          return next;
        });
        touch(ctx, out.id, `changed the chart “${out.name}”`);
        return { id: out.id, chart: out.chart, shows: describeChart(getBoard(ctx.boardId).doc, out) };
      },
    },
  ] as unknown as BoardTool[];
}
