/**
 * What a table's column holds and what a map's own places are (2026-12-09, Josh: "We should implement multiple data
 * types for the table as well, maps, images and etc. The maps object should also be able to put in an address and
 * have google maps like features to create a map and data associated with a location").
 *
 * A cell stays one string in its table's Y.Map, so formulas, wires, CSV and the agents' tools keep reading text. A
 * column's type (`TableDoc.colTypes`) only says how its cells are drawn and edited. The strings each type writes:
 *
 *   - text      anything (the default; a column with no type is text)
 *   - number    a number as typed ("1,200", "12.5", "40%"): the workbook reads it as a number
 *   - checkbox  `TRUE` or `FALSE` (empty is unticked)
 *   - date      an ISO day, `YYYY-MM-DD`
 *   - link      an `https://…` address
 *   - image     `img::<name>::<src>`, the picture vocabulary tables already had (src an archived `/files/<id>`)
 *   - place     `place::<name>::<lat>,<lng>::<address as found>` (below); a formula reads it as its name
 */

import { readMoney } from "./numbers.ts";

export const COLUMN_TYPES = ["text", "number", "checkbox", "date", "link", "image", "place"] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export const isColumnType = (v: unknown): v is ColumnType => typeof v === "string" && (COLUMN_TYPES as readonly string[]).includes(v);

/** a column's type, read safely from a card a peer or an older build wrote (anything unknown is text) */
export function columnTypeOf(colTypes: readonly (string | null | undefined)[] | undefined, col: number): ColumnType {
  const t = colTypes?.[col];
  return isColumnType(t) ? t : "text";
}

/** a ticked checkbox cell (what a person, a CSV or an agent might have written for yes) */
export const isTicked = (raw: string | undefined) => !!raw && /^(true|yes|y|1|x|✓|✔)$/i.test(raw.trim());

// ---------- a place in a cell ----------

/** raw encoding for a place cell: `place::<name>::<lat>,<lng>::<address>` */
export const PLACE_PREFIX = "place::";

export interface CellPlace {
  name: string;
  lat: number;
  lng: number;
  /** the address as the lookup found it (may be empty) */
  address: string;
}

const clean = (s: string) => s.replace(/::/g, ":").replace(/[\r\n]+/g, " ").trim();
const inRange = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** a place written as a cell's string; lat and lng to 6 places (about 10 cm) */
export function placeRaw(p: CellPlace): string {
  return `${PLACE_PREFIX}${clean(p.name) || "Place"}::${p.lat.toFixed(6)},${p.lng.toFixed(6)}::${clean(p.address)}`;
}

/** a place cell's parts, or null when the string is not one (or its numbers are not a place on Earth) */
export function parsePlaceRaw(raw: string): CellPlace | null {
  if (!raw.startsWith(PLACE_PREFIX)) return null;
  const parts = raw.slice(PLACE_PREFIX.length).split("::");
  if (parts.length < 2) return null;
  const [lat, lng] = parts[1].split(",").map((n) => Number(n.trim()));
  if (!inRange(lat, lng)) return null;
  return { name: parts[0] || "Place", lat, lng, address: parts.slice(2).join(":") };
}

// ---------- a map's own places ----------

/** one of the eight data colours, `--viz-1` … `--viz-8` */
export type VizSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/**
 * A place a person put on a map (`MapDoc.places`). It rides the map's card, so it syncs, undoes and copies with it.
 * It does not say who put it there: a card record is the client's to write, and a name on it could not be told from
 * a claimed one (the grid's `placed` map says who put the map itself).
 */
export interface MapPlace {
  id: string;
  /** what it is called (the lookup's name, then the person's) */
  name: string;
  /** what was typed into the search line */
  query: string;
  /** the address as the lookup found it */
  address: string;
  lat: number;
  lng: number;
  /** a person's words about it */
  note?: string;
  color?: VizSlot;
  at: number;
}

