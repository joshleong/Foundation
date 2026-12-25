/**
 * A chart card (2026-12-22): a table on the same grid drawn as a graph, and nothing else. The card holds which table,
 * which columns and how; never a number. So it follows the table live, it cannot go stale, and on the grid as it was it
 * shows what the table said then (the reader hands it that document's cells).
 *
 *   - `chartDocFrom` reads the spec as untrusted (any device writes it): null when it isn't one.
 *   - `chartData(spec, table)` is pure: the header row is found, the columns read by name, each cell's number read as
 *     people write them, and the answer is points to draw or one plain sentence saying why there is nothing to draw.
 *   - `sayChart` is the same in words, for an agent checking its own chart and for a reader who can't see it.
 *
 * It never guesses. Two units on one axis, a column that isn't there, or a column of words is refused in words; a cell
 * that isn't a number is a gap, and the chart says which.
 */

import type * as Y from "yjs";
import { cellFormatAt } from "./cellformat.ts";
import { boardMaps, tableCellsOf, type PanelDoc, type TableDoc } from "./index.ts";
import { valuedCells } from "./sheet/boardValues.ts";

/**
 * Every kind of chart, by the question it answers (2026-12-23; docs/charts.md). One table: what it is called in words,
 * how many series it draws, how many rows, and the columns it needs beyond x and its series.
 */
export const CHART_KINDS = {
  // how much, side by side
  bar: { words: "bar chart", rows: 200 },
  stacked: { words: "stacked bar chart", rows: 200 },
  dots: { words: "column chart in dots", rows: 120 },
  lollipop: { words: "lollipop chart", rows: 120 },
  waterfall: { words: "waterfall chart", rows: 40, most: 1 },
  meters: { words: "set of meters", rows: 40 },
  bullet: { words: "set of bars against their targets", rows: 40, most: 1, needs: ["target"] },
  range: { words: "range chart", rows: 40, least: 2, most: 2 },
  funnel: { words: "funnel", rows: 10, most: 1 },
  // over time, or along something
  line: { words: "line chart" },
  area: { words: "area chart" },
  step: { words: "step chart" },
  needles: { words: "needle chart", most: 1 },
  field: { words: "field of dots", most: 1 },
  band: { words: "line with its range", least: 3, most: 3 },
  contours: { words: "family of lines", least: 3, most: 48 },
  streams: { words: "set of streams", least: 2, most: 48 },
  surface: { words: "surface", rows: 200 },
  timeline: { words: "timeline", rows: 400, least: 2, most: 2 },
  // how things relate
  scatter: { words: "scatter plot", most: 3 },
  slope: { words: "slope chart", rows: 24, least: 2 },
  heat: { words: "heat map", rows: 200, most: 48 },
  radial: { words: "clock chart", rows: 96, most: 2 },
  sankey: { words: "flow chart", rows: 120, most: 1, needs: ["to"] },
  // how something runs, worked out from its times
  process: { words: "running line", rows: 16, most: 1 },
  // parts of a whole
  ring: { words: "ring chart", rows: 12, most: 1 },
  waffle: { words: "dot count", rows: 5, most: 1 },
  treemap: { words: "treemap", rows: 60, most: 1 },
  // one number
  figure: { words: "figure", most: 1 },
} as const satisfies Record<string, { words: string; rows?: number; least?: number; most?: number; needs?: readonly ("to" | "target")[] }>;
export type ChartType = keyof typeof CHART_KINDS;
export const CHART_TYPES = Object.keys(CHART_KINDS) as [ChartType, ...ChartType[]];
interface ChartKind { words: string; rows?: number; least?: number; most?: number; needs?: readonly ("to" | "target")[] }
const kindOf = (t: ChartType): ChartKind => CHART_KINDS[t];
/** the most series a kind draws: five are told apart by colour; a family of lines or a heat map is read as one shape */
export const seriesMax = (t: ChartType): number => kindOf(t).most ?? CHART_SERIES_MAX;

/** which number a chart leads with, worked out from its cells: never typed, so it can't go stale */
export const CHART_HEADLINES = ["last", "first", "peak", "low", "total", "average", "change"] as const;
export type ChartHeadline = (typeof CHART_HEADLINES)[number];
/** a few words standing on one of the chart's points */
export interface ChartPin {
  /** the row, by its name along the bottom */
  at: string;
  text: string;
  /** the series it stands on, by header; the first (or the one in focus) when it isn't said */
  series?: string;
}
export const CHART_PINS_MAX = 6;
const PIN_WORDS = 90;
/** what a series is when it isn't measured or booked: drawn dashed or lighter, and named so */
export const CHART_STATUSES = ["projected", "simulated"] as const;
export type ChartStatus = (typeof CHART_STATUSES)[number];

export interface ChartSeriesDoc {
  /** the column, by its header */
  column: string;
  status?: ChartStatus;
}

