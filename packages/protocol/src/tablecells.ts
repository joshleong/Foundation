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
