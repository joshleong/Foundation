/**
 * The plugins of the drawing editor (docs/plugins.md): the ones Foundation comes with, the ones a person brought from a
 * file, which are added, and running one. Which are added is this browser's; what they made is the drawing's.
 */
import { useSyncExternalStore } from "react";
import { dialValues, isMadeArt, mapOutline, pluginAboutFrom, through, vectorArtFrom, vectorNodesFrom, PLUGIN_SOURCE_CHARS, type MadeValues, type PluginAbout } from "@foundation/protocol";
import { getState } from "../state/store";
import { workbook } from "../engine/workbook";
import { activeBoard } from "../sync/board";
import type { Drawn } from "./engine/engine";
import { inWorker } from "./engine/run";
import { coverOf, drawingAsHanded, rowsFromTable, type Handed } from "./made";

export interface Plugin {
  id: string;
  about: PluginAbout;
  source: string;
  /** brought from a file, by this person */
  own: boolean;
}
export interface PluginShelf {
  /** every plugin there is, once they have been read */
  all: Plugin[];
  added: ReadonlySet<string>;
  /** built in, not read yet */
  loading: boolean;
  trouble?: string;
}

const KEY = "foundation:vector-plugins";
const SOURCES = import.meta.glob<string>("./plugins/*.rhai", { query: "?raw", import: "default" });
interface Kept {
  added: string[];
  own: Array<{ id: string; source: string }>;
}
function readKept(): Kept {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Kept>;
    return { added: (v.added ?? []).filter((x) => typeof x === "string"), own: (v.own ?? []).filter((o) => typeof o?.id === "string" && typeof o.source === "string").slice(0, 40) };
  } catch {
    return { added: [], own: [] };
  }
}
let shelf: PluginShelf = { all: [], added: new Set(readKept().added), loading: true };
const listeners = new Set<() => void>();
const set = (next: Partial<PluginShelf>) => {
  shelf = { ...shelf, ...next };
  for (const l of listeners) l();
};
function keep() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ added: [...shelf.added], own: shelf.all.filter((p) => p.own).map(({ id, source }) => ({ id, source })) } satisfies Kept));
  } catch {
    set({ trouble: "This browser is full: what you added here is gone when the page closes." });
  }
}

async function aboutOf(source: string): Promise<PluginAbout> {
  const about = pluginAboutFrom(await inWorker({ op: "about", source }));
  if (!about) throw new Error("it doesn't say what it is (its name, its kind, its dials)");
  return about;
}
let reading: Promise<void> | null = null;
/** every plugin read, once: what each says about itself is its script's to say */
export function readShelf(): Promise<void> {
  reading ??= (async () => {
    const own = readKept().own;
    const built = Object.entries(SOURCES).map(([file, load]) => ({ id: `foundation.${/([\w-]+)\.rhai$/.exec(file)![1]}`, load, own: false }));
    const got = await Promise.allSettled([...built, ...own.map((o) => ({ id: o.id, load: async () => o.source, own: true }))].map(async (p): Promise<Plugin> => {
      const source = await p.load();
      return { id: p.id, source, own: p.own, about: await aboutOf(source) };
    }));
    const all = got.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const lost = got.find((r) => r.status === "rejected");
    set({ all: all.sort((a, b) => a.about.name.localeCompare(b.about.name)), loading: false, trouble: lost ? `Some plugins couldn't be read: ${(lost.reason as Error).message}` : undefined });
    if (!all.length) reading = null;
  })();
  return reading;
}
export function useShelf(): PluginShelf {
  return useSyncExternalStore((l) => (listeners.add(l), void readShelf(), () => listeners.delete(l)), () => shelf);
}
export const pluginNow = (id: string) => shelf.all.find((p) => p.id === id);
export function addPlugin(id: string, on: boolean) {
  const added = new Set(shelf.added);
  if (on) added.add(id);
  else added.delete(id);
  // one a person brought is only here: taken away, it is gone (its file is theirs)
  set({ added, all: on ? shelf.all : shelf.all.filter((p) => !(p.own && p.id === id)) });
  keep();
}
/** a script file, brought. It runs only in the engine, and only to say what it is; pressed again, it draws */
export async function bringPlugin(file: { name: string; text(): Promise<string> }): Promise<Plugin> {
  const source = await file.text();
  if (source.length > PLUGIN_SOURCE_CHARS) throw new Error("that script is too long to be a plugin");
  const about = await aboutOf(source);
  const id = `own.${(about.name || file.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "plugin"}`;
  const p: Plugin = { id, about, source, own: true };
  set({ all: [...shelf.all.filter((x) => x.id !== id), p].sort((a, b) => a.about.name.localeCompare(b.about.name)), added: new Set([...shelf.added, id]) });
  keep();
  return p;
}
// ---------- running one

/** shapes as the engine takes them: with their silhouette, outline by outline */
const withCover = (h: Handed) => ({ ...h, outline: coverOf(h.nodes).map(([d, odd, m]) => [mapOutline(d, (x, y) => through(m, x, y)), odd]) });

/** every dial's value as the script reads it: a drawing or a table named on the grid is what it holds now */
function given(about: PluginAbout, values: MadeValues): { with: Record<string, unknown>; missing: string[] } {
  const missing: string[] = [];
  const out: Record<string, unknown> = {};
  const board = activeBoard();
  for (const d of about.dials) {
    const v = values[d.id];
    if (d.kind === "rows" && v && typeof v === "object" && !Array.isArray(v) && "table" in v) {
      const t = workbook.getTable(v.table);
      if (!t) missing.push(d.name);
      const cells = t ? Array.from({ length: Math.min(t.rows, 400) }, (_, r) => Array.from({ length: Math.min(t.cols, 24) }, (_, c) => { const cell = t.cells.get(`${c},${r}`); return cell?.error ? "" : String(cell?.value ?? cell?.raw ?? ""); })) : [];
      out[d.id] = rowsFromTable(cells, d.of);
    } else if (isMadeArt(v)) {
      if ("nodes" in v) out[d.id] = withCover(v);
      else if ("src" in v) out[d.id] = v;
      else {
        const card = getState().panels[v.card];
        const h = card?.panel === "vector" ? drawingAsHanded(board?.vectorNodes(v.card) ?? [], vectorArtFrom(card.art)) : null;
        if (h) out[d.id] = withCover(h);
        else missing.push(d.name);
      }
    } else out[d.id] = v ?? null;
  }
  return { with: out, missing };
}

export interface Ran extends Drawn {
  /** dials whose drawing or table isn't on this grid */
  missing: string[];
}
export async function drawPlugin(p: Plugin, root: string, values: MadeValues, sheet: { w: number; h: number; mm?: boolean }, picked?: Handed): Promise<Ran> {
  const g = given(p.about, dialValues(p.about, values));
  const got = await inWorker<Drawn>({ op: "draw", source: p.source, root, with: { ...g.with, ...(picked ? { picked: withCover(picked) } : {}), w: sheet.w, h: sheet.h, mm: !!sheet.mm } });
  return { ...got, nodes: vectorNodesFrom(got.nodes), missing: g.missing };
}
export const standPlugin = (p: Plugin, values: MadeValues, sheet: { w: number; h: number; mm?: boolean }): Promise<unknown> =>
  inWorker({ op: "stand", source: p.source, with: { ...given(p.about, dialValues(p.about, values)).with, w: sheet.w, h: sheet.h, mm: !!sheet.mm } });
