/**
 * Vision's design tools as cards (2026-12-05, Josh: "being able to call on them in primitive nodes of themselves,
 * like woodform to build cabinets and produce CAM for the CNC, the Shapeform in outlining a surfboard project, and
 * the PEO system as well … and connect back to the vision app for much more details"). The architecture is
 * docs/form-tools.md.
 *
 * One card kind (`panel: "tool"`). What a tool is (its params, its outputs, where Vision opens it) comes from
 * Vision's own runner (`tools/foundation-tool.ts --list`, read by the server); the card keeps only which tool it is
 * and the values a person set. A run is a person's press, on the server's computer; what came back is ordinary
 * port values (tables, a model, file lists) and archived files, so wires, lenses, logic nodes and CAD cards take
 * it unchanged. Pure: the server, the client and the tests read it the same way.
 */

import { field, toRecords } from "./flows.ts";

/** one of a tool's params, as Vision's runner lists it */
export interface ToolParamSpec {
  name: string;
  label: string;
  kind: "number" | "text" | "choice";
  unit?: string;
  default: string | number;
  min?: number;
  max?: number;
  choices?: Array<{ value: string; label: string }>;
}

export type ToolOutputType = "table" | "model" | "files" | "json";

/** one of a tool's outputs: an out port on its card */
export interface ToolOutputSpec {
  port: string;
  label: string;
  type: ToolOutputType;
}

/** a tool in the catalogue (`vision.foundation-tools/1`) */
export interface ToolSpec {
  id: string;
  name: string;
  /** a sentence a person reads */
  about: string;
  params: ToolParamSpec[];
  outputs: ToolOutputSpec[];
  /** the address that opens the tool's view in Vision */
  open: string;
}

/** what GET /api/tools/catalog answers: the tools, or none and why */
export interface ToolCatalog {
  tools: ToolSpec[];
  /** why there are none (Vision isn't on this server's computer, its runner failed) */
  reason?: string;
}

/** a tool card's own: which tool and the values a person (or an agent) set. An ordinary, undoable board change */
export interface ToolDoc {
  id: string;
  params: Record<string, string | number>;
  /** the agent that set it up (add_form_tool, set_form_tool), shown in violet: a person still presses Run */
  setUpBy?: string;
}

/** a file a run kept in the grid's files (archived, never deleted) */
export interface ToolRunFile {
  port: string;
  /** its path in the run's folder: "gcode-draft/sheet1-1-flat.nc" */
  name: string;
  fileId: string;
  /** its extension: nc, dxf, svg, stl, json … */
  kind: string;
  bytes: number;
}

/** what the server stores about a tool card's runs: the board's `toolRuns` map, written by the server alone */
export interface ToolRunState {
  status: "idle" | "running" | "ok" | "error";
  /** the tool's one sentence about the run, with its numbers */
  summary?: string;
  metrics?: Array<{ label: string; value: number | string; unit?: string }>;
  /** why the last run failed, in the tool's or the server's words */
  error?: string;
  /** when the run that made the outputs (or the one going now) started, who pressed it and how long it took */
  ranAt?: number;
  ranBy?: string;
  ms?: number;
  /** the hash of the asked params (toolParamsHash) the outputs on the card came from */
  paramsHash?: string;
  /** the values that came in on the `params` wire now (the server's reading of it); absent: nothing wired */
  wired?: Record<string, string | number>;
  files: ToolRunFile[];
}

/** what a person sees: the stored state, or `stale` when the outputs are for other values (derived, never stored) */
export type ToolStatus = ToolRunState["status"] | "stale";

/** the in port a wired record or one-row table sets the tool's params from */
export const TOOL_PARAMS_PORT = "params";
/** a tool card's size */
export const TOOL_W = 360;
export const TOOL_H = 420;

/** what a run may bring back (the server refuses a result past any of these, whole) */
export const TOOL_LIMITS = {
  rows: 500,
  cols: 26,
  files: 40,
  bytes: 64 * 1024 * 1024,
  /** a json output's content goes on its port up to this; past it, the port names the archived file */
  jsonBytes: 64 * 1024,
  /** one run's time on the server's computer */
  deadlineMs: 60_000,
  /** runs at once across the server */
  concurrent: 2,
} as const;