/** a "chart" card's spec, on the card (`PanelDoc.chart`); the card's name is its title */
export interface ChartDoc {
  type: ChartType;
  /** the table it reads, by id; null when it reads none (its table was not kept, or stayed behind) */
  table: string | null;
  /** the column along the bottom, by its header */
  x: string;
  series: ChartSeriesDoc[];
  /** what the numbers are in: "$", "$M" (the cells are millions), "%", "MW" … */
  unit?: string;
  /** what the y axis measures, in words */
  axis?: string;
  /** how many rows under the header are data; what comes after them (a total) is not drawn */
  rows?: number;
  /** where a flow goes (sankey), by header: x is where it comes from */
  to?: string;
  /** what each row aims at (bullet), or how often one is asked for (process), by header, in the chart's unit */
  target?: string;
  /** how large each point is drawn (scatter), by header */
  size?: string;
  /** what each row belongs to (scatter, timeline, treemap), by header: up to five, each its own tone */
  group?: string;
  /** what each point is called (scatter), by header */
  label?: string;
  /** the one thing the chart is about: a series by its header, or a row by its name. It alone wears the accent */
  focus?: string;
  headline?: ChartHeadline;
  pins?: ChartPin[];
}
/** the spec's other columns, by the job they do */
const ROLES = ["to", "target", "size", "group", "label"] as const;

export const CHART_W = 560;
export const CHART_H = 360;
/** one series to a colour (`--chart-1` … `--chart-5`): a sixth could not be told apart, so it is refused */
export const CHART_SERIES_MAX = 5;
/** the most rows a chart reads, and the most a bar chart can draw as bars */
export const CHART_ROWS_MAX = 5000;
export const CHART_BARS_MAX = 200;
const NAME_MAX = 200;
const WORD_MAX = 60;

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const words = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const oneOf = <T extends string>(v: unknown, of: readonly T[]): T | undefined => (typeof v === "string" && (of as readonly string[]).includes(v) ? (v as T) : undefined);

/** a chart's spec read from untrusted data, rebuilt from the fields named here; null when it can't be one */
export function chartDocFrom(v: unknown): ChartDoc | null {
  if (!isRec(v)) return null;
  const x = words(v.x, NAME_MAX);
  if (!x || !Array.isArray(v.series)) return null;
  const type = oneOf(v.type, CHART_TYPES) ?? "bar";
  const series: ChartSeriesDoc[] = [];
  for (const s of v.series.slice(0, seriesMax(type))) {
    const column = words(isRec(s) ? s.column : s, NAME_MAX);
    if (!column || series.some((o) => same(o.column, column))) continue;
    const status = isRec(s) ? oneOf(s.status, CHART_STATUSES) : undefined;
    series.push({ column, ...(status ? { status } : {}) });
  }
  if (!series.length) return null;
  const table = typeof v.table === "string" && /^[\w:.-]{1,80}$/.test(v.table) ? v.table : null;
  const unit = words(v.unit, 20);
  const axis = words(v.axis, WORD_MAX);
  const rows = typeof v.rows === "number" && Number.isInteger(v.rows) && v.rows >= 1 ? Math.min(v.rows, CHART_ROWS_MAX) : undefined;
  const pins: ChartPin[] = [];
  for (const p of Array.isArray(v.pins) ? v.pins.slice(0, CHART_PINS_MAX) : []) {
    const at = isRec(p) ? words(typeof p.at === "number" ? String(p.at) : p.at, NAME_MAX) : undefined;
    const said = isRec(p) ? words(p.text, PIN_WORDS) : undefined;
    const on = isRec(p) ? words(p.series, NAME_MAX) : undefined;
    if (at && said) pins.push({ at, text: said, ...(on ? { series: on } : {}) });
  }
  const more: Partial<ChartDoc> = { focus: words(typeof v.focus === "number" ? String(v.focus) : v.focus, NAME_MAX), headline: oneOf(v.headline, CHART_HEADLINES) };
  for (const r of ROLES) more[r] = words(v[r], NAME_MAX);
  const said = Object.fromEntries(Object.entries(more).filter(([, w]) => w !== undefined));
  return { type, table, x, series, ...(unit ? { unit } : {}), ...(axis ? { axis } : {}), ...(rows ? { rows } : {}), ...said, ...(pins.length ? { pins } : {}) };
}

// ---------- a number as people write it ----------

const CURRENCY: Record<string, string> = { USD: "$", US$: "$", EUR: "€", GBP: "£", JPY: "¥", INR: "₹" };
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, thousands: 1e3, m: 1e6, mm: 1e6, mn: 1e6, million: 1e6, millions: 1e6, b: 1e9, bn: 1e9, billion: 1e9, billions: 1e9, t: 1e12, tn: 1e12, trillion: 1e12, trillions: 1e12 };
/** a unit as written after a number: MW, kWh, °C, m2, kg/m3, days; never a sentence */
const UNIT = /^(?:[a-zµμ°Ω][a-zµμ°Ω]{0,9}[23²³]?(?:\/[a-zµμ°Ω]{1,9}[23²³]?)?)$/i;
const BLANK = /^(?:|[-–—]+|n\/?a|tbd|none|null|\?)$/i;

export interface ReadNumber {
  value: number;
  /** "$", "%", "MW", "$/MWh"; "" for a bare number */
  unit: string;
}

/**
 * One cell as a number: 1250000, "1,250,000", "$1,250,000", "$1.2M", "(1,200)", "12.5%", "3.2 MW", "1.2k".
 * null when it is empty or says it is unknown (a gap); undefined when it says something that isn't a number.
 * `known` is the unit the chart is in: "300K" on a chart in K is 300 kelvin, not 300 thousand.
 */
