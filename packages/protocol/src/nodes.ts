/**
 * Logic nodes (2026-12-05, Josh: "connecting a note to a filter, or a harness that looks for changes in that note,
 * and then propagates it to a table … there should be timers, and outputs, and conditions, and programming level
 * concepts that are visualized that we can share with the agents"). The architecture is docs/flows.md, "Logic nodes".
 *
 * A node is one card kind (`panel: "node"`, its op and params in `logic`) that sits on the wires. The server runs
 * it (apps/server/src/nodes.ts) and puts its result on its out ports like any card's `outputs`, so wires, tables,
 * notes, formulas and the neuron view take it unchanged. Everything a node does is in the one table below:
 * NODE_OPS. Pure: no clock but `now`, no I/O, so the server, the client and the tests read it the same way.
 *
 * Two families:
 *   - transforms (filter, gate, merge, pick, template, count of rows) are functions of their inputs' values now;
 *   - arrival ops (watch, collect, timer, count of arrivals) react to an arrival.
 * An arrival is "the value on an input changed": the same value sent again is not one (the rule
 * apps/client/src/shell/deliveries.ts uses for a wire's packets). `arrivalSig` is that rule.
 */

import { applyLens, field, toRecords, type FlowRecord } from "./flows.ts";
import { walk } from "./sheet/gridNames.ts";

export type NodeOp = "split" | "watch" | "filter" | "gate" | "timer" | "collect" | "merge" | "count" | "pick" | "template";
/** the ops in the order a menu lists them */
export const NODE_OP_LIST: readonly NodeOp[] = ["split", "watch", "filter", "gate", "timer", "collect", "merge", "count", "pick", "template"];

/** a node's card: what it is and how it's set. A person's or an agent's write, an ordinary (undoable) board change */
export interface NodeDoc {
  op: NodeOp;
  params: Record<string, string | number>;
  /** paused: it evaluates nothing and passes nothing */
  paused?: boolean;
  /** a press of Clear or Reset: when it was pressed. A new value empties the node's memory once */
  reset?: number;
}

/** what the server says about a node, in the board's server-only `flows` map */
export interface NodeState {
  status: "idle" | "ok" | "held" | "error" | "paused";
  /** why it fired or held, in a person's words */
  why: string;
  /** how many times its out value changed */
  fired: number;
  at: number;
}

/** a node's own memory (collect's list, a count, the timer's next tick): the server's, never on the board */
export type NodeMemory = Record<string, unknown>;

/** a wire from a node's out port to a section: each arrival is a note card there */
export const SECTION_COLLECT_PORT = "collect";
/** the most cards a section collects into */
export const SECTION_COLLECT_MAX = 50;
/** what one out port may carry */
export const NODE_OUT_MAX_RECORDS = 200;
export const NODE_OUT_MAX_BYTES = 256 * 1024;
/** collect's list */
export const COLLECT_MAX = 200;
/** a timer's shortest interval, in seconds */
export const TIMER_MIN_S = 10;
/** a node's card size */
export const NODE_W = 220;
export const NODE_H = 112;

export interface NodeParamSpec {
  name: string;
  label: string;
  kind: "text" | "number" | "choice" | "duration";
  default: string | number;
  /** number and duration (seconds) */
  min?: number;
  max?: number;
  choices?: readonly string[];
  hint: string;
  /** set in place only while another param has this value (a split's separator, while it splits by one) */
  shownWhen?: { name: string; is: string };
}

export interface NodePortSpec {
  name: string;
  type: string;
  about: string;
  /** an input that takes several wires (merge), in the order they were made */
  many?: boolean;
}

/** one of several wires into a `many` input */
export interface NodeInput {
  from: string;
  value: unknown;
  arrived: boolean;
}

export interface NodeCtx {
  params: Record<string, string | number>;
  /** an input's value (its newest wire's); a `many` input's NodeInput[] */
  in: Record<string, unknown>;
  /** inputs with a wire */
  wired: Set<string>;
  /** inputs whose value changed since the node last looked (arrivals) */
  arrived: Set<string>;
  /** what feeds each input, by name */
  from: Record<string, string>;
  memory: NodeMemory;
  now: number;
}