/** a map's places as a peer or an older build may have written them: only well-formed ones are drawn */
export function readPlaces(v: unknown): MapPlace[] {
  if (!Array.isArray(v)) return [];
  const out: MapPlace[] = [];
  for (const p of v) {
    if (!p || typeof p !== "object") continue;
    const o = p as Record<string, unknown>;
    const lat = Number(o.lat);
    const lng = Number(o.lng);
    if (typeof o.id !== "string" || !inRange(lat, lng)) continue;
    const color = Number(o.color);
    out.push({
      id: o.id,
      name: typeof o.name === "string" ? o.name.slice(0, 200) : "Place",
      query: typeof o.query === "string" ? o.query.slice(0, 200) : "",
      address: typeof o.address === "string" ? o.address.slice(0, 400) : "",
      lat,
      lng,
      ...(typeof o.note === "string" && o.note ? { note: o.note.slice(0, 2000) } : {}),
      ...(Number.isInteger(color) && color >= 1 && color <= 8 ? { color: color as VizSlot } : {}),
      at: Number(o.at) || 0,
    });
  }
  return out;
}

// ---------- the address lookup (apps/server geocode.ts, GET /api/geocode) ----------

/** one place an address lookup found */
export interface GeocodeHit {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export interface GeocodeAnswer {
  hits: GeocodeHit[];
  /** who answered, to say on the search line ("OpenStreetMap", or the host an admin set) */
  source: string;
}

// ---------- a column's filter and its marks (2026-12-09) ----------

/**
 * A test on a cell's value, shared by a column's filter (`TableDoc.filters`: rows that fail it are hidden, not
 * removed) and its marks (`TableDoc.marks`: cells that pass it are tinted). It reads the value a cell shows (a
 * formula's result), never writes one.
 */
export const CELL_TESTS = ["filled", "empty", "contains", "is", "isNot", "gt", "lt", "gte", "lte", "ticked", "unticked", "without", "starts", "ends", "between", "oneOf"] as const;
export type CellTestOp = (typeof CELL_TESTS)[number];
export interface CellTest {
  op: CellTestOp;
  /** what it compares with (unused by filled, empty, ticked, unticked) */
  value?: string;
  /** the other end of `between` */
  upto?: string;
  /** what `oneOf` keeps: a column's values as a person ticked them (as they read, without regard to case) */
  values?: string[];
}
/** the most values a filter keeps ticked */
export const MAX_FILTER_VALUES = 1000;
/** the tones a mark can take, each a token pair (fill and ink) in the app */
export const MARK_TONES = ["good", "warn", "bad", "info", "violet"] as const;
export type MarkTone = (typeof MARK_TONES)[number];
/** the tones a cell takes: the marks' five and two more of the data colours (2026-12-31; a build before then draws those two as none) */
export const CELL_TONES = [...MARK_TONES, "teal", "grey"] as const;
export type CellTone = (typeof CELL_TONES)[number];
/**
 * What a mark can ask that one cell can't answer alone (2026-12-31, Josh: "conditional formatting"): it is judged
 * against every cell the mark covers. `value` is how many for top and bottom.
 */
export const MARK_RULES = ["top", "bottom", "above", "below", "duplicate", "unique", "bar", "scale"] as const;
export type MarkRuleOp = (typeof MARK_RULES)[number];
export interface MarkRule {
  op: MarkRuleOp;
  value?: string;
}
export interface CellMark {
  col: number;
  /** the last column it covers (absent: `col` alone); older builds mark the first only */
  to?: number;
  /** the rows it covers, inclusive (absent: every row under the header) */
  r0?: number;
  r1?: number;
  test: CellTest | MarkRule;
  tone: CellTone;
}
export const isMarkRule = (t: CellTest | MarkRule): t is MarkRule => (MARK_RULES as readonly string[]).includes(t.op);

/** the words for each test, as a menu says them */
export const CELL_TEST_WORDS: Record<CellTestOp, { label: string; needs: boolean }> = {
  filled: { label: "Isn't empty", needs: false },
  empty: { label: "Is empty", needs: false },
  contains: { label: "Contains", needs: true },
  is: { label: "Is exactly", needs: true },
  isNot: { label: "Isn't", needs: true },
  gt: { label: "Greater than", needs: true },
  lt: { label: "Less than", needs: true },
  gte: { label: "At least", needs: true },
  lte: { label: "At most", needs: true },
  ticked: { label: "Is ticked", needs: false },
  unticked: { label: "Isn't ticked", needs: false },
  without: { label: "Doesn't contain", needs: true },
  starts: { label: "Begins with", needs: true },
  ends: { label: "Ends with", needs: true },
  between: { label: "Between", needs: true },
  oneOf: { label: "Is one of", needs: false },
};
export const MARK_RULE_WORDS: Record<MarkRuleOp, { label: string; needs: boolean }> = {
  top: { label: "Highest", needs: true },
  bottom: { label: "Lowest", needs: true },
  above: { label: "Above average", needs: false },
  below: { label: "Below average", needs: false },
  duplicate: { label: "Duplicates", needs: false },
  unique: { label: "Only once", needs: false },
  bar: { label: "Data bars", needs: false },
  scale: { label: "Colour scale", needs: false },
};

const asNumber = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const n = Number(v.replace(/,/g, "").replace(/%$/, ""));
  // an amount of money is kept as it was written, and reads as its number
  return Number.isFinite(n) ? n : (readMoney(v)?.value ?? null);
};
/** a cell's value as the number it stands for, if it is one: money as written counts, other words with digits don't */
export const amountOf = (v: unknown): number | null => (typeof v === "number" ? (Number.isFinite(v) ? v : null) : typeof v === "string" ? (readMoney(v)?.value ?? null) : null);
const asText = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : String(v));