export function readNumber(cell: string | number | null | undefined, known = ""): ReadNumber | null | undefined {
  if (typeof cell === "number") return Number.isFinite(cell) ? { value: cell, unit: "" } : undefined;
  const s = (cell ?? "").replace(/[\u00a0\u202f]/g, " ").trim();
  if (BLANK.test(s)) return null;
  const m = /^(\()?\s*([-+−])?\s*(US\$|[$€£¥₹]|(?:USD|EUR|GBP|JPY|INR)\s)?\s*([-+−])?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(e[+-]?\d{1,3})?(\s*)([^)]*)(\))?$/i.exec(s);
  if (!m) return undefined;
  const [, open, sign1, cur, sign2, digits, exp, gap, tail, close] = m;
  if (!!open !== !!close || (sign1 && sign2)) return undefined;
  let value = Number(digits!.replace(/,/g, "") + (exp ?? ""));
  if (!Number.isFinite(value)) return undefined;
  if (open || /[-−]/.test(sign1 ?? sign2 ?? "")) value = -value;
  let rest = tail!.trim();
  let unit = cur ? (CURRENCY[cur.trim().toUpperCase()] ?? cur.trim()) : "";
  // a scale: "$1.2M", "1.2M", "12k", "1.2 million". "3 M" without a currency is a unit as written, not a million
  const sc = /^([a-z]+)(?=$|[\s/])/i.exec(rest);
  const scale = sc && SCALE[sc[1]!.toLowerCase()];
  if (scale && rest !== known && (unit || /^(?:bn|mn|tn|[a-z]{4,})$/i.test(sc[1]!) || (!gap && /^(?:k|K|M|MM|B|T)$/.test(sc[1]!)))) {
    value *= scale;
    rest = rest.slice(sc[0].length).trim();
  }
  if (!unit && CURRENCY[rest.toUpperCase()]) {
    unit = CURRENCY[rest.toUpperCase()]!;
    rest = "";
  }
  if (rest === "%") return unit ? undefined : { value, unit: "%" };
  if (!rest) return { value, unit };
  // a price by something: "$45/MWh"
  if (unit) return /^\/\s*/.test(rest) && UNIT.test(rest.slice(1).trim()) ? { value, unit: `${unit}/${rest.slice(1).trim()}` } : undefined;
  return UNIT.test(rest) ? { value, unit: rest } : undefined;
}

/** what a chart's axis is in: `per` is what one written number is worth ("$M": 1e6) */
export interface ChartUnit {
  /** "$", "%", "MW", "$/MWh", or "" */
  unit: string;
  per: number;
}

/** the spec's unit in the cells' own terms: "$M" is dollars, a million to each; "USD" is "$" */
export function chartUnitOf(text: string | undefined): ChartUnit {
  const t = (text ?? "").trim();
  if (!t) return { unit: "", per: 1 };
  const m = /^(US\$|[$€£¥₹]|USD|EUR|GBP|JPY|INR)\s*([a-z]*)\s*(\/\s*\S.*)?$/i.exec(t);
  if (m) {
    const cur = CURRENCY[m[1]!.toUpperCase()] ?? m[1]!;
    const per = m[2] ? SCALE[m[2].toLowerCase()] : 1;
    if (per) return { unit: cur + (m[3] ? m[3].replace(/\s+/g, "") : ""), per };
  }
  return { unit: /^percent$/i.test(t) ? "%" : t, per: 1 };
}

// kW and MW are one measure: a column in one and a unit in the other are converted, never drawn as if equal
const PREFIX: Record<string, number> = { "": 1, k: 1e3, M: 1e6, G: 1e9, T: 1e12 };
function measure(unit: string): { base: string; by: number } | null {
  const m = /^([kMGT]?)(Wh|W|VAh|VA|Hz|J|V|A|g)$/.exec(unit);
  return m ? { base: m[2]!, by: PREFIX[m[1]!]! } : null;
}
/** how many `to` one `from` is; null when they don't measure the same thing */
function convert(from: string, to: string): number | null {
  if (from === to) return 1;
  const a = measure(from);
  const b = measure(to);
  return a && b && a.base === b.base ? a.by / b.by : null;
}

// ---------- the data ----------

export interface ChartTable {
  name: string;
  /** cells by "column,row" from 0, a formula as its value */
  cells: Record<string, string | number>;
}

export interface ChartSeries {
  name: string;
  status?: ChartStatus;
  /** one per row, in order; null is a gap */
  values: (number | null)[];
}

export interface ChartPoints {
  ok: true;
  type: ChartType;
  /** "$", "%", "MW", or "" */
  unit: string;
  axis?: string;
  x: {
    name: string;
    labels: string[];
    /** where each row stands when the column runs in order (hours, days, numbers): the distances are the real ones; null, they are names */
    at: number[] | null;
    /** the column as numbers, where the kind needs them (scatter), and what they are in */
    num?: (number | null)[];
    unit?: string;
  };
  series: ChartSeries[];
  /** the rows' other columns, by the job they do; only those the spec names */
  to?: string[];
  group?: string[];
  label?: string[];
  target?: ChartSeries;
  size?: ChartSeries;
  /** a timeline's values are days: each is a moment, in ms */
  dates?: true;
  /** the one thing the chart is about, found: a series or a row */
  focus?: { series?: number; row?: number };
  /** as the spec names it: a flow's end has no row of its own */
  focusName?: string;
  headline?: { value: number; label: string; change?: true };
  pins?: { row: number; series: number; text: string }[];
  /** what a reader should know about what was read, a sentence each */
  notes: string[];
}

export interface ChartRefusal {
  ok: false;
  /** `empty`: the columns are there and hold nothing yet; anything else is the spec's to fix */
  code: "no-table" | "no-column" | "no-number" | "units" | "size" | "empty";
  why: string;
}
export type ChartData = ChartPoints | ChartRefusal;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const quoted = (names: string[]) => names.map((n) => `“${n}”`).join(", ");
const text = (v: string | number | undefined) => (v === undefined ? "" : String(v).trim());

