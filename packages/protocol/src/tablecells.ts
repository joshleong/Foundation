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
export const CELL_TESTS = ["filled", "empty", "contains", "is", "isNot", "gt", "lt", "gte", "lte", "ticked", "unticked"] as const;
export type CellTestOp = (typeof CELL_TESTS)[number];
export interface CellTest {
  op: CellTestOp;
  /** what it compares with (unused by filled, empty, ticked, unticked) */
  value?: string;
}
/** the tones a mark can take, each a token pair (fill and ink) in the app */
export const MARK_TONES = ["good", "warn", "bad", "info", "violet"] as const;
export type MarkTone = (typeof MARK_TONES)[number];
export interface CellMark {
  col: number;
  test: CellTest;
  tone: MarkTone;
}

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
};

const asNumber = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const n = Number(v.replace(/,/g, "").replace(/%$/, ""));
  return Number.isFinite(n) ? n : null;
};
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
  return { op: o.op as CellTestOp, ...(typeof o.value === "string" ? { value: o.value.slice(0, 200) } : {}) };
}

/** a table's marks as a peer or an older build wrote them: only well-formed ones are drawn */
export function readMarks(v: unknown): CellMark[] {
  if (!Array.isArray(v)) return [];
  const out: CellMark[] = [];
  for (const m of v) {
    if (!m || typeof m !== "object") continue;
    const o = m as Record<string, unknown>;
    const test = readCellTest(o.test);
    const col = Number(o.col);
    if (!test || !Number.isInteger(col) || col < 0 || !(MARK_TONES as readonly string[]).includes(o.tone as string)) continue;
    out.push({ col, test, tone: o.tone as MarkTone });
  }
  return out;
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