/** whether a cell's value passes a test: numbers compare as numbers, text without regard to case */
export function passesTest(test: CellTest, value: unknown): boolean {
  const text = asText(value).trim();
  const want = (test.value ?? "").trim();
  switch (test.op) {
    case "filled":
      return text !== "";
    case "empty":
      return text === "";
    case "ticked":
      return value === true || isTicked(text);
    case "unticked":
      return !(value === true || isTicked(text));
    case "contains":
      return text.toLowerCase().includes(want.toLowerCase());
    case "without":
      return !text.toLowerCase().includes(want.toLowerCase());
    case "starts":
      return text.toLowerCase().startsWith(want.toLowerCase());
    case "ends":
      return text.toLowerCase().endsWith(want.toLowerCase());
    case "oneOf":
      return (test.values ?? []).some((v) => v.trim().toLowerCase() === text.toLowerCase());
    case "between": {
      const upto = (test.upto ?? "").trim();
      const a = asNumber(want);
      const b = asNumber(upto);
      // either end may be written first
      const [lo, hi] = a !== null && b !== null && a > b ? [upto, want] : [want, upto];
      return passesTest({ op: "gte", value: lo }, value) && passesTest({ op: "lte", value: hi }, value);
    }
    case "is":
    case "isNot": {
      const a = asNumber(value);
      const b = asNumber(want);
      const same = a !== null && b !== null ? a === b : text.localeCompare(want, undefined, { sensitivity: "accent" }) === 0;
      return test.op === "is" ? same : !same;
    }
    default: {
      const a = asNumber(value);
      const b = asNumber(want);
      if (a !== null && b !== null) return test.op === "gt" ? a > b : test.op === "lt" ? a < b : test.op === "gte" ? a >= b : a <= b;
      if (!text || !want) return false;
      const c = text.localeCompare(want, undefined, { sensitivity: "accent", numeric: true });
      return test.op === "gt" ? c > 0 : test.op === "lt" ? c < 0 : test.op === "gte" ? c >= 0 : c <= 0;
    }
  }
}

/** a test as a peer or an older build wrote it, or null */
export function readCellTest(v: unknown): CellTest | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.op !== "string" || !(CELL_TESTS as readonly string[]).includes(o.op)) return null;
  return {
    op: o.op as CellTestOp,
    ...(typeof o.value === "string" ? { value: o.value.slice(0, 200) } : {}),
    ...(typeof o.upto === "string" ? { upto: o.upto.slice(0, 200) } : {}),
    ...(Array.isArray(o.values) ? { values: o.values.filter((x): x is string => typeof x === "string").slice(0, MAX_FILTER_VALUES).map((x) => x.slice(0, 400)) } : {}),
  };
}

/** a rule judged against all a mark covers, as it was written, or null */
function readMarkRule(v: unknown): MarkRule | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.op !== "string" || !(MARK_RULES as readonly string[]).includes(o.op)) return null;
  return { op: o.op as MarkRuleOp, ...(typeof o.value === "string" ? { value: o.value.slice(0, 200) } : {}) };
}

