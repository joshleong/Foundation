/**
 * A plugin (2026-12-30, Josh: "plugins that you can install into the vector tool on the right side panel, much like figma
 * has a store of plugins"): what one says about itself, and what a person set on it. docs/plugins.md.
 *
 * A plugin is one Rhai script. It runs in the drawing engine (crates/foundation-vector), which has no files, no network
 * and no clock, and it answers shapes. What it says about itself is a stranger's word, so `pluginAboutFrom` rebuilds it
 * from the fields named here.
 *
 * What it made stays its own: the group carries `made` (which plugin, and every dial's value), so it can be opened and
 * turned again, by anyone, after it was moved. The shapes in it are ordinary shapes: a drawing opened by someone without
 * the plugin is whole.
 */
import type { VectorNode } from "./vectors.ts";

/** which card a plugin works in. Only drawings take them today */
export const PLUGIN_HOSTS = ["vector"] as const;
export type PluginHost = (typeof PLUGIN_HOSTS)[number];
/** what it does: makes shapes, changes the picked ones, or gives the whole drawing something to stand on */
export const PLUGIN_KINDS = ["make", "change", "stand"] as const;
export type PluginKind = (typeof PLUGIN_KINDS)[number];

interface DialBase {
  /** the name the script reads it by (`p.size`) */
  id: string;
  name: string;
  /** the heading it stands under */
  under?: string;
  hint?: string;
  /** shown only while another dial holds one of these */
  when?: { id: string; any: Array<string | number | boolean> };
}
export type PluginDial = DialBase &
  (
    | { kind: "number"; value: number; min: number; max: number; step: number; unit?: string }
    | { kind: "toggle"; value: boolean }
    | { kind: "choice"; value: string; of: Array<{ id: string; name: string }> }
    /** any number of them, in the order they were picked */
    | { kind: "picks"; value: string[]; of: Array<{ id: string; name: string }> }
    | { kind: "color"; value: string }
    | { kind: "colors"; value: string[]; most: number }
    | { kind: "text"; value: string; lines: number }
    /** lines of a menu, facts on a label: typed here, or read from a table on the grid */
    | { kind: "rows"; value: MadeRow[]; of: Array<{ id: string; name: string }> }
    /** shapes or a picture: a drawing on the grid, what is on the clipboard, a file */
    | { kind: "art"; value: null }
    /** the number every random choice comes from; its press rolls a new one */
    | { kind: "seed"; value: number }
  );
export type PluginDialKind = PluginDial["kind"];

export interface PluginAbout {
  name: string;
  about: string;
  by: string;
  version: number;
  host: PluginHost;
  kind: PluginKind;
  /** the shelf it stands on in the list */
  shelf: string;
  /** its mark, an outline on 16 units */
  mark?: string;
  /** the sheet a new one is made on. `mm`: one unit is a millimetre */
  size?: { w: number; h: number; mm?: boolean };
  dials: PluginDial[];
  /** ready-made settings of its dials */
  looks: Array<{ name: string; set: MadeValues }>;
}

export type MadeRow = Record<string, string>;
/** shapes or a picture given to a plugin: a drawing of this grid by its card (read again each time), or kept whole */
export type MadeArt = { card: string } | { src: string; w: number; h: number } | { nodes: VectorNode[]; w: number; h: number };
export type MadeValue = number | string | boolean | string[] | MadeRow[] | { table: string } | MadeArt;
export type MadeValues = Record<string, MadeValue>;
/** what made a group of shapes, and how its dials stood */
export interface VectorMade {
  /** `foundation.menu`, or `own.<name>` for one a person brought */
  by: string;
  v: number;
  with: MadeValues;
}

export const PLUGIN_SOURCE_CHARS = 200_000;
export const PLUGIN_ROWS_MAX = 400;
/** the most a group's settings are, as JSON: a logo given to a plugin is in here */
export const MADE_CHARS_MAX = 600_000;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e7;
const str = (v: unknown, most: number): string | undefined => (typeof v === "string" && v.trim() ? v.slice(0, most) : undefined);
const KEY = /^[a-z][\w]{0,39}$/i;
const CARD = /^[\w:.-]{1,80}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const PLUGIN_ID = /^(foundation|own)\.[a-z0-9-]{1,60}$/;
const FILE_SRC = /^\/files\/[\w.-]{1,120}$/;
const MARK = /^[MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]{1,2000}$/;
const isPluginId = (v: unknown): v is string => typeof v === "string" && PLUGIN_ID.test(v);

const optionsFrom = (v: unknown, most: number) =>
  Array.isArray(v)
    ? v.slice(0, most).flatMap((o): Array<{ id: string; name: string }> => {
        const id = typeof o === "string" ? o : isRec(o) ? str(o.id, 60) : undefined;
        return id ? [{ id, name: (isRec(o) && str(o.name, 60)) || id }] : [];
      })
    : [];