/** a column of hours, days or numbers that only goes up, as distances; null when it is names (or goes back) */
function inOrder(labels: string[]): number[] | null {
  const ways: ((s: string) => number)[] = [
    (s) => {
      const m = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(s);
      return m && Number(m[1]) <= 24 ? Number(m[1]) * 60 + Number(m[2]) : NaN;
    },
    (s) => (/^\d{4}-\d{2}(?:-\d{2})?(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.test(s) ? Date.parse(`${s.length === 7 ? `${s}-01` : s.replace(" ", "T")}${s.length > 10 ? "Z" : ""}`) : NaN),
    (s) => (/^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN),
  ];
  for (const read of ways) {
    const at = labels.map(read);
    if (at.every((n, i) => Number.isFinite(n) && (i === 0 || n > at[i - 1]!))) return at;
  }
  return null;
}

/** A chart's spec and its table's cells as points to draw, or the plain sentence saying why it can't be drawn. */
export function chartData(spec: ChartDoc, table: ChartTable | null): ChartData {
  const no = (code: ChartRefusal["code"], why: string): ChartRefusal => ({ ok: false, code, why });
  if (!table) return no("no-table", spec.table ? "The table this chart reads is not on this grid." : "This chart reads no table yet.");
  // what is where: the header row, and how far down the cells go
  const heads: string[] = [];
  let last = 0;
  for (const [k, v] of Object.entries(table.cells)) {
    const [c, r] = k.split(",").map(Number) as [number, number];
    if (!Number.isInteger(c) || !Number.isInteger(r) || c < 0 || r < 0 || c > 1000 || !text(v)) continue;
    if (r === 0) heads[c] = text(v);
    else if (r > last) last = r;
  }
  const known = [...heads].filter((h): h is string => !!h);
  const col = (name: string) => {
    const exact = heads.findIndex((h) => h === name.trim());
    return exact >= 0 ? exact : heads.findIndex((h) => h !== undefined && same(h, name));
  };
  const kind = kindOf(spec.type);
  const lacks = (kind.needs ?? []).find((r) => !spec[r]);
  if (lacks) return no("no-column", lacks === "to" ? `A ${kind.words} needs a column saying where each flow goes: name it in “to”.` : `A ${kind.words} needs a column of targets: name it in “target”.`);
  if (spec.series.length < (kind.least ?? 1)) return no("no-column", spec.type === "band" ? "A line with its range needs three columns: the low, the middle and the high." : spec.type === "timeline" ? "A timeline needs two columns: when each row starts and when it ends." : `A ${kind.words} needs at least ${kind.least} columns to draw.`);
  for (const name of [spec.x, ...spec.series.map((s) => s.column), ...ROLES.flatMap((r) => spec[r] ?? [])])
    if (col(name) < 0) return no("no-column", `The table has no column named “${name}”. ${known.length ? `Its columns are ${quoted(known.slice(0, 26))}.` : "Its first row, where the names go, is empty."}`);

  const xCol = col(spec.x);
  const cols = spec.series.map((s) => col(s.column));
  const cell = (c: number, r: number) => table.cells[`${c},${r}`];
  const notes: string[] = [];
  const end = Math.min(last, spec.rows ?? last, CHART_ROWS_MAX);
  if (last > CHART_ROWS_MAX && (spec.rows ?? last) >= CHART_ROWS_MAX) notes.push(`Only the first ${CHART_ROWS_MAX.toLocaleString("en-US")} rows are drawn.`);
  const rows: number[] = [];
  for (let r = 1; r <= end; r++) if ([xCol, ...cols].some((c) => text(cell(c, r)))) rows.push(r);
  if (!rows.length) return no("empty", `The table “${table.name}” has no rows under its header yet.`);
  if (kind.rows && rows.length > kind.rows) return no("size", `A ${kind.words} draws at most ${kind.rows} rows and this table has ${rows.length.toLocaleString("en-US")}: ${kind.rows === CHART_BARS_MAX ? "draw it as a line" : "group the small ones, or draw it another way"}.`);

  const labels = rows.map((r) => text(cell(xCol, r)));
  // every number once, with the unit it was written in
  const wants = chartUnitOf(spec.unit);
  // a timeline is in days, unless it says what it is in: then it is minutes of a shift, days of a journey
  const dated = spec.type === "timeline" && !spec.unit;
  // a target is read as one more series, in the same unit
  const aim = spec.target ? col(spec.target) : -1;
  if (aim >= 0) cols.push(aim);
  const read = cols.map((c, k) => rows.map((r) => (dated ? readDay(cell(c, r), k === 1) : readNumber(cell(c, r), wants.unit))));
  let unit = wants.unit;
  let first = "";
  for (const [i, list] of read.entries()) {
    for (const n of list) {
      if (!n?.unit) continue;
      if (!unit) unit = n.unit;
      first ||= heads[cols[i]!]!;
      if (convert(n.unit, unit) !== null) continue;
      if (wants.unit) return no("units", `“${heads[cols[i]!]}” is in ${n.unit} and this chart is in ${wants.unit}: one chart draws one unit.`);
      const here = heads[cols[i]!]!;
      return no("units", here === first ? `“${here}” mixes ${unit} and ${n.unit}: one chart draws one unit.` : `“${first}” is in ${unit} and “${here}” is in ${n.unit}: one chart draws one unit.`);
    }
  }
  const unread: string[] = [];
  const drawn: ChartSeriesDoc[] = [...spec.series, ...(aim >= 0 ? [{ column: spec.target! }] : [])];
  const series = drawn.map((s, i): ChartSeries => {
    const name = heads[cols[i]!]!;
    const values = read[i]!.map((n, k) => {
      if (n === undefined && unread.length < 50) unread.push(`“${text(cell(cols[i]!, rows[k]!)).slice(0, 24)}” in ${name}${labels[k] ? `, ${labels[k]}` : ""}`);
      return n ? n.value * (n.unit ? convert(n.unit, unit)! : wants.per) : null;
    });
    return { name, ...(s.status ? { status: s.status } : {}), values };
  });
  // a timeline of moments has no ends
  const hollow = series.find((s, i) => !(spec.type === "timeline" && i === 1) && s.values.every((v) => v === null));
  if (hollow) {
    const i = series.indexOf(hollow);
    return read[i]!.every((n) => n === null) ? no("empty", `“${hollow.name}” is empty: there is nothing to draw yet.`) : no("no-number", `“${hollow.name}” holds no numbers.`);
  }
  if (unread.length) notes.push(`${unread.length === 1 ? "1 cell is" : `${unread.length} cells are`} not a number and left out: ${unread.slice(0, 2).join("; ")}${unread.length > 2 ? " …" : ""}.`);
  const total = labels.at(-1)!;
  if (spec.type !== "waterfall" && rows.length > 2 && /^(?:grand |sub)?totals?\b|^sum\b/i.test(total)) notes.push(`The last row is “${total}” and is drawn as data: say how many rows are data to leave it out.`);
  const target = aim >= 0 ? series.pop() : undefined;
  const words = (name: string | undefined) => (name ? rows.map((r) => text(cell(col(name), r))) : undefined);
  const out: ChartPoints = { ok: true, type: spec.type, unit: dated ? "" : unit, ...(spec.axis ? { axis: spec.axis } : {}), x: { name: heads[xCol]!, labels, at: inOrder(labels) }, series, notes, ...(dated ? { dates: true as const } : {}), ...(target ? { target } : {}) };
  for (const r of ["to", "group", "label"] as const) if (spec[r]) out[r] = words(spec[r]);
  if (spec.type === "scatter") {
    const at = rows.map((r) => readNumber(cell(xCol, r)));
    if (!at.some((n) => n)) return no("no-number", `A scatter plot needs numbers along the bottom, and “${heads[xCol]}” holds none.`);
    out.x.num = at.map((n) => n?.value ?? null);
    out.x.unit = at.find((n) => n?.unit)?.unit ?? "";
  }
  if (spec.size) {
    const list = rows.map((r) => readNumber(cell(col(spec.size!), r)));
    out.size = { name: heads[col(spec.size)]!, values: list.map((n) => n?.value ?? null) };
  }
  pointOut(out, spec);
  if (spec.type === "timeline" && new Set(labels).size > LANES_MAX) return no("size", `A timeline draws at most ${LANES_MAX} lanes and this table names ${new Set(labels).size}: group them.`);
  return out;
}

/** a timeline's rows with one name share a lane, and past this many lanes none can be read */
const LANES_MAX = 60;

/** what the chart is about, the number it leads with and the words standing on it, found in what was read */
function pointOut(d: ChartPoints, spec: ChartDoc) {
  // a point is called by the name written on it, when it has one
  const rowAt = (name: string) => ((d.label ?? []).findIndex((l) => same(l, name)) + 1 || d.x.labels.findIndex((l) => same(l, name)) + 1) - 1;
  if (spec.focus) {
    if (d.to || d.group) d.focusName = spec.focus;
    const s = d.series.findIndex((x) => same(x.name, spec.focus!));
    const r = rowAt(spec.focus);
    if (s >= 0 && (d.series.length > 1 || r < 0)) d.focus = { series: s };
    else if (r >= 0) d.focus = { row: r };
    else if (d.group?.some((g) => same(g, spec.focus!))) d.focus = undefined;
    else if (d.to?.some((t) => same(t, spec.focus!))) d.focus = { row: d.to.findIndex((t) => same(t, spec.focus!)) };
    else d.notes.push(`Nothing here is called “${spec.focus}”, so nothing is picked out.`);
  }
  const main = d.series[d.focus?.series ?? 0]!;
  const how = spec.headline ?? (spec.type === "figure" ? "last" : undefined);
  const at = main.values.flatMap((v, i) => (v === null ? [] : [[v, i] as const]));
  if (how && at.length && !d.dates) {
    const name = (i: number) => (d.series.length > 1 && d.series.length <= 5 ? `${main.name}, ` : "") + (d.x.labels[i] ?? "");
    const [first, last] = [at[0]!, at.at(-1)!];
    const best = (up: boolean) => at.reduce((a, b) => ((up ? b[0] > a[0] : b[0] < a[0]) ? b : a));
    const sum = at.reduce((n, [v]) => n + v, 0);
    if (how === "change") {
      if (first[0] !== 0) d.headline = { value: ((last[0] - first[0]) / Math.abs(first[0])) * 100, label: `${name(first[1])} to ${name(last[1])}`, change: true };
    } else
      d.headline =
        how === "total" ? { value: sum, label: d.series.length > 1 ? `${main.name}, in all` : "in all" }
        : how === "average" ? { value: sum / at.length, label: "on average" }
        : ((p: readonly [number, number]) => ({ value: p[0], label: name(p[1]) }))(how === "first" ? first : how === "last" ? last : best(how === "peak"));
  }
  for (const p of spec.pins ?? []) {
    const row = rowAt(p.at);
    const s = p.series ? d.series.findIndex((x) => same(x.name, p.series!)) : (d.focus?.series ?? 0);
    if (row < 0 || s < 0) d.notes.push(`A note is for “${row < 0 ? p.at : p.series}”, which isn’t here: ${p.text}`);
    else (d.pins ??= []).push({ row, series: s, text: p.text });
  }
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/**
 * A day as people write it, as a moment: 2027-03-14, 2027-03, 14 Mar 2027, March 2027, Q3 2027, 2027. A whole month,
 * quarter or year starts on its first day, and ends when the next begins. null when empty, undefined when it is no day.
 */
export function readDay(cell: string | number | null | undefined, end = false): ReadNumber | null | undefined {
  const s = text(cell ?? undefined);
  if (BLANK.test(s)) return null;
  const span = (y: number, m: number, d: number, to: [number, number, number]) => ({ value: end ? Date.UTC(...to) : Date.UTC(y, m, d), unit: "" });
  const day = (y: number, m: number, d: number) => (m >= 0 && m < 12 && d >= 1 && d <= 31 ? span(y, m, d, [y, m, d + 1]) : undefined);
  const month = (y: number, m: number) => (m >= 0 && m < 12 ? span(y, m, 1, [y, m + 1, 1]) : undefined);
  let m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s);
  if (m) return m[3] ? day(+m[1]!, +m[2]! - 1, +m[3]) : month(+m[1]!, +m[2]! - 1);
  m = /^Q([1-4])[\s-]*(\d{4})$/i.exec(s) ?? null;
  if (m) return span(+m[2]!, (+m[1]! - 1) * 3, 1, [+m[2]!, +m[1]! * 3, 1]);
  m = /^(\d{4})$/.exec(s);
  if (m) return span(+m[1]!, 0, 1, [+m[1]! + 1, 0, 1]);
  m = /^(?:(\d{1,2})\s+)?([a-z]{3,9})\.?\s+(\d{4})$/i.exec(s);
  const mo = m ? MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) : -1;
  if (m && mo >= 0) return m[1] ? day(+m[3]!, mo, +m[1]) : month(+m[3]!, mo);
  return undefined;
}
/** a moment as a day: "14 Mar 2027" */
export const sayDay = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** a number cell set to show as a percent or as money is read as that, so a chart says what the person sees in the table */
export function chartCells(cells: Record<string, string | number>, formats: unknown): Record<string, string | number> {
  if (!isRec(formats)) return cells;
  const out = { ...cells };
  for (const k of Object.keys(formats)) {
    const v = out[k];
    const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v) : NaN;
    if (!Number.isFinite(n)) continue;
    const [c, r] = k.split(",").map(Number) as [number, number];
    const num = cellFormatAt(formats, c, r).num;
    if (num === "percent") out[k] = `${Number((n * 100).toPrecision(12))}%`;
    else if (num === "currency") out[k] = `$${n}`;
  }
  return out;
}

