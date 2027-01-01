/**
 * What a value looks like, small (2026-12-30, Josh: "more visualizations as to the actual data that is flowing through
 * and to the cards"): its first rows as they are, a bar under every number as long as it is against the others in its
 * column, a mark where a cell is empty. Nothing here is a figure of its own: every length is a value that was sent.
 *
 * Pure: DataView.tsx draws it, the tests read it.
 */

import { shapeOf } from "../shell/flowShape";

export interface DataCell {
  text: string;
  /** 0..1 of the largest in its column, for a number */
  bar?: number;
}
export type DataLook =
  | { kind: "none" }
  | { kind: "rows"; columns: Array<{ name: string; number: boolean }>; rows: DataCell[][]; total: number; cols: number }
  | { kind: "words"; text: string; lines: number; words: number }
  | { kind: "figure"; text: string }
  | { kind: "file"; name: string; ext: string; url: string; image: boolean }
  | { kind: "fields"; fields: Array<[string, string]>; total: number };

const COLS = 3;
const ROWS = 4;

/** a cell as it reads: a kept picture or file by its name (server richcells.ts) */
const said = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /^(?:img|file)::(.*?)::/.exec(s)?.[1] ?? s;
};
const number = (s: string): number | null => (/^[-+]?[$€£¥]?\s?\d[\d,]*(\.\d+)?\s?%?$/.test(s.trim()) ? Number(s.replace(/[^\d.-]/g, "")) : null);

/**
 * Rows as a look: the first column (what a row is), then its numbers before its other words, since they are what can
 * be seen at a glance; the columns stay in their own order. `total`: how many rows there are, when these are a sample.
 */
export function rowsLook(names: string[], body: unknown[][], total = body.length, types?: Array<string | null | undefined>): DataLook {
  if (!names.length) return { kind: "none" };
  const text = body.map((r) => names.map((_, c) => said(r[c])));
  const isNumber = names.map((_, c) => {
    // an identifier made of digits is not an amount
    if (c === 0 && types?.[c] !== "number") return false;
    const filled = text.map((r) => r[c]).filter((x) => x.trim());
    return filled.length > 0 && filled.every((x) => number(x) !== null);
  });
  const most = names.map((_, c) => (isNumber[c] ? Math.max(...text.map((r) => Math.abs(number(r[c]) ?? 0))) : 0));
  const after = names.map((_, c) => c).slice(1);
  const keep = [0, ...after.filter((c) => isNumber[c]).slice(0, COLS - 1), ...after.filter((c) => !isNumber[c])].slice(0, COLS).sort((a, b) => a - b);
  return {
    kind: "rows",
    columns: keep.map((c) => ({ name: names[c], number: isNumber[c] })),
    rows: text.slice(0, ROWS).map((r) => keep.map((c) => ({ text: r[c], ...(isNumber[c] && r[c].trim() ? { bar: most[c] ? Math.abs(number(r[c])!) / most[c] : 0 } : {}) }))),
    total: Math.max(total, body.length),
    cols: names.length,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** any value on a wire or a port */
export function lookOf(v: unknown): DataLook {
  // rows under a key, as a connector sends them
  if (isRecord(v) && Array.isArray(v.rows) && v.rows.length) return lookOf(v.rows);
  if (Array.isArray(v) && v.length && v.every(isRecord)) {
    const names = [...new Set(v.slice(0, 20).flatMap((r) => Object.keys(r)))];
    return rowsLook(names, v.map((r) => names.map((k) => r[k])));
  }
  if (Array.isArray(v) && v.length && v.every(Array.isArray)) {
    const all = v as unknown[][];
    const wide = Math.max(0, ...all.map((r) => r.length));
    const headed = shapeOf(v);
    const head = headed.kind === "rows" && headed.head ? all[0].map(said) : null;
    return rowsLook(Array.from({ length: wide }, (_, c) => head?.[c] || `${c + 1}`), head ? all.slice(1) : all);
  }
  const s = shapeOf(v);
  switch (s.kind) {
    case "text":
      return s.text.trim() ? { kind: "words", text: s.text.trim(), lines: s.text.trim().split(/\n+/).length, words: s.text.trim().split(/\s+/).length } : { kind: "none" };
    case "number":
      return { kind: "figure", text: s.text };
    case "file":
      return { kind: "file", name: s.name, ext: /\.([a-z0-9]{1,5})$/i.exec(s.name)?.[1]?.toLowerCase() ?? "file", url: s.url, image: s.image };
    case "fields":
      return s.total ? { kind: "fields", fields: s.fields.slice(0, 4), total: s.total } : { kind: "none" };
    case "list":
      return s.total ? { kind: "fields", fields: s.items.slice(0, 4).map((x, i) => [`${i + 1}`, x]), total: s.total } : { kind: "none" };
    default:
      return { kind: "none" };
  }
}

const n = (k: number, one: string) => `${k.toLocaleString("en-US")} ${one}${k === 1 ? "" : "s"}`;

/** how much of it there is */
export function amountWords(l: DataLook): string {
  switch (l.kind) {
    case "rows":
      return `${n(l.total, "row")} × ${n(l.cols, "column")}`;
    case "words":
      return n(l.words, "word");
    case "fields":
      return n(l.total, "value");
    case "file":
      return l.image ? "a picture" : `a ${l.ext} file`;
    default:
      return "";
  }
}