/** a table's marks as a peer or an older build wrote them: only well-formed ones are drawn */
export function readMarks(v: unknown): CellMark[] {
  if (!Array.isArray(v)) return [];
  const out: CellMark[] = [];
  for (const m of v) {
    if (!m || typeof m !== "object") continue;
    const o = m as Record<string, unknown>;
    const test = readCellTest(o.test) ?? readMarkRule(o.test);
    const col = Number(o.col);
    const at = (x: unknown, lo: number) => (Number.isInteger(x) && (x as number) >= lo ? (x as number) : undefined);
    const to = at(o.to, col + 1);
    const r0 = at(o.r0, 0);
    const r1 = at(o.r1, r0 ?? 0);
    if (!test || !Number.isInteger(col) || col < 0 || !(CELL_TONES as readonly string[]).includes(o.tone as string)) continue;
    out.push({ col, ...(to !== undefined ? { to } : {}), ...(r0 !== undefined && r1 !== undefined ? { r0, r1 } : {}), test, tone: o.tone as CellTone });
  }
  return out;
}

/** how a cell is marked: a tone, and for a bar or a scale where its value stands between the lowest and highest (0 to 1) */
export interface MarkLook {
  tone?: CellTone;
  bar?: { tone: CellTone; at: number };
  scale?: { tone: CellTone; at: number };
}

/**
 * A table's marks, ready to ask cell by cell: the card and the full-size sheet draw from the same answer. What a rule
 * needs to know of all its cells (the average, the highest ten) is worked out once, the first time it is asked.
 * The first mark that tints a cell wins; a bar and a scale are drawn besides.
 */
export function compileMarks(marks: readonly CellMark[], t: { cols: number; rows: number; header: boolean }, valueAt: (c: number, r: number) => unknown): (c: number, r: number) => MarkLook | null {
  const first = t.header ? 1 : 0;
  const within = (n: number | null, ok: (n: number) => boolean) => n !== null && ok(n);
  const ready = marks.map((m) => {
    const c1 = Math.min(t.cols - 1, m.to ?? m.col);
    // the header is never marked by a rule over whole columns; one put on picked rows covers what was picked
    const r0 = m.r0 ?? first;
    const r1 = Math.min(t.rows - 1, m.r1 ?? t.rows - 1);
    let judge: ((v: unknown) => boolean) | null = null;
    let span: { lo: number; hi: number } | null = null;
    const all = () => {
      const out: unknown[] = [];
      for (let c = m.col; c <= c1; c++) for (let r = r0; r <= r1; r++) out.push(valueAt(c, r));
      return out;
    };
    const numbers = () => all().map(amountOf).filter((v): v is number => v !== null);
    const rule = isMarkRule(m.test) ? m.test : null;
    const spanOf = () => {
      if (!span) {
        span = { lo: Infinity, hi: -Infinity };
        for (const n of numbers()) (span.lo = Math.min(span.lo, n)), (span.hi = Math.max(span.hi, n));
      }
      return span;
    };
    const makeJudge = (): ((v: unknown) => boolean) => {
      if (!rule) return (v) => passesTest(m.test as CellTest, v);
      if (rule.op === "duplicate" || rule.op === "unique") {
        const seen = new Map<string, number>();
        const key = (v: unknown) => asText(v).trim().toLowerCase();
        for (const v of all()) if (key(v)) seen.set(key(v), (seen.get(key(v)) ?? 0) + 1);
        return (v) => (rule.op === "duplicate" ? (seen.get(key(v)) ?? 0) > 1 : seen.get(key(v)) === 1);
      }
      const ns = numbers();
      if (!ns.length) return () => false;
      if (rule.op === "above" || rule.op === "below") {
        const mean = ns.reduce((a, b) => a + b, 0) / ns.length;
        return (v) => within(amountOf(v), (x) => (rule.op === "above" ? x > mean : x < mean));
      }
      const n = Math.max(1, Math.floor(asNumber(rule.value) ?? 10));
      ns.sort((a, b) => a - b);
      const edge = rule.op === "top" ? ns[Math.max(0, ns.length - n)] : ns[Math.min(ns.length - 1, n - 1)];
      return (v) => within(amountOf(v), (x) => (rule.op === "top" ? x >= edge : x <= edge));
    };
    return { m, rule, c1, r0, r1, spanOf, passes: (v: unknown) => (judge ??= makeJudge())(v) };
  });
  return (c, r) => {
    let look: MarkLook | null = null;
    for (const x of ready) {
      if (c < x.m.col || c > x.c1 || r < x.r0 || r > x.r1) continue;
      const shown = valueAt(c, r);
      if (x.rule?.op === "bar" || x.rule?.op === "scale") {
        const v = amountOf(shown);
        if (v === null) continue;
        const { lo, hi } = x.spanOf();
        // a bar is a length, so it is measured from nothing when every value is above it
        const from = x.rule.op === "bar" ? Math.min(0, lo) : lo;
        const at = hi > from ? (v - from) / (hi - from) : x.rule.op === "bar" ? (v > from ? 1 : 0) : 0.5;
        look ??= {};
        look[x.rule.op] ??= { tone: x.m.tone, at: Math.max(0, Math.min(1, at)) };
      } else if (!look?.tone && x.passes(shown)) (look ??= {}).tone = x.m.tone;
    }
    return look;
  };
}