/** a chart's table out of a board document (today's, or the grid as it was), its formulas computed; null when it isn't there */
export function chartTableOf(doc: Y.Doc, table: string | null): ChartTable | null {
  const t = table ? (boardMaps(doc).objects.get(table) as TableDoc | undefined) : undefined;
  if (t?.kind !== "table") return null;
  const raw = tableCellsOf(doc, t.id);
  // the sheet is only built when there is a formula to compute
  const cells = Object.values(raw).some((v) => typeof v === "string" && v.startsWith("=")) ? valuedCells(doc, t.id) : raw;
  return { name: String(t.name ?? ""), cells: chartCells(cells, t.cellFormat) };
}

/** a chart card as it stands in a board document: its spec and its points; what is malformed costs only its own card */
export function chartOf(doc: Y.Doc, card: Pick<PanelDoc, "chart">): { spec: ChartDoc | null; data: ChartData } {
  const spec = chartDocFrom(card.chart);
  if (!spec) return { spec: null, data: { ok: false, code: "no-column", why: "This chart’s settings can’t be read." } };
  try {
    return { spec, data: chartData(spec, chartTableOf(doc, spec.table)) };
  } catch {
    return { spec, data: { ok: false, code: "no-table", why: "The table this chart reads can’t be read." } };
  }
}

