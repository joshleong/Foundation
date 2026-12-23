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

export const CHART_TYPES = ["bar", "stacked", "line", "area"] as const;
export type ChartType = (typeof CHART_TYPES)[number];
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
}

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
  const series: ChartSeriesDoc[] = [];
  for (const s of v.series.slice(0, CHART_SERIES_MAX)) {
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
  return { type: oneOf(v.type, CHART_TYPES) ?? "bar", table, x, series, ...(unit ? { unit } : {}), ...(axis ? { axis } : {}), ...(rows ? { rows } : {}) };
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
  };
  series: ChartSeries[];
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
  for (const name of [spec.x, ...spec.series.map((s) => s.column)])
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
  if ((spec.type === "bar" || spec.type === "stacked") && rows.length > CHART_BARS_MAX) return no("size", `A bar chart draws at most ${CHART_BARS_MAX} rows and this table has ${rows.length.toLocaleString("en-US")}: draw it as a line.`);

  const labels = rows.map((r) => text(cell(xCol, r)));
  // every number once, with the unit it was written in
  const wants = chartUnitOf(spec.unit);
  const read = cols.map((c) => rows.map((r) => readNumber(cell(c, r), wants.unit)));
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
  const series = spec.series.map((s, i): ChartSeries => {
    const name = heads[cols[i]!]!;
    const values = read[i]!.map((n, k) => {
      if (n === undefined && unread.length < 50) unread.push(`“${text(cell(cols[i]!, rows[k]!)).slice(0, 24)}” in ${name}${labels[k] ? `, ${labels[k]}` : ""}`);
      return n ? n.value * (n.unit ? convert(n.unit, unit)! : wants.per) : null;
    });
    return { name, ...(s.status ? { status: s.status } : {}), values };
  });
  const hollow = series.find((s) => s.values.every((v) => v === null));
  if (hollow) {
    const i = series.indexOf(hollow);
    return read[i]!.every((n) => n === null) ? no("empty", `“${hollow.name}” is empty: there is nothing to draw yet.`) : no("no-number", `“${hollow.name}” holds no numbers.`);
  }
  if (unread.length) notes.push(`${unread.length === 1 ? "1 cell is" : `${unread.length} cells are`} not a number and left out: ${unread.slice(0, 2).join("; ")}${unread.length > 2 ? " …" : ""}.`);
  const total = labels.at(-1)!;
  if (rows.length > 2 && /^(?:grand |sub)?totals?\b|^sum\b/i.test(total)) notes.push(`The last row is “${total}” and is drawn as data: say how many rows are data to leave it out.`);
  return { ok: true, type: spec.type, unit, ...(spec.axis ? { axis: spec.axis } : {}), x: { name: heads[xCol]!, labels, at: inOrder(labels) }, series, notes };
}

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

const TYPE_WORDS: Record<ChartType, string> = { bar: "bar chart", stacked: "stacked bar chart", line: "line chart", area: "area chart" };

/** the chart in words: what it draws, each series' range and where its ends fall, and what was left out */
export function sayChart(d: ChartData): string {
  if (!d.ok) return `Not drawn: ${d.why}`;
  const n = d.x.labels.length;
  const lines = d.series.map((s) => {
    const at = s.values.map((v, i) => [v, i] as const).filter((p): p is readonly [number, number] => p[0] !== null);
    const lo = at.reduce((a, b) => (b[0] < a[0] ? b : a));
    const hi = at.reduce((a, b) => (b[0] > a[0] ? b : a));
    const gaps = n - at.length;
    const where = (i: number) => (d.x.labels[i] ? ` at ${d.x.labels[i]}` : "");
    const range = lo[0] === hi[0] ? `${sayAmount(lo[0], d.unit)} throughout` : `min ${sayAmount(lo[0], d.unit)}${where(lo[1])}, max ${sayAmount(hi[0], d.unit)}${where(hi[1])}`;
    return `${s.name}${s.status ? ` (${s.status})` : ""}: ${range}${gaps ? `, ${gaps} ${gaps === 1 ? "gap" : "gaps"}` : ""}`;
  });
  return `A ${TYPE_WORDS[d.type]} by ${d.x.name}, ${n} ${n === 1 ? "point" : "points"}${n > 1 && d.x.labels[0] ? ` from ${d.x.labels[0]} to ${d.x.labels[n - 1]}` : ""}. ${lines.join(". ")}.${d.notes.length ? ` ${d.notes.join(" ")}` : ""}`;
}

/** what a chart card shows now, in words, with the table it reads: read_board's line and read_card's `shows` */
export function describeChart(doc: Y.Doc, card: Pick<PanelDoc, "chart">): string {
  const { spec, data } = chartOf(doc, card);
  const t = spec?.table ? boardMaps(doc).objects.get(spec.table) : undefined;
  return `${t?.kind === "table" ? `Reads the table “${t.name}” (${t.id}). ` : ""}${sayChart(data)}`;
}
