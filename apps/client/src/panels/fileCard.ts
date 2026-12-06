/** What a file card holds, as its body (PanelView.tsx FilePreview) and its tray (FileTray.tsx) both read it. */

import { useSyncExternalStore } from "react";
import type { PanelMeta } from "../state/store";

export const CAD = /\.(step|stp|iges|igs|stl|obj|3mf|glb|gltf|f3d|sldprt|sldasm|x_t|dxf|dwg)$/i;
/** a model's type as the server keeps it (cadfeed.ts), as the extension the viewer loads by */
const MODEL_MIME_EXT: Record<string, string> = { "model/stl": ".stl", "application/sla": ".stl", "model/obj": ".obj", "model/gltf-binary": ".glb", "model/step": ".step", "model/iges": ".iges", "model/3mf": ".3mf" };
export const TEXTY = /\.(txt|md|markdown|csv|tsv|json|ya?ml|toml|xml|log|js|ts|tsx|py|rs|go)$/i;
export const TABULAR = /\.(csv|tsv)$/i;

export interface FileOf {
  /** the file's own path (`/files/…`): fetched with this device's session, wherever the server is (lib/fileSrc.ts) */
  url: string | undefined;
  /** its name, with the extension its viewer loads by */
  name: string;
  mime: string;
  /** its extension, upper case ("STEP") */
  ext: string;
}

export function fileOf(panel: PanelMeta): FileOf {
  const url = panel.fileId ? `/files/${panel.fileId}` : panel.url;
  const mime = panel.mime ?? "";
  // a card named for its part ("Fan hub", from add_cad) is still its model: the type gives the viewer its loader
  const name = !CAD.test(panel.name) && MODEL_MIME_EXT[mime.toLowerCase()] ? `${panel.name}${MODEL_MIME_EXT[mime.toLowerCase()]}` : panel.name;
  const ext = /\.([a-z0-9_]+)$/i.exec(name)?.[1]?.toUpperCase() ?? (mime.split("/")[1]?.toUpperCase() || "FILE");
  return { url, name, mime, ext };
}

// ----- a table file's shape, read by its body and shown by its tray -----

export interface CsvShape {
  columns: string[];
  rows: number;
  /** only the file's start was read: there are at least `rows` */
  more: boolean;
}
const shapes = new Map<string, CsvShape>();
const listeners = new Set<() => void>();
export function setCsvShape(id: string, s: CsvShape) {
  shapes.set(id, s);
  listeners.forEach((l) => l());
}
export function useCsvShape(id: string): CsvShape | undefined {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    () => shapes.get(id),
  );
}

/** a CSV's shape from its start: its header and how many rows follow (`more`: the text was only its start) */
export function csvShape(text: string, tab: boolean, more: boolean): CsvShape {
  const rows = csvRows(text, tab);
  // a cut-off last line is not a row
  return { columns: rows[0] ?? [], rows: Math.max(0, rows.length - 1 - (more ? 1 : 0)), more };
}

/** lines as cells, for the tray's count (quotes respected; a quoted line break is not: what goes down a wire is the
 *  server's reading, outlets.ts) */
function csvRows(text: string, tab: boolean): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const sep = tab ? "\t" : ",";
  const split = (l: string) => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === sep && !q) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  return lines.map(split);
}