function dialFrom(v: unknown): PluginDial | null {
  if (!isRec(v) || typeof v.id !== "string" || !KEY.test(v.id)) return null;
  const when = isRec(v.when) && typeof v.when.id === "string" && Array.isArray(v.when.any) ? { id: v.when.id, any: v.when.any.filter((x): x is string | number | boolean => ["string", "number", "boolean"].includes(typeof x)).slice(0, 40) } : undefined;
  const base: DialBase = { id: v.id, name: str(v.name, 60) ?? v.id, ...(str(v.under, 40) ? { under: str(v.under, 40) } : {}), ...(str(v.hint, 200) ? { hint: str(v.hint, 200) } : {}), ...(when ? { when } : {}) };
  switch (v.kind) {
    case "number": {
      const [min, max] = [num(v.min) ? v.min : 0, num(v.max) ? v.max : 100];
      if (min >= max) return null;
      return { ...base, kind: "number", min, max, step: num(v.step) && v.step > 0 ? v.step : 1, value: Math.min(max, Math.max(min, num(v.value) ? v.value : min)), ...(str(v.unit, 8) ? { unit: str(v.unit, 8) } : {}) };
    }
    case "toggle":
      return { ...base, kind: "toggle", value: v.value === true };
    case "choice": {
      const of = optionsFrom(v.of, 200);
      return of.length ? { ...base, kind: "choice", of, value: of.find((o) => o.id === v.value)?.id ?? of[0]!.id } : null;
    }
    case "picks": {
      const of = optionsFrom(v.of, 200);
      return of.length ? { ...base, kind: "picks", of, value: Array.isArray(v.value) ? v.value.filter((x): x is string => of.some((o) => o.id === x)) : [of[0]!.id] } : null;
    }
    case "color":
      return { ...base, kind: "color", value: typeof v.value === "string" && COLOR.test(v.value) ? v.value.toLowerCase() : "#201e19" };
    case "colors": {
      const value = Array.isArray(v.value) ? v.value.filter((c): c is string => typeof c === "string" && COLOR.test(c)).map((c) => c.toLowerCase()) : [];
      return { ...base, kind: "colors", value: value.length ? value.slice(0, 12) : ["#201e19"], most: num(v.most) ? Math.min(12, Math.max(1, Math.round(v.most))) : 6 };
    }
    case "text":
      return { ...base, kind: "text", value: typeof v.value === "string" ? v.value.slice(0, 4000) : "", lines: num(v.lines) ? Math.min(12, Math.max(1, Math.round(v.lines))) : 1 };
    case "rows": {
      const of = optionsFrom(v.of, 12).filter((o) => KEY.test(o.id));
      return of.length ? { ...base, kind: "rows", of, value: rowsFrom(v.value) } : null;
    }
    case "art":
      return { ...base, kind: "art", value: null };
    case "seed":
      return { ...base, kind: "seed", value: num(v.value) ? Math.round(v.value) : 1 };
    default:
      return null;
  }
}

const rowsFrom = (v: unknown): MadeRow[] =>
  Array.isArray(v)
    ? v.slice(0, PLUGIN_ROWS_MAX).flatMap((r): MadeRow[] => (isRec(r) ? [Object.fromEntries(Object.entries(r).filter(([k, x]) => KEY.test(k) && (typeof x === "string" || num(x))).slice(0, 12).map(([k, x]) => [k, String(x).slice(0, 2000)]))] : []))
    : [];

/** what a script says about itself, or null when it isn't a plugin */
export function pluginAboutFrom(v: unknown): PluginAbout | null {
  if (!isRec(v)) return null;
  const name = str(v.name, 60);
  const kind = PLUGIN_KINDS.find((k) => k === v.kind);
  if (!name || !kind) return null;
  const seen = new Set<string>();
  const dials = (Array.isArray(v.dials) ? v.dials.slice(0, 120) : []).flatMap((d) => {
    const got = dialFrom(d);
    if (!got || seen.has(got.id)) return [];
    seen.add(got.id);
    return [got];
  });
  const size = isRec(v.size) && num(v.size.w) && num(v.size.h) && v.size.w > 0 && v.size.h > 0 ? { w: v.size.w, h: v.size.h, ...(v.size.mm === true ? { mm: true } : {}) } : undefined;
  return {
    name,
    about: str(v.about, 400) ?? "",
    by: str(v.by, 60) ?? "",
    version: num(v.version) ? Math.max(1, Math.round(v.version)) : 1,
    host: PLUGIN_HOSTS.find((h) => h === v.host) ?? "vector",
    kind,
    shelf: str(v.shelf, 40) ?? "Other",
    ...(typeof v.mark === "string" && MARK.test(v.mark) ? { mark: v.mark } : {}),
    ...(size ? { size } : {}),
    dials,
    looks: (Array.isArray(v.looks) ? v.looks.slice(0, 40) : []).flatMap((l) => (isRec(l) && str(l.name, 60) && isRec(l.set) ? [{ name: str(l.name, 60)!, set: madeValuesFrom(l.set, () => []) }] : [])),
  };
}

