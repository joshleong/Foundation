/** What a value on a wire is, in a form that can be drawn: read by the wires' samples (flowPeek.tsx) and the neuron view (neuron/dataLook.ts) */

export type Shape =
  | { kind: "none" }
  | { kind: "text"; text: string }
  | { kind: "number"; text: string }
  | { kind: "rows"; head: string[] | null; rows: string[][]; total: number; cols: number }
  | { kind: "file"; name: string; url: string; image: boolean }
  | { kind: "fields"; fields: Array<[string, string]>; total: number }
  | { kind: "list"; items: string[]; total: number };

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i;

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  const s = JSON.stringify(v);
  return s.length > 40 ? `${s.slice(0, 39)}…` : s;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** what a value is, in a form the sample can draw */
export function shapeOf(v: unknown): Shape {
  if (v === undefined || v === null || v === "") return { kind: "none" };
  if (typeof v === "string") return { kind: "text", text: v };
  if (typeof v === "number" || typeof v === "boolean") return { kind: "number", text: String(v) };
  if (Array.isArray(v)) {
    if (v.length && v.every(Array.isArray)) {
      const all = v as unknown[][];
      const cols = Math.max(0, ...all.map((r) => r.length));
      // a first row of words over the rest reads as a header
      const first = all[0] ?? [];
      const header = all.length > 1 && first.every((c) => typeof c === "string" && c !== "" && !/^-?\d/.test(c));
      const body = header ? all.slice(1) : all;
      return { kind: "rows", head: header ? first.map(cell).slice(0, 4) : null, rows: body.slice(0, 4).map((r) => r.slice(0, 4).map(cell)), total: body.length, cols };
    }
    if (v.length && v.every(isRecord)) {
      const recs = v as Record<string, unknown>[];
      const keys = [...new Set(recs.slice(0, 20).flatMap((r) => Object.keys(r)))];
      return { kind: "rows", head: keys.slice(0, 4), rows: recs.slice(0, 4).map((r) => keys.slice(0, 4).map((k) => cell(r[k]))), total: recs.length, cols: keys.length };
    }
    return { kind: "list", items: v.slice(0, 5).map(cell), total: v.length };
  }
  if (isRecord(v)) {
    const url = typeof v.url === "string" ? v.url : typeof v.src === "string" ? v.src : null;
    if (url && (v.fileId || v.name || IMAGE.test(url))) {
      const name = typeof v.name === "string" ? v.name : (url.split(/[/?#]/).filter(Boolean).pop() ?? "file");
      return { kind: "file", name, url, image: IMAGE.test(url) || IMAGE.test(name) || (typeof v.mime === "string" && v.mime.startsWith("image/")) };
    }
    // rows under a key (a connector's value: { from, summary, rows: [...] })
    for (const k of ["rows", "items", "data", "results"]) if (Array.isArray(v[k]) && (v[k] as unknown[]).length) return shapeOf(v[k]);
    const entries = Object.entries(v);
    return { kind: "fields", fields: entries.slice(0, 5).map(([k, x]) => [k, cell(x)]), total: entries.length };
  }
  return { kind: "text", text: String(v) };
}