export interface NodeResult {
  /** a port's new value; `undefined` clears the port; a port left out holds what it has */
  out?: Record<string, unknown>;
  memory?: NodeMemory;
  why: string;
  status?: "idle" | "error";
  /** evaluate again at this time (a timer's next tick, a watch settling) */
  wake?: number;
}

export interface NodeSpec {
  label: string;
  glyph: string;
  /** "either": count is a transform counting rows, an arrival op counting arrivals */
  family: "transform" | "arrival" | "either";
  about: string;
  ins: readonly NodePortSpec[];
  outs: readonly NodePortSpec[];
  params: readonly NodeParamSpec[];
  /** ops with memory: the press that empties it */
  reset?: string;
  evaluate(ctx: NodeCtx): NodeResult;
}

// ---------- words ----------

const pad = (n: number) => String(n).padStart(2, "0");
/** "12:03" */
export const clockOf = (at: number) => {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** "12:03:10" */
const clockS = (at: number) => `${clockOf(at)}:${pad(new Date(at).getSeconds())}`;
/** "2026-12-05 12:03:10", for a record a table shows */
const stamp = (at: number) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${clockS(at)}`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const named = (s: string | undefined) => (s ? `“${s}”` : "its input");
const lineCount = (s: string) => (s ? s.split("\n").length : 0);

/** what a value is, in a few words: "4 lines", "14 rows", "42" */
export function sizeOf(v: unknown): string {
  if (typeof v === "string") return lineCount(v) > 1 ? plural(lineCount(v), "line") : `“${v.length > 40 ? `${v.slice(0, 39)}…` : v}”`;
  if (Array.isArray(v)) return plural(v.length, "row");
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v && typeof v === "object") return plural(toRecords(v).length, "row");
  return "nothing";
}

/** what changed between two values, said for a person: "3 lines → 4", "12 rows → 14", "41 → 42" */
export function describeChange(was: unknown, now: unknown): string {
  if (was === undefined) return `arrived: ${sizeOf(now)}`;
  if (typeof was === "string" && typeof now === "string") {
    const a = lineCount(was);
    const b = lineCount(now);
    if (a !== b) return `${plural(a, "line")} → ${b}`;
    if (was.length !== now.length) return `${was.length} → ${plural(now.length, "character")}`;
    return "its words changed";
  }
  const a = sizeOf(was);
  const b = sizeOf(now);
  return a === b ? "it changed" : `${a} → ${b}`;
}

// ---------- the arrival rule ----------

/** a value's signature: two values are the same arrival when their signatures match (undefined is none) */
export function arrivalSig(v: unknown): string {
  if (v === undefined) return "";
  let s: string;
  try {
    s = JSON.stringify(v) ?? "";
  } catch {
    s = String(v);
  }
  // FNV-1a, with the length: short enough to keep per input, and never the value itself
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

/** the same value, by what it holds */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** a value over what one port may carry: why, else null */
export function overBudget(v: unknown): string | null {
  if (Array.isArray(v) && v.length > NODE_OUT_MAX_RECORDS) return `${v.length} records is more than a port carries (${NODE_OUT_MAX_RECORDS})`;
  const bytes = v === undefined ? 0 : (JSON.stringify(v) ?? "").length;
  if (bytes > NODE_OUT_MAX_BYTES) return `${Math.round(bytes / 1024)} KB is more than a port carries (${NODE_OUT_MAX_BYTES / 1024} KB)`;
  return null;
}

// ---------- the ops ----------

const num = (v: string | number | undefined, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v: string | number | undefined) => (v === undefined ? "" : String(v)).trim();
const truthy = (v: unknown) => !(v === undefined || v === null || v === false || v === 0 || (typeof v === "string" && /^(|0|false|no|off)$/i.test(v.trim())) || (Array.isArray(v) && !v.length));
const IN: NodePortSpec = { name: "in", type: "json", about: "what arrives" };
const OUT: NodePortSpec = { name: "out", type: "json", about: "what it passes on" };
const waiting = (c: NodeCtx, port = "in"): NodeResult => ({ why: c.wired.has(port) ? `waiting for ${named(c.from[port])}: nothing on it yet` : "nothing is wired in", status: c.wired.has(port) ? undefined : "idle" });

/** a list's or a task's marker at a line's start: `- `, `* `, `+ `, `1. `, and `[ ]` or `[x]` after one */
const MARKER = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?/;

/** text as rows, one per line (or per separator): blank ones dropped, a list marker taken off, a task's box as `done` */
export function splitText(text: string, separator?: string): Array<{ line: string; n: number; done?: boolean }> {
  const parts = separator ? text.split(separator) : text.split(/\r?\n/);
  const out: Array<{ line: string; n: number; done?: boolean }> = [];
  for (const raw of parts) {
    const m = separator ? null : MARKER.exec(raw);
    const line = (m ? raw.slice(m[0].length) : raw).trim();
    if (!line) continue;
    out.push({ line, n: out.length + 1, ...(m?.[1] !== undefined ? { done: m[1].toLowerCase() === "x" } : {}) });
  }
  return out;
}

export const NODE_OPS: Record<NodeOp, NodeSpec> = {
  split: {
    label: "Split",
    glyph: "≣",
    family: "transform",
    about: "Turns text into rows, one per line (or per separator), so a filter can pick lines out of a note. A list's marker is taken off; a task's box becomes done.",
    ins: [{ name: "in", type: "text", about: "text: a note's words" }],
    outs: [{ name: "out", type: "json", about: "{ line, n } per line, with done for a task" }],
    params: [
      { name: "by", label: "By", kind: "choice", default: "line", choices: ["line", "separator"], hint: "line: one row per line · separator: split where the separator is" },
      { name: "separator", label: "Sep", kind: "text", default: ",", hint: "what to split on", shownWhen: { name: "by", is: "separator" } },
    ],
    evaluate(c) {
      const v = c.in.in;
      if (v === undefined) return waiting(c);
      // text, or a record that carries it (a watch's change)
      const text = typeof v === "string" ? v : v && typeof v === "object" && !Array.isArray(v) ? [(v as FlowRecord).value, (v as FlowRecord).text, (v as FlowRecord).line].find((x) => typeof x === "string") : undefined;
      if (typeof text !== "string") return { why: `split takes text, and ${named(c.from.in)} gives ${sizeOf(v)}`, status: "error" };
      const sep = str(c.params.by) === "separator" ? String(c.params.separator ?? "") || "," : undefined;
      const rows = splitText(text, sep);
      return { out: { out: rows }, why: `${plural(rows.length, "row")} from ${named(c.from.in)}${sep ? ` split on “${sep}”` : ""}` };
    },
  },
  watch: {
    label: "Watch",
    glyph: "◎",
    family: "arrival",
    about: "Passes its input on only when it changes, as a record of the change: its value, when, and which change it was. It waits for 2 s of quiet first, so typing a line is one change; set Settle to at once for every change.",
    ins: [IN],
    outs: [{ name: "out", type: "json", about: "{ value, at, n } for each change" }],
    params: [{ name: "settle", label: "Settle", kind: "duration", default: 2, min: 0, max: 3600, hint: "seconds of quiet before a change passes (at once: 0)" }],
    reset: "Reset",
    evaluate(c) {
      const m = c.memory as { n?: number; last?: unknown; at?: number; said?: string; pending?: { value: unknown; since: number } };
      const settle = num(c.params.settle) * 1000;
      const fire = (value: unknown): NodeResult => {
        const n = (m.n ?? 0) + 1;
        const said = `${named(c.from.in)} ${m.last === undefined ? describeChange(undefined, value) : `changed: ${describeChange(m.last, value)}`}`;
        return { out: { out: { value, at: stamp(c.now), n } }, memory: { n, last: value, at: c.now, said }, why: said };
      };
      const v = c.in.in;
      if (c.arrived.has("in") && v !== undefined) {
        if (!settle) return fire(v);
        return { memory: { ...m, pending: { value: v, since: c.now } }, why: `settling: passes after ${settle / 1000} s of quiet`, wake: c.now + settle };
      }
      if (m.pending) {
        if (c.now >= m.pending.since + settle) return fire(m.pending.value);
        return { why: `settling: passes after ${settle / 1000} s of quiet`, wake: m.pending.since + settle };
      }
      if (v === undefined) return waiting(c);
      // held, it still says what the last change was
      return { why: m.at ? `${m.said ? `${m.said} at ${clockOf(m.at)}; ` : ""}unchanged since` : "waiting for the first change" };
    },
  },
  filter: {
    label: "Filter",
    glyph: "▽",
    family: "transform",
    about: "Lets through the rows that pass its clauses, the same clauses a table's lens takes.",
    ins: [IN],
    outs: [{ name: "out", type: "json", about: "the rows that pass" }],
    params: [{ name: "where", label: "Where", kind: "text", default: "", hint: "status = open; qty > 3; name ~ motor (= != > < >= <= ~ contains !~)" }],
    evaluate(c) {
      const v = c.in.in;
      if (v === undefined) return waiting(c);
      const where = str(c.params.where);
      const lens = applyLens(v, { filter: where, limit: 500 });
      if (lens.error) return { why: lens.error, status: "error" };
      return { out: { out: lens.records }, why: where ? `${lens.records.length} of ${plural(lens.total, "row")} pass \`${where}\`` : `all ${plural(lens.total, "row")} pass: no clause yet` };
    },
  },
  gate: {
    label: "Gate",
    glyph: "◇",
    family: "transform",
    about: "Tests a condition on what arrives (or on a second input, when) and sends it out of then or else.",
    ins: [IN, { name: "when", type: "json", about: "what the condition tests, when it isn't the input itself" }],
    outs: [
      { name: "then", type: "json", about: "the input, while the condition holds" },
      { name: "else", type: "json", about: "the input, while it doesn't" },
    ],
    params: [{ name: "if", label: "If", kind: "text", default: "", hint: "a clause, like value > 3 or status = open (empty: it holds when there is something)" }],
    evaluate(c) {
      const test = c.wired.has("when") ? c.in.when : c.in.in;
      if (test === undefined) return waiting(c, c.wired.has("when") ? "when" : "in");
      const clause = str(c.params.if);
      let holds: boolean;
      if (!clause) holds = truthy(test);
      else {
        const lens = applyLens(test, { filter: clause, limit: 500 });
        if (lens.error) return { why: lens.error, status: "error" };
        holds = lens.records.length > 0;
      }
      const value = c.in.in !== undefined ? c.in.in : test;
      const said = clause ? `\`${clause}\`` : "there is something";
      return holds ? { out: { then: value, else: undefined }, why: `${said} holds: it goes out of then` } : { out: { then: undefined, else: value }, why: `${clause ? `\`${clause}\` doesn't hold` : "there is nothing"}: it goes out of else` };
    },
  },
  timer: {
    label: "Timer",
    glyph: "◷",
    family: "arrival",
    about: "Ticks every so many seconds while it's wired to something; with an input wired, each tick passes the input on again.",
    ins: [{ name: "in", type: "json", about: "passed on at each tick, when wired" }],
    outs: [{ name: "tick", type: "json", about: "{ n, at }, or the input, at each tick" }],
    params: [{ name: "every", label: "Every", kind: "duration", default: 60, min: TIMER_MIN_S, max: 86_400, hint: `seconds between ticks (at least ${TIMER_MIN_S})` }],
    reset: "Reset",
    evaluate(c) {
      const m = c.memory as { n?: number; next?: number };
      if (m.next !== undefined && c.now < m.next) return { why: `next tick at ${clockS(m.next)}`, wake: m.next };
      const n = (m.n ?? 0) + 1;
      // from now, never from the tick it missed: a server that was down doesn't fire a backlog
      const next = c.now + Math.max(TIMER_MIN_S, num(c.params.every, 60)) * 1000;
      const value = c.wired.has("in") && c.in.in !== undefined ? c.in.in : { n, at: stamp(c.now) };
      return { out: { tick: value }, memory: { n, next }, why: `tick ${n} at ${clockS(c.now)}; the next at ${clockS(next)}`, wake: next };
    },
  },
  collect: {
    label: "Collect",
    glyph: "≡",
    family: "arrival",
    about: `Keeps each arrival in a list, newest last, up to ${COLLECT_MAX}; Clear empties it.`,
    ins: [IN],
    outs: [{ name: "out", type: "json", about: "the list so far" }],
    params: [],
    reset: "Clear",
    evaluate(c) {
      const m = c.memory as { items?: unknown[]; at?: number };
      const items = m.items ?? [];
      const v = c.in.in;
      if (c.arrived.has("in") && v !== undefined) {
        const next = [...items, v].slice(-COLLECT_MAX);
        return { out: { out: next }, memory: { items: next, at: c.now }, why: `${named(c.from.in)} arrived: ${plural(next.length, "item")} collected${next.length === COLLECT_MAX ? ` (the most it keeps; the oldest went)` : ""}` };
      }
      if (!items.length) return v === undefined ? waiting(c) : { why: "waiting for the first change" };
      return { why: `${plural(items.length, "item")} collected; nothing new since ${clockOf(m.at ?? c.now)}` };
    },
  },
  merge: {
    label: "Merge",
    glyph: "⋈",
    family: "transform",
    about: "Takes several wires: passes on the latest to change, or joins their lists in the order they were wired.",
    ins: [{ name: "in", type: "json", about: "any number of wires", many: true }],
    outs: [OUT],
    params: [{ name: "mode", label: "Mode", kind: "choice", default: "latest", choices: ["latest", "join"], hint: "latest: the input that changed last · join: every list, one after another" }],
    evaluate(c) {
      const ins = (c.in.in as NodeInput[] | undefined) ?? [];
      const have = ins.filter((i) => i.value !== undefined);
      if (!have.length) return waiting(c);
      if (str(c.params.mode) === "join") {
        const rows: FlowRecord[] = have.flatMap((i) => toRecords(i.value));
        return { out: { out: rows }, why: `${plural(rows.length, "row")} joined from ${plural(have.length, "input")}` };
      }
      const fresh = have.filter((i) => i.arrived);
      const latest = fresh[fresh.length - 1];
      if (!latest) return { why: `nothing new on ${plural(ins.length, "wire")}` };
      return { out: { out: latest.value }, why: `the latest is from ${named(latest.from)}: ${sizeOf(latest.value)}` };
    },
  },
  count: {
    label: "Count",
    glyph: "#",
    family: "either",
    about: "Counts the rows in what arrives, or how many times something has arrived.",
    ins: [IN],
    outs: [{ name: "out", type: "number", about: "the count" }],
    params: [{ name: "of", label: "Of", kind: "choice", default: "rows", choices: ["rows", "arrivals"], hint: "rows: in what's there now · arrivals: changes so far" }],
    reset: "Reset",
    evaluate(c) {
      const v = c.in.in;
      if (str(c.params.of) === "arrivals") {
        const m = c.memory as { n?: number; at?: number };
        if (c.arrived.has("in") && v !== undefined) {
          const n = (m.n ?? 0) + 1;
          return { out: { out: n }, memory: { n, at: c.now }, why: `${named(c.from.in)} arrived: ${plural(n, "arrival")} so far` };
        }
        return m.n ? { why: `${plural(m.n, "arrival")}; the last at ${clockOf(m.at ?? c.now)}` } : v === undefined ? waiting(c) : { why: "waiting for the first change" };
      }
      if (v === undefined) return waiting(c);
      const n = toRecords(v).length;
      return { out: { out: n }, why: `${plural(n, "row")} in ${named(c.from.in)}` };
    },
  },
  pick: {
    label: "Pick",
    glyph: "⌖",
    family: "transform",
    about: "Takes one part of what arrives by its path, as a formula reads a port: lines.qty, rows.0.name.",
    ins: [IN],
    outs: [OUT],
    params: [{ name: "path", label: "Path", kind: "text", default: "", hint: "fields joined by dots; a step into a list is taken for every item" }],
    evaluate(c) {
      const v = c.in.in;
      if (v === undefined) return waiting(c);
      const path = str(c.params.path);
      if (!path) return { out: { out: v }, why: "no path yet: it passes the whole value" };
      const got = walk(v, path.split(".").map((s) => s.trim()).filter(Boolean));
      if (got === undefined) return { out: { out: undefined }, why: `nothing at \`${path}\` in ${named(c.from.in)}` };
      return { out: { out: got }, why: `\`${path}\` is ${sizeOf(got)}` };
    },
  },
  template: {
    label: "Template",
    glyph: "❝",
    family: "transform",
    about: "Writes a line of text for each record, from its fields: {name} is {status}.",
    ins: [IN],
    outs: [{ name: "out", type: "text", about: "one line per record" }],
    params: [{ name: "text", label: "Text", kind: "text", default: "{value}", hint: "words with fields in braces: {name} is {status}" }],
    evaluate(c) {
      const v = c.in.in;
      if (v === undefined) return waiting(c);
      const text = String(c.params.text ?? "");
      const recs = toRecords(v);
      const show = (x: unknown) => (x === undefined || x === null ? "" : typeof x === "object" ? JSON.stringify(x) : String(x));
      const lines = recs.slice(0, NODE_OUT_MAX_RECORDS).map((r) => text.replace(/\{([^{}]+)\}/g, (_, k: string) => show(field(r, k.trim()))));
      return { out: { out: lines.join("\n") }, why: `${plural(lines.length, "line")} from ${plural(recs.length, "record")}` };
    },
  },
};

