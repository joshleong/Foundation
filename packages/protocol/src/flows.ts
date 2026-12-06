/**
 * Data flowing card to card (2026-11-24, Josh: "test whether disconnecting or connecting actually makes a
 * difference in the flow of information"). The architecture is docs/flows.md; in short:
 *
 *   - A wire (LinkDoc) is the only thing that moves data. Its source is an end that has a value now: an app's
 *     or connector's `outputs[port]`, a note's text, a table's rows. Nothing is copied while no wire is there.
 *   - A connector card (BomForm, FactoryForm, …) puts what its system says now on its `out` port, but only
 *     while something is wired out of it (the server reads the system; an unwired connector reads nothing).
 *   - A table can take a wire (port `rows`): the server writes what arrives into its cells, through the
 *     table's lens (`TableFeed`: which rows, which columns, how many). Taking the wire off stops the flow; the
 *     table keeps the last rows it was given and says it's no longer fed.
 *   - The server keeps each fed card's state in the board's `flows` map (kept by the server alone): working
 *     while it reads, ok with what it wrote, error with why. The wire's chip shows it.
 *
 * The lens is pure and lives here so the server, the client and the tests read it the same way.
 */

/** A table's lens on what's wired into it: a person's words, kept on the table. */
export interface TableFeed {
  /** clauses joined by ";" or " and ": `stage = testing`, `itemsOpen > 0`, `name ~ motor` (~ contains, !~ doesn't) */
  filter?: string;
  /** the columns to keep, by name, comma separated (empty: every column) */
  columns?: string;
  /** at most this many rows (default 200) */
  limit?: number;
}

/**
 * What the server says about a fed card: kept by the server alone, by the card's id. A logic node's entry is a
 * NodeState (nodes.ts): its status, `why` and `fired`.
 */
export interface FlowState {
  /** working: its source is being read; waiting: wired, nothing has arrived yet; unfed: its wire came off (it keeps its rows). A node: idle, ok, held, error, paused */
  status: "working" | "waiting" | "ok" | "error" | "unfed" | "idle" | "held" | "paused";
  /** a node's: why it fired or held, in a person's words */
  why?: string;
  /** a node's: how many times its out value changed */
  fired?: number;
  /** the card the rows came from, by name */
  from?: string;
  /** rows written / rows that arrived before the lens */
  rows?: number;
  total?: number;
  error?: string;
  at: number;
}

export const FEED_LIMIT = 200;

export type FlowRecord = Record<string, unknown>;

const isRecord = (v: unknown): v is FlowRecord => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Any value as records: records as they are; rows of cells with a header row (the first row);
 * `{ rows | items | data | results: [...] }`; a list of values as `{ value }`; one value as one record.
 */
export function toRecords(v: unknown, max = Infinity): FlowRecord[] {
  if (v === undefined || v === null || v === "") return [];
  if (Array.isArray(v)) {
    if (!v.length) return [];
    if (v.every(isRecord)) return (v.length > max ? v.slice(0, max) : v) as FlowRecord[];
    if (v.every(Array.isArray)) {
      const rows = v as unknown[][];
      const head = rows[0].map((c, i) => (typeof c === "string" && c.trim() ? c.trim() : `col${i + 1}`));
      return rows.slice(1, 1 + Math.min(max, rows.length)).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
    }
    return v.slice(0, Math.min(max, v.length)).map((x) => ({ value: x }));
  }
  if (isRecord(v)) {
    for (const k of ["rows", "items", "data", "results"]) if (Array.isArray(v[k])) return toRecords(v[k], max);
    return [v];
  }
  return [{ value: v }];
}

/** how many records toRecords makes of a value, without making them */
export function recordCount(v: unknown): number {
  if (v === undefined || v === null || v === "") return 0;
  if (Array.isArray(v)) return v.length && !v.every(isRecord) && v.every(Array.isArray) ? v.length - 1 : v.length;
  if (isRecord(v)) {
    for (const k of ["rows", "items", "data", "results"]) if (Array.isArray(v[k])) return recordCount(v[k]);
  }
  return 1;
}

/** records as rows of cells, their keys heading the columns (in first-seen order) */
export function recordsToRows(recs: FlowRecord[]): unknown[][] {
  const keys = [...new Set(recs.flatMap((r) => Object.keys(r)))];
  return [keys, ...recs.map((r) => keys.map((k) => r[k] ?? ""))];
}