// ---------- numbers and the chart in words ----------

const COMPACT: [number, string][] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
const plain = (n: number, places: number) => n.toLocaleString("en-US", { maximumFractionDigits: places });
/** money and bare counts are shortened (120M); a measure never is (12,000 MW is not 12K MW) */
const shortens = (unit: string) => unit === "" || /^[$€£¥₹]/.test(unit);

/** an amount with its unit: "$1,250,000", "12.5%", "3.2 MW", "−$40", "$45/MWh" */
export function sayAmount(n: number, unit: string): string {
  const abs = Math.abs(n);
  const s = plain(abs, abs >= 1000 ? 0 : abs >= 1 ? 2 : 4);
  const cur = /^([$€£¥₹])(.*)$/.exec(unit);
  return `${n < 0 && s !== "0" ? "−" : ""}${cur ? `${cur[1]}${s}${cur[2]}` : unit === "%" ? `${s}%` : `${s}${unit ? ` ${unit}` : ""}`}`;
}

/** an amount short enough to stand on a mark: "$12.5M", "4,200"; a measure's name is over the axis already */
export function sayShort(n: number, unit: string): string {
  const abs = Math.abs(n);
  const [by, letter] = (shortens(unit) && abs >= 10_000 && COMPACT.find(([k]) => abs >= k)) || [1, ""];
  const v = abs / by;
  const s = plain(v, v >= 100 ? 0 : v >= 10 ? 1 : 2);
  return `${n < 0 ? "−" : ""}${/^[$€£¥₹]/.exec(unit)?.[0] ?? ""}${s}${letter}${unit === "%" ? "%" : ""}`;
}