/**
 * Marks after a table's columns (or rows) were put in, taken out or moved: `to(i)` says where line `i` went, null when
 * it went away, `count` how many there are now. A line put in among the ones a mark covers is covered too; a line moved
 * out from among them leaves the mark in two.
 */
export function remapMarks(marks: readonly CellMark[], axis: "row" | "col", count: number, was: number, to: (i: number) => number | null): CellMark[] {
  const from = new Set<number>();
  for (let i = 0; i < was; i++) {
    const n = to(i);
    if (n !== null) from.add(n);
  }
  return marks.flatMap((m) => {
    if (axis === "row" && (m.r0 === undefined || m.r1 === undefined)) return [m];
    const [lo, hi] = axis === "row" ? [m.r0!, m.r1!] : [m.col, m.to ?? m.col];
    const own = new Set<number>();
    for (let i = lo; i <= Math.min(hi, was - 1); i++) {
      const n = to(i);
      if (n !== null && n < count) own.add(n);
    }
    if (!own.size) return [];
    const last = Math.max(...own);
    const out: CellMark[] = [];
    let start = -1;
    for (let i = Math.min(...own); i <= last + 1; i++) {
      const on = i <= last && (own.has(i) || (start >= 0 && !from.has(i)));
      if (on && start < 0) start = i;
      if (!on && start >= 0) {
        const { to: _to, ...rest } = m;
        out.push(axis === "row" ? { ...m, r0: start, r1: i - 1 } : { ...rest, col: start, ...(i - 1 > start ? { to: i - 1 } : {}) });
        start = -1;
      }
    }
    return out;
  });
}

/** the most columns and rows a person's or an agent's edit makes a table (what is already larger keeps what it has) */
export const TABLE_MAX_COLS = 200;
export const TABLE_MAX_ROWS = 5000;

/** rows and columns that stay in sight while the full-size sheet scrolls (TableDoc.freeze) */
export interface TableFreeze {
  rows: number;
  cols: number;
}
export function readFreeze(v: unknown): TableFreeze | null {
  if (!v || typeof v !== "object") return null;
  const { rows, cols } = v as Record<string, unknown>;
  const ok = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 50;
  return ok(rows) && ok(cols) ? { rows: rows as number, cols: cols as number } : null;
}

/** whether a first row reads as a header: something in it, all of it words (no numbers, no formulas' numbers) */
export function looksLikeHeader(values: readonly unknown[]): boolean {
  const filled = values.map((v) => asText(v).trim()).filter(Boolean);
  return filled.length > 0 && filled.every((t) => asNumber(t) === null && !/^(true|false)$/i.test(t));
}

/** two values in a sort: empty last, numbers before text and in order, text by its letters (numbers in it by value) */
export function compareForSort(a: unknown, b: unknown): number {
  const ta = asText(a).trim();
  const tb = asText(b).trim();
  if (!ta || !tb) return ta ? -1 : tb ? 1 : 0;
  const na = asNumber(a);
  const nb = asNumber(b);
  if (na !== null && nb !== null) return na - nb;
  if (na !== null) return -1;
  if (nb !== null) return 1;
  return ta.localeCompare(tb, undefined, { sensitivity: "base", numeric: true });
}

// ---------- merged cells ----------

