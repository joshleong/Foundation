/**
 * The neuron view's centre for a card: the card itself, in small, and what it sends and takes, typed (2026-12-09,
 * Josh: "the neuron view should always show the primitive at the center of the neuron view, to get an idea of what
 * the data is actually going to export and the type. Make sure that that abides by the architecture and is
 * correct"; earlier that day: "A stack is a primitive as well in the sense that it also has a neuron view and acts as
 * a data structure").
 *
 *   - `primitive`: what the card holds, as the store and the workbook hold it (a note's words, a table's header and
 *     first rows with their column types, a map's places, a picture or a pile of them, a panel's kind and state);
 *   - `gives` / `takes`: every way out of and into it the architecture gives its kind (carries.ts), each with its
 *     type, the shape of what is on it now and a sample, and how many cards read it or feed it now. A port with no
 *     wire is still listed (it is what would leave), and says nothing reads it.
 *
 * What a card only *could* give (a connector's or page's lists, a table's rows as a file, the grid's address) is not
 * here: those stay taps on the node's edge (NeuronFrame `tapsOf`), visibly apart.
 *
 * Pure: it reads the snapshot (and, for a table, the rows the snapshot's `rowsOf` reads), never the network.
 */

import { cellRef, columnTypeOf, readPlaces, type ColumnType, type LinkDoc, type MediaStackItem, type Port } from "@foundation/protocol";
import { cellPort, CHART_ROWS, DEFAULT_TYPE, KIND_PORTS, NAME_ONLY, type KindPort } from "./carries";

/** a card as the centre reads it: the store's own fields (NeuronView spreads the store's record) */
export interface CentreObject {
  id: string;
  name: string;
  kind: "table" | "map" | "note" | "media" | "panel";
  panel?: string;
  ports?: Port[];
  outputs?: Record<string, unknown>;
  // a note
  text?: string;
  line?: boolean;
  ref?: string;
  // a table
  colTypes?: (ColumnType | null)[];
  // a map
  sourceTableId?: string | null;
  places?: unknown;
  // a picture
  src?: string;
  media?: "image" | "video" | "audio";
  stack?: MediaStackItem[];
  stackAt?: number;
  note?: { byName?: string; ms?: number; mime?: string };
  embed?: { site: string; id: string };
  // a panel
  status?: string;
  url?: string;
  connector?: string;
  mime?: string;
  repo?: string;
  mcp?: string;
  /** when the server last kept a picture of its page */
  seenAt?: number;
}

export type NeuronPrimitive =
  | { kind: "note"; text: string; line: boolean; page: boolean }
  | { kind: "table"; columns: Array<{ name: string; type: ColumnType }>; body: string[][]; rows: number }
  | { kind: "map"; places: Array<{ id: string; name: string; address: string }>; source?: { id: string; name: string } }
  | { kind: "media"; media: "image" | "video" | "audio"; pictures: Array<{ src: string; name: string }>; at: number; format?: string; voice?: { ms: number; by: string }; embed?: string }
  | { kind: "panel"; panel: string; facts: string[]; /** what is on its out ports now, the first few */ holds: Array<{ name: string; type: string; value: unknown }> };

/** one way out of or into the card, typed, with what is on it now */
export interface NeuronGive {
  /** its port's id on a wire's end */
  port: string;
  name: string;
  dir: "in" | "out";
  type: string;
  how: KindPort["how"];
  /** what it is, in a few words: "rows · 3 columns × 12", "text · 214 characters" */
  shape: string;
  /** the first of what would leave (or arrive) now */
  sample?: string;
  /** cards on its other end now: wires, a bound map, formulas reading it */
  readers: number;
  /** what may be at its other end */
  meets?: string;
}