/** an amount short, with what it is in: "$59M", "2,144 units" */
export const sayBrief = (value: number, unit: string) => sayShort(value, unit) + (/^[$€£¥₹%]|^$/.test(unit) ? "" : ` ${unit}`);
/** what one mark of a count stands for: "1 unit", "20 units" */
export const sayEach = (n: number, unit: string) => sayAmount(n, n === 1 ? unit.replace(/([^s])s$/, "$1") : unit);

/** a change as people say it: "+326%", "−12%" */
export const sayChange = (percent: number) => `${percent > 0 ? "+" : percent < 0 ? "−" : ""}${plain(Math.abs(percent), Math.abs(percent) >= 10 ? 0 : 1)}%`;

/** the labels of an axis, all in one style: "$0", "$40M", "$80M"; a measure's name goes over the axis, not on each */
export function sayTicks(ticks: number[], unit: string): string[] {
  const top = Math.max(...ticks.map(Math.abs));
  const [by, letter] = (shortens(unit) && top >= 10_000 && COMPACT.find(([k]) => top >= k)) || [1, ""];
  const step = ticks.length > 1 ? Math.abs(ticks[1]! - ticks[0]!) / by : 1;
  // the fewest places at which every step is still a whole number of its last digit
  let places = 0;
  while (places < 6 && Math.abs(step * 10 ** places - Math.round(step * 10 ** places)) > 1e-6 * step * 10 ** places) places++;
  const cur = /^[$€£¥₹]/.exec(unit)?.[0] ?? "";
  return ticks.map((t) => `${t < 0 ? "−" : ""}${cur}${(Math.abs(t) / by).toLocaleString("en-US", { minimumFractionDigits: t === 0 ? 0 : places, maximumFractionDigits: places })}${t === 0 ? "" : letter}${unit === "%" ? "%" : ""}`);
}

/** the axis's own line: its title, and the measure when the ticks don't carry it ("Demand, MW") */
export function sayAxis(d: Pick<ChartPoints, "unit" | "axis">): string {
  const measure = d.unit === "%" ? "" : d.unit.replace(/^[$€£¥₹](?=.)|^[$€£¥₹]$/, (c) => (d.unit === c ? "" : c));
  return [d.axis, measure].filter(Boolean).join(", ");
}

/**
 * How often a line of steps lets one out: as slow as its slowest step, or as it is asked to (`target`, the first row that
 * says). `row` is that slowest step.
 */
export function linePace(d: ChartPoints): { every: number; row: number; asked: number } {
  const times = d.series[0]!.values.map((v) => v ?? 0);
  const row = times.reduce((m, v, i) => (v > times[m]! ? i : m), 0);
  const asked = Math.max(0, d.target?.values.find((v) => v !== null) ?? 0);
  return { every: Math.max(times[row]!, asked), row, asked };
}
function sayPace(d: ChartPoints): string {
  const p = linePace(d);
  const slow = d.series[0]!.values[p.row] ?? 0;
  return `One comes out every ${sayAmount(p.every, d.unit)}, worked out from these times; the slowest step is ${d.x.labels[p.row]}${p.asked ? `, ${slow > p.asked ? "too slow for" : "within"} the ${sayAmount(p.asked, d.unit)} asked for` : ""}`;
}

/** the chart in words: what it draws, each series' range and where its ends fall, and what was left out */
export function sayChart(d: ChartData): string {
  if (!d.ok) return `Not drawn: ${d.why}`;
  const n = d.x.labels.length;
  const a = `A${/^[aeiou]/.test(kindOf(d.type).words) ? "n" : ""} ${kindOf(d.type).words}`;
  const about = [
    d.headline && `It leads with ${d.headline.change ? sayChange(d.headline.value) : sayAmount(d.headline.value, d.unit)}, ${d.headline.label}`,
    d.type === "process" && sayPace(d),
    d.focus && `The one picked out is ${d.focus.series !== undefined ? d.series[d.focus.series]!.name : (d.label?.[d.focus.row!] ?? d.x.labels[d.focus.row!])}`,
    ...(d.pins ?? []).map((p) => `At ${d.x.labels[p.row]}: ${p.text}`),
  ].filter(Boolean);
  const tail = `${about.length ? ` ${about.map((t) => String(t).replace(/[.]$/, "")).join(". ")}.` : ""}${d.notes.length ? ` ${d.notes.join(" ")}` : ""}`;
  if (d.to || d.type === "timeline") {
    const each = d.x.labels.slice(0, 40).map((l, i) => (d.to ? `${l} to ${d.to[i]}: ${d.series[0]!.values[i] === null ? "no value" : sayAmount(d.series[0]!.values[i]!, d.unit)}` : `${l}: ${[d.series[0]!.values[i], d.series[1]!.values[i]].map((v) => (v === null || v === undefined ? "not said" : d.dates ? sayDay(v) : sayAmount(v, d.unit))).join(" to ")}`));
    const status = d.series.find((s) => s.status)?.status;
    return `${a}, ${n} ${n === 1 ? "row" : "rows"}${status ? ` (${status})` : ""}. ${each.join(". ")}.${tail}`;
  }
  const lines = (d.series.length > 8 ? [d.series[0]!, d.series[Math.floor(d.series.length / 2)]!, d.series.at(-1)!] : d.series).map((s) => {
    const at = s.values.map((v, i) => [v, i] as const).filter((p): p is readonly [number, number] => p[0] !== null);
    const lo = at.reduce((a, b) => (b[0] < a[0] ? b : a));
    const hi = at.reduce((a, b) => (b[0] > a[0] ? b : a));
    const gaps = n - at.length;
    const where = (i: number) => (d.x.labels[i] ? ` at ${d.x.labels[i]}` : "");
    const range = lo[0] === hi[0] ? `${sayAmount(lo[0], d.unit)} throughout` : `min ${sayAmount(lo[0], d.unit)}${where(lo[1])}, max ${sayAmount(hi[0], d.unit)}${where(hi[1])}`;
    return `${s.name}${s.status ? ` (${s.status})` : ""}: ${range}${gaps ? `, ${gaps} ${gaps === 1 ? "gap" : "gaps"}` : ""}`;
  });
  return `${a} by ${d.x.name}, ${n} ${n === 1 ? "point" : "points"}${n > 1 && d.x.labels[0] ? ` from ${d.x.labels[0]} to ${d.x.labels[n - 1]}` : ""}. ${d.series.length > 8 ? `${d.series.length} series, among them ` : ""}${lines.join(". ")}.${tail}`;
}

