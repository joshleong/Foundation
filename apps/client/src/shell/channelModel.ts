/**
 * The grid's data channels as a pure model (see shell/channels.ts, which reads the board in this window):
 * wires, map bindings and formula references as one list, built from plain inputs so tests need no board.
 */

import type { LinkDoc } from "@foundation/protocol";

export interface DataChannel {
  /** the wire's id, or `ref:<from>-><to>` for a formula, `map:<map>` for a map's rows, `chart:<chart>` for a chart's */
  id: string;
  /** the card (or section) the data leaves */
  from: string;
  fromPort: string;
  /** the card it enters */
  to: string;
  toPort: string;
  how: "wire" | "formula" | "map" | "chart";
  label?: string;
}

export interface ChannelSources {
  links: LinkDoc[];
  /** each map and the table it reads, if any */
  maps: Array<{ id: string; sourceTableId?: string | null }>;
  /** each chart and the table it draws, if any (protocol charts.ts) */
  charts?: Array<{ id: string; table: string | null }>;
  /** table → table, from formulas */
  tableDeps: ReadonlyArray<{ source: string; dependent: string }>;
  /** note, card or section → table, from formulas that read one by name */
  objectDeps: ReadonlyArray<{ source: string; dependent: string }>;
  /** what kind of thing an id is, to name the port it leaves by (a table gives its rows, a note its text) */
  kindOf(id: string): "table" | "note" | "section" | "panel" | "map" | "media" | undefined;
}

const LEAVES: Record<string, string> = { table: "rows", note: "text", section: "cards", map: "pins", media: "name", panel: "value" };

export function channelsFrom(src: ChannelSources): DataChannel[] {
  const out: DataChannel[] = [];
  for (const l of src.links) out.push({ id: l.id, from: l.from.panel, fromPort: l.from.port, to: l.to.panel, toPort: l.to.port, how: "wire", ...(l.label ? { label: l.label } : {}) });
  for (const m of src.maps) if (m.sourceTableId && src.kindOf(m.sourceTableId) === "table") out.push({ id: `map:${m.id}`, from: m.sourceTableId, fromPort: "rows", to: m.id, toPort: "pins", how: "map", label: "rows as pins" });
  for (const c of src.charts ?? []) if (c.table && src.kindOf(c.table) === "table") out.push({ id: `chart:${c.id}`, from: c.table, fromPort: "rows", to: c.id, toPort: "rows", how: "chart", label: "rows as a chart" });
  for (const e of [...src.tableDeps, ...src.objectDeps]) {
    const kind = src.kindOf(e.source);
    if (!kind || src.kindOf(e.dependent) !== "table") continue;
    out.push({ id: `ref:${e.source}->${e.dependent}`, from: e.source, fromPort: LEAVES[kind], to: e.dependent, toPort: "rows", how: "formula", label: "formula" });
  }
  return out;
}

/**
 * The channels that aren't wires, in a wire's shape: for what reads a list of `LinkDoc`s (the neuron view's
 * model) to count a formula or a map's rows as the flow it is. They are read-only there: nothing disconnects
 * a formula but editing it.
 */
export function sheetChannelLinks(channels: DataChannel[]): LinkDoc[] {
  return channels.filter((c) => c.how !== "wire").map((c) => ({ id: c.id, from: { panel: c.from, port: c.fromPort }, to: { panel: c.to, port: c.toPort }, label: c.label }));
}

/** is this id a channel that isn't a wire (a formula's, a map's, a chart's): it has no wire to take off */
export const isSheetChannel = (id: string) => id.startsWith("ref:") || id.startsWith("map:") || id.startsWith("chart:");