export interface NeuronCentre {
  primitive: NeuronPrimitive;
  gives: NeuronGive[];
  takes: NeuronGive[];
  /** said plainly when nothing leaves it by a wire, or nothing comes in */
  givesNone?: string;
  takesNone?: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clip = (s: string, n = 96) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** a value on a port, in a few words and a sample: what the centre says of what would leave */
export function describeValue(type: string, v: unknown): { shape: string; sample?: string } {
  if (v === undefined || v === null || v === "") return { shape: `${type} · nothing on it now` };
  if (typeof v === "string") return { shape: `${type} · ${plural(v.length, "character")}`, sample: clip(v) };
  if (typeof v === "number" || typeof v === "boolean") return { shape: `${type} · ${String(v)}` };
  if (Array.isArray(v)) {
    if (v.length && v.every(Array.isArray)) {
      const cols = Math.max(0, ...(v as unknown[][]).map((r) => r.length));
      return { shape: `${type} · ${plural(cols, "column")} × ${plural(v.length, "row")}`, sample: clip((v[0] as unknown[]).map(String).join(", ")) };
    }
    if (v.length && v.every(isRecord)) {
      const keys = [...new Set((v as Record<string, unknown>[]).slice(0, 20).flatMap((r) => Object.keys(r)))];
      return { shape: `${type} · ${plural(keys.length, "column")} × ${plural(v.length, "row")}`, sample: clip(keys.join(", ")) };
    }
    return { shape: `${type} · ${plural(v.length, "item")}`, sample: clip(v.slice(0, 5).map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(", ")) };
  }
  if (isRecord(v)) {
    // a connector's value: { from, summary, at, rows } (server flows.ts connectorValue)
    if (Array.isArray(v.rows)) {
      const d = describeValue(type, v.rows);
      return { shape: `${d.shape}${typeof v.from === "string" ? ` from ${v.from}` : ""}`, sample: d.sample ?? (typeof v.summary === "string" ? clip(v.summary) : undefined) };
    }
    const url = typeof v.url === "string" ? v.url : typeof v.src === "string" ? v.src : null;
    if (url && typeof v.name === "string") return { shape: `${type} · a file`, sample: v.name };
    const keys = Object.keys(v);
    return { shape: `${type} · ${plural(keys.length, "field")}`, sample: clip(keys.join(", ")) };
  }
  return { shape: `${type} · ${typeof v}` };
}

/**
 * A table's rows as they leave it by a wire (server machineio.ts tableRows): every row and column to the last
 * filled cell, the header row first, each cell as text, a formula as its value (server sheetvalues.ts `said`).
 */
export function tableRowsOf(wb: { getTable(id: string): { cells: Map<string, { raw: string; value: unknown; error: string | null }> } | undefined }, id: string): string[][] {
  const t = wb.getTable(id);
  if (!t) return [];
  const cells: Record<string, string> = {};
  let maxC = -1;
  let maxR = -1;
  for (const [k, cell] of t.cells) {
    if (!cell.raw) continue;
    const v = !cell.raw.startsWith("=") ? cell.raw : cell.error ? cell.error : cell.value === null || cell.value === undefined ? "" : String(cell.value);
    cells[k] = v;
    const [c, r] = k.split(",").map(Number);
    maxC = Math.max(maxC, c);
    maxR = Math.max(maxR, r);
  }
  const rows: string[][] = [];
  for (let r = 0; r <= maxR; r++) rows.push(Array.from({ length: maxC + 1 }, (_, c) => cells[`${c},${r}`] ?? ""));
  return rows;
}

/** a table's rows kept for its small face */
const BODY_ROWS = 10;

/** something is on the wire: an empty note, an empty table and an unset output carry nothing */
export const isCarried = (v: unknown) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);

/** the file's kind from its name: "PNG" */
const formatOf = (name: string) => /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(name)?.[1]?.toUpperCase();

/** the centre's view of the board: the cards by id, every channel, and a table's rows */
export interface CentreBoard {
  byId: Map<string, CentreObject>;
  links: LinkDoc[];
  rowsOf?: (tableId: string) => string[][];
}