/** a tool card's ports: `params` in, one out per output, each port's id its name (so a wire names `cutList`) */
export function toolPorts(spec: Pick<ToolSpec, "outputs">): Array<{ id: string; name: string; dir: "in" | "out"; type: string }> {
  return [{ id: TOOL_PARAMS_PORT, name: TOOL_PARAMS_PORT, dir: "in", type: "json" }, ...spec.outputs.map((o) => ({ id: o.port, name: o.port, dir: "out" as const, type: o.type === "model" ? "cad" : o.type }))];
}

/**
 * Values as the tool takes them: only its own params, a number held to its bounds, a choice one of its own, text
 * cut to 200 characters. A value left out (or one that isn't a value of its kind) is the tool's to fill: Vision
 * fills it from the chosen preset, which is why defaults are not written in here.
 */
export function toolParams(spec: Pick<ToolSpec, "params">, raw: Record<string, unknown> | undefined): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const p of spec.params) {
    const v = raw?.[p.name];
    if (v === undefined || v === null || v === "") continue;
    if (p.kind === "number") {
      const n = typeof v === "number" ? v : Number(String(v).trim());
      if (!Number.isFinite(n)) continue;
      out[p.name] = Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, n));
    } else if (p.kind === "choice") {
      const s = String(v).trim();
      const c = p.choices?.find((x) => x.value === s || x.label.toLowerCase() === s.toLowerCase());
      if (c) out[p.name] = c.value;
    } else out[p.name] = String(v).slice(0, 200);
  }
  return out;
}

/**
 * The values a wire brings: a record, or the first row of a table (by a param's name or its label, as a lens reads
 * a column: ignoring case and spaces). Only the tool's own params; nothing when nothing usable arrived.
 */
export function wiredParams(spec: Pick<ToolSpec, "params">, value: unknown): Record<string, string | number> {
  const first = toRecords(value)[0];
  if (!first) return {};
  const raw: Record<string, unknown> = {};
  for (const p of spec.params) {
    const v = field(first, p.name) ?? field(first, p.label);
    if (typeof v === "string" || typeof v === "number") raw[p.name] = v;
  }
  return toolParams(spec, raw);
}

/** what a run asks for: the card's values, then the wire's over them (a wired field wins) */
export function askedParams(spec: Pick<ToolSpec, "params">, card: Record<string, unknown> | undefined, wired: Record<string, unknown> | undefined): Record<string, string | number> {
  return toolParams(spec, { ...(card ?? {}), ...(wired ?? {}) });
}

/** a short, order-free signature of asked params: the same values are the same hash */
export function toolParamsHash(params: Record<string, string | number>): string {
  const s = JSON.stringify(Object.keys(params).sort().map((k) => [k, params[k]]));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

/** what the card says it is: running, ok, error, idle, or stale when its outputs came from other values than it asks now */
export function toolStatus(state: ToolRunState | undefined, asked: Record<string, string | number>): ToolStatus {
  if (!state) return "idle";
  if (state.status === "ok" && state.paramsHash !== undefined && state.paramsHash !== toolParamsHash(asked)) return "stale";
  return state.status;
}

/** the catalogue as an agent reads it (describe_form_tools) */
export function describeToolCatalog(c: ToolCatalog) {
  return {
    tools: c.tools.map((t) => ({
      tool: t.id,
      name: t.name,
      about: t.about,
      params: t.params.map((p) => ({ name: p.name, label: p.label, kind: p.kind, default: p.default, ...(p.unit ? { unit: p.unit } : {}), ...(p.min !== undefined ? { min: p.min } : {}), ...(p.max !== undefined ? { max: p.max } : {}), ...(p.choices ? { choices: p.choices.map((x) => x.value) } : {}) })),
      outputs: t.outputs.map((o) => ({ port: o.port, label: o.label, type: o.type })),
      open: t.open,
    })),
    ...(c.reason ? { reason: c.reason } : {}),
  };
}