/** `nodes` reads shapes (vectors.ts passes its own reader: the two files know each other's types, not each other) */
type ReadShapes = (v: unknown) => VectorNode[];

function madeValueFrom(v: unknown, shapes: ReadShapes): MadeValue | undefined {
  if (typeof v === "boolean" || num(v)) return v;
  if (typeof v === "string") return v.slice(0, 4000);
  if (Array.isArray(v)) return v.every((x) => typeof x === "string") ? (v as string[]).slice(0, 200).map((x) => x.slice(0, 200)) : rowsFrom(v);
  if (!isRec(v)) return undefined;
  if (typeof v.table === "string" && CARD.test(v.table)) return { table: v.table };
  if (typeof v.card === "string" && CARD.test(v.card)) return { card: v.card };
  if (!num(v.w) || !num(v.h) || v.w <= 0 || v.h <= 0) return undefined;
  if (typeof v.src === "string" && FILE_SRC.test(v.src)) return { src: v.src, w: v.w, h: v.h };
  if (Array.isArray(v.nodes)) return { nodes: shapes(v.nodes), w: v.w, h: v.h };
  return undefined;
}
function madeValuesFrom(v: Rec, shapes: ReadShapes): MadeValues {
  const out: MadeValues = {};
  for (const [k, x] of Object.entries(v).slice(0, 120)) {
    const got = KEY.test(k) ? madeValueFrom(x, shapes) : undefined;
    if (got !== undefined) out[k] = got;
  }
  return out;
}
export function vectorMadeFrom(v: unknown, shapes: ReadShapes): VectorMade | undefined {
  if (!isRec(v) || !isPluginId(v.by) || !isRec(v.with)) return undefined;
  const made: VectorMade = { by: v.by, v: num(v.v) ? Math.max(1, Math.round(v.v)) : 1, with: madeValuesFrom(v.with, shapes) };
  return JSON.stringify(made).length <= MADE_CHARS_MAX ? made : undefined;
}

export const isMadeArt = (v: MadeValue | undefined): v is MadeArt => isRec(v) && !("table" in v);

/** every dial's value: what was set where it still fits the dial, and the dial's own where not (a newer version, a look) */
export function dialValues(about: PluginAbout, set: MadeValues = {}): MadeValues {
  const out: MadeValues = {};
  for (const d of about.dials) {
    const v = set[d.id];
    const ok =
      d.kind === "number" ? (num(v) ? Math.min(d.max, Math.max(d.min, v)) : undefined)
      : d.kind === "seed" ? (num(v) ? Math.round(v) : undefined)
      : d.kind === "toggle" ? (typeof v === "boolean" ? v : undefined)
      : d.kind === "choice" ? d.of.find((o) => o.id === v)?.id
      : d.kind === "color" ? (typeof v === "string" && COLOR.test(v) ? v.toLowerCase() : undefined)
      : d.kind === "text" ? (typeof v === "string" ? v : undefined)
      : d.kind === "picks" ? (Array.isArray(v) ? (v as unknown[]).filter((x): x is string => d.of.some((o) => o.id === x)) : undefined)
      : d.kind === "colors" ? (Array.isArray(v) && v.length ? ((c) => (c.length ? c.slice(0, d.most) : undefined))((v as unknown[]).filter((x): x is string => typeof x === "string" && COLOR.test(x))) : undefined)
      : d.kind === "rows" ? (Array.isArray(v) ? rowsFrom(v) : isRec(v) && "table" in v ? v : undefined)
      : isMadeArt(v) ? v : undefined;
    if (ok !== undefined) out[d.id] = ok;
    else if (d.kind !== "art") out[d.id] = d.value;
  }
  return out;
}
/** whether a dial has anything to say with the others as they are: the one it waits on says so, and is itself shown */
export function dialShown(d: PluginDial, values: MadeValues, dials: readonly PluginDial[] = [], deep = 0): boolean {
  if (!d.when) return true;
  if (!d.when.any.some((x) => x === values[d.when!.id])) return false;
  const on = deep < 8 ? dials.find((x) => x.id === d.when!.id) : undefined;
  return !on || dialShown(on, values, dials, deep + 1);
}