/** what is at a wire's source end now (server machineio.ts sourceValue): a panel's output, a note's text, a table's rows or a cell */
export function valueAt(b: CentreBoard, end: LinkDoc["from"]): unknown {
  const o = b.byId.get(end.panel);
  if (!o) return undefined;
  if (o.kind === "panel") return o.outputs?.[end.port];
  if (o.kind === "note") return o.text ?? "";
  if (o.kind === "table") {
    const rows = b.rowsOf?.(o.id) ?? [];
    const ref = cellRef(end.port);
    return ref ? (rows[ref.r]?.[ref.c] ?? "") : rows;
  }
  return undefined;
}

export function primitiveOf(o: CentreObject, b: CentreBoard): NeuronPrimitive {
  if (o.kind === "note") return { kind: "note", text: o.text ?? "", line: !!o.line, page: !!o.ref };
  if (o.kind === "table") {
    const rows = b.rowsOf?.(o.id) ?? [];
    const head = rows[0] ?? [];
    return { kind: "table", columns: head.map((h, i) => ({ name: h || `Column ${i + 1}`, type: columnTypeOf(o.colTypes, i) })), body: rows.slice(1, 1 + BODY_ROWS), rows: Math.max(0, rows.length - 1) };
  }
  if (o.kind === "map") {
    const src = o.sourceTableId ? b.byId.get(o.sourceTableId) : undefined;
    return { kind: "map", places: readPlaces(o.places).map((p) => ({ id: p.id, name: p.name, address: p.address })), ...(src ? { source: { id: src.id, name: src.name } } : {}) };
  }
  if (o.kind === "media") {
    const media = o.media ?? "image";
    const pictures = media === "image" ? [{ src: o.src ?? "", name: o.name }, ...(o.stack ?? []).map((s) => ({ src: s.src, name: s.name }))] : [];
    return {
      kind: "media",
      media,
      pictures,
      at: Math.min(Math.max(0, o.stackAt ?? 0), Math.max(0, pictures.length - 1)),
      ...(formatOf(o.name) ? { format: formatOf(o.name) } : {}),
      ...(o.note ? { voice: { ms: o.note.ms ?? 0, by: o.note.byName ?? "" } } : {}),
      ...(o.embed ? { embed: o.embed.site } : {}),
    };
  }
  const facts: string[] = [];
  if (o.status) facts.push(o.status);
  if (o.connector) facts.push(`reads ${o.connector}`);
  if (o.url) {
    try {
      facts.push(new URL(o.url).host);
    } catch {
      /* not an address */
    }
  }
  if (o.mime) facts.push(o.mime);
  if (o.repo) facts.push(`code: ${o.repo}`);
  if (o.mcp) facts.push("its own MCP tools");
  const holds = (o.ports ?? []).flatMap((p) => (p.dir === "out" && isCarried(o.outputs?.[p.id]) ? [{ name: p.name, type: p.type ?? DEFAULT_TYPE, value: o.outputs![p.id] }] : [])).slice(0, 3);
  return { kind: "panel", panel: o.panel ?? "app", facts, holds };
}

/**
 * The card at the centre: itself, what leaves it and what comes in, typed by carries.ts. A port nothing reads is
 * still listed; a kind the architecture gives no way out says so instead of listing one.
 */