/** what a chart card shows now, in words, with the table it reads: read_board's line and read_card's `shows` */
export function describeChart(doc: Y.Doc, card: Pick<PanelDoc, "chart">): string {
  const { spec, data } = chartOf(doc, card);
  const t = spec?.table ? boardMaps(doc).objects.get(spec.table) : undefined;
  return `${t?.kind === "table" ? `Reads the table “${t.name}” (${t.id}). ` : ""}${sayChart(data)}`;
}

// ---------- how much room a chart needs ----------

const ems = (l: string) => l.length * 0.57;
const between = (lo: number, n: number, hi: number) => Math.min(hi, Math.max(lo, n));
/**
 * How much room these points deserve, in type sizes (docs/charts.md, "Its size"): a few values stretched over a wide card
 * read as empty, so a drawing that `holds` stops growing here, and a chart asked for without a size starts from it.
 */
export function chartRoom(d: ChartPoints): { w: number; h: number; holds: boolean } {
  const n = d.x.labels.length;
  const k = d.series.length;
  const name = Math.max(0, ...d.x.labels.map(ems));
  const ends = k > 1 && k <= 4 ? Math.min(14, Math.max(...d.series.map((s) => ems(s.name)))) : 0;
  const lanes = new Set(d.x.labels).size;
  const held = (w: number, h: number) => ({ w: Math.round(w), h: Math.round(h), holds: true });
  const fills = (w: number, h: number) => ({ w, h, holds: false });
  switch (d.type) {
    case "bar":
    case "stacked":
    case "dots":
    case "lollipop":
    case "waterfall": {
      const beside = d.type === "bar" || d.type === "lollipop" ? k : 1;
      const w = 5 + n * between(3.2, Math.max(Math.min(name, 6) + 0.8, beside * 1.6 + 1.2), 8);
      return held(Math.max(16, w), between(14, w * 0.5, 19));
    }
    case "line":
    case "area":
    case "step":
    case "needles":
    case "field":
    case "band":
    case "contours":
    case "streams": {
      const w = 5 + ends + between(26, (n - 1) * 4, 64);
      return held(w, between(15, w * 0.42, 24));
    }
    case "figure":
      return held(between(20, (n - 1) * 3, 40), 11);
    case "meters":
      return held(Math.min(16, name) + 26, lanes * Math.max(2.8, k * 1.35 + 1.2) + 1);
    case "process":
      return held(5 + n * between(5, Math.min(name, 8) + 1, 9), 19);
    case "bullet":
    case "range":
    case "funnel":
      return held(Math.min(16, name) + 32, n * 2.9 + 3.5);
    case "timeline":
      return held(Math.min(16, name) + (n > lanes ? 90 : 52), lanes * 3 + 3.5);
    case "scatter": {
      const w = between(30, 18 + Math.sqrt(n) * 4, 56);
      return held(w, w * 0.58);
    }
    case "slope":
      return held(Math.min(20, name) + 12 + 15 * Math.max(1, k - 1), between(15, n * 1.8 + 5, 36));
    case "heat":
      return held(Math.min(16, Math.max(...d.series.map((s) => ems(s.name)))) + 2.5 + n * 2.5, k * 2.5 + 3.5);
    case "radial":
      return fills(30, 30);
    case "ring":
    case "waffle":
      return fills(34, 20);
    case "treemap":
      return fills(56, 32);
    case "sankey":
      return fills(64, 34);
    case "surface":
      return fills(60, 36);
  }
}
/** that room as a card, title and headline and key counted in */
export function chartCard(d: ChartPoints): { w: number; h: number } {
  const room = chartRoom(d);
  const w = between(300, room.w * 12.5 + 40, 1200);
  const over = 60 + (d.headline ? 44 : 0) + (d.series.length > 1 || d.series.some((s) => s.status) ? 26 : 0) + (d.pins?.length ? 40 : 0);
  return { w: Math.round(w), h: Math.round(between(200, room.h * 12.5 + over, 1000)) };
}
