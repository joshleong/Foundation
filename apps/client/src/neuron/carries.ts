/**
 * What each kind of card sends and takes, and the type of each (2026-12-09, Josh: "the neuron view should always
 * show the primitive at the center of the neuron view, to get an idea of what the data is actually going to export
 * and the type. Make sure that that abides by the architecture and is correct").
 *
 * The one table the neuron view types a port by. It mirrors what the architecture declares; nothing here is new:
 *
 *   - a panel (app, connector, machine, agent, node, tool …) has its own `ports` (protocol index.ts `Port`), each
 *     with a free-form `type` ("json" when unset: the same default the wires' tone takes, shell/ports.ts `toneOf`);
 *     what is on an out port now is its `outputs[port.id]`. A node's and a tool's ports are fixed by their op
 *     (nodes.ts `NODE_OPS`, formtools.ts); any other panel's port is made by name when a wire is connected to it
 *     (apps/server/src/tools.ts `connect`, `ensurePort`).
 *   - a note, a table, a map and a picture have no `ports`: what they carry is below, by kind.
 *
 * A type is one of the wires' type words (shell/ports.ts `TYPE_TONE`), so the road, the tag and the centre agree.
 */

import { CHARACTER_TYPE, NOTE_PORT, SECTION_COLLECT_PORT, SECTION_PORT, TABLE_PORT, cellRef, type Port } from "@foundation/protocol";

/** a port's type when its card gives none (protocol index.ts `Port.type`; shell/ports.ts `toneOf`) */
export const DEFAULT_TYPE = "json";

/** one way into or out of a card that has no port list of its own */
export interface KindPort {
  /** its id on a wire's end (`LinkDoc.from.port` / `.to.port`), or what a formula reads */
  id: string;
  name: string;
  dir: "in" | "out";
  type: string;
  /** how it travels: a wire (LinkDoc), a map's bound table, or only a formula reading it by name */
  how: "wire" | "map" | "formula";
  /** what the value is, in a person's words */
  value: string;
  /** what may be at its other end */
  meets: string;
}

/**
 * The kinds without ports, by kind. Each entry says where the architecture declares it:
 *
 *   note   out/in "text"  protocol index.ts NOTE_PORT ("a note is its text"); server machineio.ts sourceValue →
 *                         noteTextOf, deliver → setNoteText; tools.ts connect: a note meets a machine, a logic
 *                         node or a tool, never an app. A formula reads it as 'Note'!text, !lines, !words
 *                         (protocol sheet/gridNames.ts gridField).
 *   table  out "rows"     protocol index.ts TABLE_PORT ("an array of arrays of the cells as typed"); server
 *                         machineio.ts tableRows: every row to the last filled one, its header row first, each cell
 *                         as text (a formula as its value). Out to a machine, a node or a tool (tools.ts connect).
 *          in "rows"     from anything: the server writes what arrives into its cells through its lens
 *                         (protocol flows.ts TableFeed, server flows.ts).
 *          a cell "B2"   one cell, as text (machineio.ts sourceValue: String(cellValue)); cellPort below.
 *   map    in "pins"     the table it pins (protocol MapDoc.sourceTableId; client shell/channelModel.ts, "rows as
 *                         pins"). Nothing leaves a map by a wire (tools.ts connect refuses it); a formula reads
 *                         only its name (gridNames.ts, kind "other").
 *   media  —              no wire in or out (tools.ts connect refuses it); a formula reads only its name.
 *   section out "characters"  protocol avatars.ts SECTION_PORT, its type CHARACTER_TYPE (the character cards in it).
 *          in "collect"  protocol nodes.ts SECTION_COLLECT_PORT: a logic node's output, each change a note card.
 *          out "cards"   only a formula: its counts, 'Section'!cards, !tables, !notes (gridNames.ts).
 */