interface Clause {
  key: string;
  op: "=" | "!=" | ">" | "<" | ">=" | "<=" | "~" | "!~";
  value: string;
}

const OPS: readonly Clause["op"][] = ["!=", ">=", "<=", "!~", "=", ">", "<", "~"];
const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);

/** a filter's parts: split at `;` or at ` and ` (any case, any spaces around it), in one pass over the words */
function filterParts(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    if (text[i] === ";") {
      out.push(text.slice(start, i));
      start = ++i;
      continue;
    }
    if (!isSpace(text[i])) {
      i++;
      continue;
    }
    let j = i;
    while (isSpace(text[j])) j++;
    let e = j + 3;
    if (text.slice(j, e).toLowerCase() === "and" && isSpace(text[e])) {
      while (isSpace(text[e])) e++;
      out.push(text.slice(start, i));
      start = i = e;
    } else i = j;
  }
  out.push(text.slice(start));
  return out;
}

const LINE_ENDS = ["\n", "\r", String.fromCharCode(0x2028), String.fromCharCode(0x2029)];
const hasLineEnd = (s: string) => LINE_ENDS.some((c) => s.includes(c));

/** one clause: its column, then the first operator after it, then the value (one pass; no pattern that backtracks) */
function clauseOf(part: string): Clause | null {
  for (let j = 1; j < part.length; j++) {
    const op = OPS.find((o) => part.startsWith(o, j));
    if (!op) continue;
    const key = part.slice(0, j).trim();
    const value = part.slice(j + op.length).trim();
    // a column or a value is one line, as the words a person writes in a lens are
    if (hasLineEnd(key) || hasLineEnd(value)) return null;
    return { key, op, value: value.replace(/^["']|["']$/g, "") };
  }
  return null;
}

/** the filter's clauses; a clause it can't read is an error, said back in the person's words */
export function parseFilter(filter: string | undefined): { clauses: Clause[]; error?: string } {
  const clauses: Clause[] = [];
  for (const raw of filterParts(filter ?? "")) {
    const part = raw.trim();
    if (!part) continue;
    const c = clauseOf(part);
    if (!c) return { clauses, error: `"${part}" isn't a filter: write it as column = value (or != > < >= <= ~ for contains)` };
    clauses.push(c);
  }
  return { clauses };
}

/** a record's field by a person's name for it: exact, else ignoring case, spaces and underscores */
export function field(r: FlowRecord, key: string): unknown {
  if (key in r) return r[key];
  const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");
  const k = Object.keys(r).find((x) => norm(x) === norm(key));
  return k === undefined ? undefined : r[k];
}

function test(r: FlowRecord, c: Clause): boolean {
  const v = field(r, c.key);
  const s = v === undefined || v === null ? "" : typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
  const a = Number(s);
  const b = Number(c.value);
  const numeric = s !== "" && c.value !== "" && Number.isFinite(a) && Number.isFinite(b);
  switch (c.op) {
    case "=":
      return numeric ? a === b : s.toLowerCase() === c.value.toLowerCase();
    case "!=":
      return numeric ? a !== b : s.toLowerCase() !== c.value.toLowerCase();
    case "~":
      return s.toLowerCase().includes(c.value.toLowerCase());
    case "!~":
      return !s.toLowerCase().includes(c.value.toLowerCase());
    case ">":
      return numeric ? a > b : s > c.value;
    case "<":
      return numeric ? a < b : s < c.value;
    case ">=":
      return numeric ? a >= b : s >= c.value;
    case "<=":
      return numeric ? a <= b : s <= c.value;
  }
}

/** what a table's lens lets through: filtered, its columns picked, cut to its limit (of the first `read` records, when given) */
export function applyLens(value: unknown, feed: TableFeed | undefined, read = Infinity): { records: FlowRecord[]; total: number; error?: string } {
  const all = toRecords(value, read);
  const { clauses, error } = parseFilter(feed?.filter);
  if (error) return { records: [], total: all.length, error };
  let out = clauses.length ? all.filter((r) => clauses.every((c) => test(r, c))) : all;
  const cols = (feed?.columns ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  if (cols.length) out = out.map((r) => Object.fromEntries(cols.map((c) => [c, field(r, c) ?? ""])));
  return { records: out.slice(0, Math.max(1, Math.min(500, feed?.limit ?? FEED_LIMIT))), total: all.length };
}
