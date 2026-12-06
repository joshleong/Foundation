/**
 * The design page's logic nodes (2026-12-05): all ten ops, each as it fired, as it holds and in error, drawn by
 * the same NodeFace the grid uses (panels/NodeView.tsx) at 260 and 400 px. The words are the kind the server says.
 */

import { NODE_OP_LIST, nodeParams, type NodeOp, type NodeState } from "@foundation/protocol";
import { NodeFace } from "../panels/NodeView";

const SAID: Record<NodeOp, { params?: Record<string, string | number>; ok: string; held: string; error: string }> = {
  split: { ok: "4 rows from “Shift notes”", held: "waiting for “Shift notes”: nothing on it yet", error: "split takes text, and “Parts” gives 14 rows" },
  watch: { ok: "“Shift notes” changed: 3 lines → 4", held: "“Shift notes” changed: 3 lines → 4 at 12:03; unchanged since", error: "too much to pass on: 300 KB is more than a port carries (256 KB)" },
  filter: { params: { where: "status = open" }, ok: "2 of 14 rows pass `status = open`", held: "waiting for “Orders”: nothing on it yet", error: "\"status\" isn't a filter: write it as column = value" },
  gate: { params: { if: "qty > 3" }, ok: "`qty > 3` holds: it goes out of then", held: "waiting for “Stock”: nothing on it yet", error: "\"qty >\" isn't a filter: write it as column = value" },
  timer: { params: { every: 60 }, ok: "tick 12 at 12:04:10; the next at 12:05:10", held: "next tick at 12:05:10", error: "this grid has more nodes than one pass runs (500)" },
  collect: { ok: "“Watch” arrived: 7 items collected", held: "7 items collected; nothing new since 12:03", error: "too much to pass on: 300 KB is more than a port carries (256 KB)" },
  merge: { params: { mode: "join" }, ok: "18 rows joined from 2 inputs", held: "nothing new on 2 wires", error: "these nodes feed each other in a loop: take one wire off to run them" },
  count: { params: { of: "arrivals" }, ok: "“Timer” arrived: 12 arrivals so far", held: "12 arrivals; the last at 12:04", error: "these nodes feed each other in a loop: take one wire off to run them" },
  pick: { params: { path: "lines.qty" }, ok: "`lines.qty` is 4 rows", held: "waiting for “BomForm”: nothing on it yet", error: "too much to pass on: 412 records is more than a port carries (200)" },
  template: { params: { text: "{name} is {status}" }, ok: "3 lines from 3 records", held: "nothing is wired in", error: "too much to pass on: 300 KB is more than a port carries (256 KB)" },
};

const STATES = ["ok", "held", "error"] as const;

function Grid({ width }: { width: number }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-4)" }}>
      {NODE_OP_LIST.flatMap((op) =>
        STATES.map((s) => {
          const state: NodeState = { status: s, why: SAID[op][s], fired: s === "ok" ? 12 : s === "held" ? 7 : 0, at: 0 };
          return (
            <div key={`${op}-${s}`} data-design-node={`${op}-${s}`} style={{ width, height: 104, background: "var(--color-raise)", borderRadius: "var(--radius-card)", boxShadow: "var(--shadow-sheet)" }}>
              <NodeFace logic={{ op, params: nodeParams(op, SAID[op].params) }} state={state} onLogic={() => {}} />
            </div>
          );
        }),
      )}
    </div>
  );
}

export function NodeSpecimens() {
  return (
    <div data-design-nodes style={{ display: "grid", gap: "var(--space-6)" }}>
      <Grid width={260} />
      <Grid width={400} />
    </div>
  );
}
