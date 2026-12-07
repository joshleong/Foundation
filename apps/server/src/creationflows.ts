/**
 * Creation's flows as lists (2026-12-07; docs/creation-flows.md, step 2).
 *
 * Creation's Hub is asked for the Boards of its projects that are not private (`GET /v1/boards`). What it
 * answers is another program's output: it is read here once, into two lists of plain records, and nothing
 * else of it goes further. The connector puts the lists in its `detail`, so they are outlets like BomForm's
 * (outlets.ts): "Flows" is the main list and "Latest results" the second.
 *
 * A file never comes with it. A result is an Archive item's name, kind and id; the item stays in Creation.
 *
 * Pure: no I/O, so the test reads an answer the same way the server does.
 */

import type { FlowRecord } from "@foundation/protocol";

/** the most Boards read from one answer */
export const CREATION_MAX_FLOWS = 200;
/** the most results read from one Board, and from one answer */
export const CREATION_MAX_RESULTS_PER_FLOW = 20;
export const CREATION_MAX_RESULTS = 500;
/** the longest answer read (characters); a longer one is refused whole */
export const CREATION_MAX_ANSWER = 1024 * 1024;
/** the longest text kept from one field */
const FIELD_MAX = 200;

/** the kinds a Board's wire carries (Creation's `DataKind`); anything else is said as "other" */
const KINDS = new Set(["text", "number", "image", "video", "model3d", "document", "structure"]);

export interface CreationFlows {
  /** one record per Board: project, nodes, wires, lastRun, state */
  flows: FlowRecord[];
  /** one record per result, newest first: project, name, kind, at, id */
  latestResults: FlowRecord[];
  /** Boards the answer held that were left out, and why, in words (empty: none) */
  left: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, FIELD_MAX) : "");
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** a time as the Hub may give it (ms since 1970, or ISO text) → ISO text, or "" when it is neither */
function when(v: unknown): string {
  const ms = typeof v === "number" ? v : typeof v === "string" ? Date.parse(v) : NaN;
  // 0, a count of seconds and other small numbers are not a time a Board ran
  if (!Number.isFinite(ms) || ms < Date.UTC(2020, 0, 1)) return "";
  return new Date(ms).toISOString();
}

/**
 * Read the Hub's answer. Throws when it is not `{ boards: [...] }` at all, so the connector can say the Hub
 * answered something else. A Board that is marked private, has no project name or is past the bound is left
 * out and counted in `left`; the rest are kept.
 */
export function readCreationFlows(answer: unknown): CreationFlows {
  if (!isObject(answer) || !Array.isArray(answer.boards)) throw new Error("the Hub's list of flows isn't one this Foundation can read");
  const flows: FlowRecord[] = [];
  const results: Array<FlowRecord & { at: string }> = [];
  let privates = 0;
  let unnamed = 0;
  for (const b of answer.boards.slice(0, CREATION_MAX_FLOWS)) {
    if (!isObject(b)) {
      unnamed++;
      continue;
    }
    // Creation leaves private projects out itself. One that arrives anyway is dropped here, name unread.
    if (b.private === true) {
      privates++;
      continue;
    }
    const project = text(b.project);
    if (!project) {
      unnamed++;
      continue;
    }
    const run = isObject(b.lastRun) ? b.lastRun : {};
    flows.push({ project, nodes: count(b.nodes), wires: count(b.wires), lastRun: when(run.at), state: text(run.state) || "not run" });
    const made = Array.isArray(b.results) ? b.results.slice(0, CREATION_MAX_RESULTS_PER_FLOW) : [];
    for (const r of made) {
      if (!isObject(r)) continue;
      const name = text(r.name);
      if (!name) continue;
      const kind = text(r.kind);
      results.push({ project, name, kind: KINDS.has(kind) ? kind : "other", at: when(r.at), id: text(r.id) });
    }
  }
  results.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const left: string[] = [];
  if (answer.boards.length > CREATION_MAX_FLOWS) left.push(`${answer.boards.length - CREATION_MAX_FLOWS} past the first ${CREATION_MAX_FLOWS}`);
  if (privates) left.push(`${privates} marked private`);
  if (unnamed) left.push(`${unnamed} with no project name`);
  return { flows, latestResults: results.slice(0, CREATION_MAX_RESULTS), left };
}