export const KIND_PORTS: Record<"note" | "table" | "map" | "media" | "section", KindPort[]> = {
  note: [
    { id: NOTE_PORT, name: "text", dir: "out", type: "text", how: "wire", value: "its words, as written", meets: "a machine, a logic node or a tool; a formula reads it by name" },
    { id: NOTE_PORT, name: "text", dir: "in", type: "text", how: "wire", value: "words that replace its own", meets: "a machine, a logic node or a tool" },
  ],
  table: [
    { id: TABLE_PORT, name: "rows", dir: "out", type: "data", how: "wire", value: "its rows as lists of text, the header row first", meets: "a machine, a logic node, a tool, or another table by a formula" },
    { id: TABLE_PORT, name: "rows", dir: "in", type: "data", how: "wire", value: "rows written into its cells through its lens", meets: "anything with an out port" },
  ],
  map: [{ id: "pins", name: "pins", dir: "in", type: "data", how: "map", value: "a table's rows, each with a place, as pins", meets: "the table it is bound to" }],
  media: [],
  section: [
    { id: SECTION_PORT, name: "characters", dir: "out", type: CHARACTER_TYPE, how: "wire", value: "the character cards in it", meets: "Foundation's avatars, a collection" },
    { id: SECTION_COLLECT_PORT, name: "collect", dir: "in", type: "text", how: "wire", value: "a logic node's output, each change a note card here", meets: "a logic node" },
    { id: "cards", name: "cards", dir: "out", type: "number", how: "formula", value: "its counts: cards, tables, notes", meets: "a formula in a table, as 'Section'!cards" },
  ],
};

/** a chart's one end: the table whose columns it draws (protocol charts.ts; client shell/channelModel.ts, "rows as a chart") */
export const CHART_ROWS: KindPort = { id: TABLE_PORT, name: "rows", dir: "in", type: "data", how: "map", value: "a table's columns, drawn as a graph", meets: "the table it draws" };

/** what a formula reads of a card that gives nothing by a wire: only its name (protocol sheet/gridNames.ts, kind "other") */
export const NAME_ONLY: KindPort = { id: "name", name: "name", dir: "out", type: "text", how: "formula", value: "its name", meets: "a formula in a table, as 'Name'!name" };

/** one cell of a table as a wire's end ("B2"): one value, as text (server machineio.ts sourceValue) */
export function cellPort(port: string, dir: "in" | "out"): KindPort | null {
  return cellRef(port) ? { id: port.toUpperCase(), name: port.toUpperCase(), dir, type: "text", how: "wire", value: "one cell, as text", meets: "a machine, a logic node or a tool" } : null;
}

/** the kind a card is, as this table reads it */
export type CarrierKind = keyof typeof KIND_PORTS | "panel";

/**
 * A wire's end, named and typed: a panel's own port, a cell, or its kind's port. `ports` is a panel's port list.
 * Unknown (a port this table doesn't know, on a card with no list): its id and no type.
 */
export function portAt(kind: CarrierKind | undefined, port: string, dir: "in" | "out", ports?: Port[]): { name: string; type?: string } {
  const own = ports?.find((x) => x.id === port);
  // untyped: the lane takes its other end's type, else DEFAULT_TYPE
  if (own) return { name: own.name, type: own.type };
  if (!kind || kind === "panel") return { name: port };
  if (kind === "table") {
    const cell = cellPort(port, dir);
    if (cell) return { name: cell.name, type: cell.type };
  }
  // a formula reading a map or a picture reads its name, whatever port its channel names (shell/channelModel.ts)
  if ((kind === "map" || kind === "media") && dir === "out") return { name: NAME_ONLY.name, type: NAME_ONLY.type };
  // a note has one end either way: its text
  const k = KIND_PORTS[kind].find((x) => x.dir === dir && (x.id === port || kind === "note"));
  return k ? { name: k.name, type: k.type } : { name: port };
}

/** the most strands one road draws: past this a bundle reads as a band, not as fields */
export const MAX_FIELDS = 12;

/**
 * How many separate fields a value carries, which is how many strands its road draws (DESIGN.md, wires row 12s;
 * 2026-12-12, Josh: "do we have a reason why we show multiple lines"): a table's columns (its rows' keys, or its
 * header row), a record's keys. Anything else, or nothing on the wire yet, is one field: one line.
 */
export function fieldsOf(value: unknown): number {
  const row = Array.isArray(value) ? value[0] : value;
  const n = Array.isArray(row) ? row.length : row && typeof row === "object" ? Object.keys(row).length : 1;
  return Math.max(1, Math.min(MAX_FIELDS, n));
}