export const isNodeOp = (op: unknown): op is NodeOp => typeof op === "string" && Object.prototype.hasOwnProperty.call(NODE_OPS, op);

/** a node's params as its op takes them: defaults filled, numbers held to their bounds, a choice one of its own */
export function nodeParams(op: NodeOp, raw: Record<string, unknown> | undefined): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const p of NODE_OPS[op].params) {
    const v = raw?.[p.name];
    if (p.kind === "number" || p.kind === "duration") {
      const n = Number(v);
      out[p.name] = Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, Number.isFinite(n) && v !== "" && v !== null && v !== undefined ? n : Number(p.default)));
    } else if (p.kind === "choice") out[p.name] = p.choices?.includes(String(v)) ? String(v) : String(p.default);
    else out[p.name] = v === undefined || v === null ? String(p.default) : String(v).slice(0, 2000);
  }
  return out;
}

/** a node's ports: from its op, each port's id its name (so a wire names `in`, `then`, `tick`) */
export function nodePorts(op: NodeOp): Array<{ id: string; name: string; dir: "in" | "out"; type: string }> {
  const s = NODE_OPS[op];
  return [...s.ins.map((p) => ({ id: p.name, name: p.name, dir: "in" as const, type: p.type })), ...s.outs.map((p) => ({ id: p.name, name: p.name, dir: "out" as const, type: p.type }))];
}

/** the op table as an agent reads it (describe_nodes): made from NODE_OPS, so it can't drift */
export function describeNodeOps() {
  return NODE_OP_LIST.map((op) => {
    const s = NODE_OPS[op];
    return {
      op,
      label: s.label,
      family: s.family,
      about: s.about,
      ins: s.ins.map((p) => ({ port: p.name, type: p.type, about: p.about, ...(p.many ? { many: true } : {}) })),
      outs: s.outs.map((p) => ({ port: p.name, type: p.type, about: p.about })),
      params: s.params.map((p) => ({ name: p.name, kind: p.kind, default: p.default, ...(p.min !== undefined ? { min: p.min } : {}), ...(p.max !== undefined ? { max: p.max } : {}), ...(p.choices ? { choices: p.choices } : {}), hint: p.hint })),
      ...(s.reset ? { reset: s.reset } : {}),
    };
  });
}