/**
 * A block of cells drawn as one (2026-12-14, Josh: "I'd like the ability to merge rows"). Its top-left cell is the one
 * that holds the words and the one a formula names (A1 for A1:B2, as spreadsheets do); the rest of the block is
 * empty and out of sight, and a reference to one of them reads empty. Kept on the table (`TableDoc.merges`), by
 * index, inclusive, never overlapping, never one cell.
 */
export interface CellMerge {
  c0: number;
  r0: number;
  c1: number;
  r1: number;
}

/** a table's merges, read safely from a card a peer or an older build wrote: bad, single-cell and overlapping ones are dropped */
export function readMerges(v: unknown): CellMerge[] {
  if (!Array.isArray(v)) return [];
  const out: CellMerge[] = [];
  for (const m of v) {
    if (!m || typeof m !== "object") continue;
    const { c0, r0, c1, r1 } = m as Record<string, unknown>;
    if (![c0, r0, c1, r1].every((n) => Number.isInteger(n) && (n as number) >= 0)) continue;
    const g = { c0: Math.min(c0 as number, c1 as number), r0: Math.min(r0 as number, r1 as number), c1: Math.max(c0 as number, c1 as number), r1: Math.max(r0 as number, r1 as number) };
    if (g.c0 === g.c1 && g.r0 === g.r1) continue;
    if (out.some((o) => overlaps(o, g))) continue;
    out.push(g);
  }
  return out;
}

const overlaps = (a: CellMerge, b: CellMerge) => a.c0 <= b.c1 && b.c0 <= a.c1 && a.r0 <= b.r1 && b.r0 <= a.r1;

/** the merge a cell is in, if any */
export function mergeAt(merges: readonly CellMerge[], c: number, r: number): CellMerge | undefined {
  return merges.find((m) => c >= m.c0 && c <= m.c1 && r >= m.r0 && r <= m.r1);
}

/** a block grown until no merge sticks out of it (a pick, a merge or a copy never cuts one in half) */
export function growToMerges<T extends CellMerge>(g: T, merges: readonly CellMerge[]): T {
  let out = { ...g };
  for (let changed = true; changed; ) {
    changed = false;
    for (const m of merges) {
      if (!overlaps(m, out)) continue;
      const next = { ...out, c0: Math.min(out.c0, m.c0), r0: Math.min(out.r0, m.r0), c1: Math.max(out.c1, m.c1), r1: Math.max(out.r1, m.r1) };
      if (next.c0 !== out.c0 || next.r0 !== out.r0 || next.c1 !== out.c1 || next.r1 !== out.r1) {
        out = next;
        changed = true;
      }
    }
  }
  return out;
}

/** merges with `g` added: the ones it touches give way to it (a one-cell block adds nothing) */
export function withMerge(merges: readonly CellMerge[], g: CellMerge): CellMerge[] {
  const kept = merges.filter((m) => !overlaps(m, g));
  return g.c0 === g.c1 && g.r0 === g.r1 ? kept : [...kept, { c0: g.c0, r0: g.r0, c1: g.c1, r1: g.r1 }];
}

/** merges with every one that touches `g` taken apart */
export const withoutMerges = (merges: readonly CellMerge[], g: CellMerge): CellMerge[] => merges.filter((m) => !overlaps(m, g));

/**
 * Merges after rows (or columns) are put in or taken out at `at` (`count` > 0 puts in, < 0 takes out), as the cells
 * move: a merge below moves, one the edit falls inside grows or shrinks, and one left a single cell goes.
 */
export function shiftMerges(merges: readonly CellMerge[], axis: "row" | "col", at: number, count: number): CellMerge[] {
  const [lo, hi] = axis === "row" ? (["r0", "r1"] as const) : (["c0", "c1"] as const);
  const out: CellMerge[] = [];
  for (const m of merges) {
    let a = m[lo];
    let b = m[hi];
    if (count > 0) {
      if (at <= a) (a += count), (b += count);
      else if (at <= b) b += count;
    } else {
      const n = -count;
      const end = at + n; // the taken-out lines are [at, end)
      const cut = (x: number) => (x < at ? x : x >= end ? x - n : at);
      if (a >= at && b < end) continue; // all of it went
      a = cut(a);
      b = b >= end ? b - n : b >= at ? at - 1 : b;
    }
    const g = { ...m, [lo]: a, [hi]: b };
    if (g.c0 === g.c1 && g.r0 === g.r1) continue;
    out.push(g);
  }
  return out;
}