export function centreOf(o: CentreObject, b: CentreBoard): NeuronCentre {
  const primitive = primitiveOf(o, b);
  const readers = (dir: "in" | "out", port: string) => b.links.filter((l) => (dir === "out" ? l.from.panel === o.id && l.from.port.toUpperCase() === port.toUpperCase() : l.to.panel === o.id && l.to.port.toUpperCase() === port.toUpperCase())).length;
  /** what arrives on an in port now: the first wire's source value */
  const arriving = (port: string) => {
    const l = b.links.find((x) => x.to.panel === o.id && x.to.port === port);
    return l ? valueAt(b, l.from) : undefined;
  };
  const give = (k: KindPort, shape: { shape: string; sample?: string }): NeuronGive => ({ port: k.id, name: k.name, dir: k.dir, type: k.type, how: k.how, ...shape, readers: readers(k.dir, k.id), meets: k.meets });

  const gives: NeuronGive[] = [];
  const takes: NeuronGive[] = [];
  let givesNone: string | undefined;
  let takesNone: string | undefined;

  if (o.kind === "panel") {
    for (const p of o.ports ?? []) {
      const type = p.type ?? DEFAULT_TYPE;
      const k: KindPort = { id: p.id, name: p.name, dir: p.dir, type, how: "wire", value: "", meets: "" };
      const v = p.dir === "out" ? o.outputs?.[p.id] : arriving(p.id);
      const g = give(k, describeValue(type, v));
      delete g.meets;
      (p.dir === "out" ? gives : takes).push(g);
    }
    // a chart draws the table it names (protocol charts.ts): its one way in, bound rather than wired
    if (o.panel === "chart") return { primitive, gives, takes: [give(CHART_ROWS, { shape: "a table's columns, as they stand" })], givesNone: "A chart draws its table and sends nothing out." };
    const fixed = o.panel === "node" || o.panel === "tool";
    if (!gives.length) givesNone = fixed ? "Its op gives nothing out." : "No out port yet: one is made, by name, when a wire is connected out of it.";
    if (!takes.length) takesNone = fixed ? "Its op takes nothing in." : "No in port yet: one is made, by name, when a wire is connected into it.";
    return { primitive, gives, takes, ...(givesNone ? { givesNone } : {}), ...(takesNone ? { takesNone } : {}) };
  }

  const kinds = KIND_PORTS[o.kind];
  for (const k of kinds) {
    if (o.kind === "note") {
      if (k.dir === "out") gives.push(give(k, describeValue(k.type, o.text ?? "")));
      else takes.push(give(k, describeValue(k.type, arriving(k.id))));
    } else if (o.kind === "table" && primitive.kind === "table") {
      if (k.dir === "out") {
        const cols = primitive.columns;
        gives.push(
          give(k, {
            shape: cols.length ? `${k.type} · ${plural(cols.length, "column")} × ${plural(primitive.rows, "row")}, its header first` : `${k.type} · empty: nothing would leave`,
            ...(cols.length ? { sample: cols.map((c) => `${c.name} · ${c.type}`).join(", ") } : {}),
          }),
        );
      } else takes.push(give(k, describeValue(k.type, arriving(k.id))));
    } else if (o.kind === "map" && primitive.kind === "map") {
      takes.push({ ...give(k, primitive.source ? { shape: `${k.type} · the rows of ${primitive.source.name}` } : { shape: `${k.type} · not bound to a table` }), readers: primitive.source ? 1 : 0 });
    }
  }
  // a table's cells wired one by one
  if (o.kind === "table") {
    const cells = new Map<string, "in" | "out">();
    for (const l of b.links) {
      if (l.from.panel === o.id && cellPort(l.from.port, "out")) cells.set(`out:${l.from.port.toUpperCase()}`, "out");
      if (l.to.panel === o.id && cellPort(l.to.port, "in")) cells.set(`in:${l.to.port.toUpperCase()}`, "in");
    }
    for (const [key, dir] of cells) {
      const k = cellPort(key.slice(key.indexOf(":") + 1), dir)!;
      (dir === "out" ? gives : takes).push(give(k, describeValue(k.type, dir === "out" ? valueAt(b, { panel: o.id, port: k.id }) : arriving(k.id))));
    }
  }
  if (o.kind === "map" || o.kind === "media") {
    // nothing leaves by a wire; a formula reads only its name
    gives.push(give(NAME_ONLY, { shape: `${NAME_ONLY.type} · only a formula reads it`, sample: o.name }));
    givesNone = `No wire leaves ${o.kind === "map" ? "a map" : primitive.kind === "media" && primitive.pictures.length > 1 ? "a pile of pictures" : `a${o.media === "audio" ? " sound" : o.media === "video" ? " video" : " picture"}`}: a formula can read its name.`;
  }
  if (o.kind === "media") takesNone = "Nothing comes into it by a wire: a person puts it there.";
  return { primitive, gives, takes, ...(givesNone ? { givesNone } : {}), ...(takesNone ? { takesNone } : {}) };
}
