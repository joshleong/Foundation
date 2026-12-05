/**
 * Logic nodes on the one tool surface (tools.ts spreads these into TOOLS, so every door has them and runTool's
 * request_id replay, viewer refusal and audit row apply as to any tool). Wiring a node stays `connect` and
 * `disconnect`. The op table agents read is made from NODE_OPS (describe_nodes), so it can't drift from what runs.
 */

import { z } from "zod";
import { boardMaps, describeNodeOps, NODE_H, NODE_OP_LIST, NODE_OPS, NODE_W, nodeParams, nodePorts, type NodeDoc, type PanelDoc, type PanelKind, type Port } from "@foundation/protocol";
import { editBoard } from "./boards.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

const paramsSchema = z.record(z.union([z.string(), z.number()])).describe("the op's params by name (describe_nodes lists them); left out: its defaults");

interface Helpers {
  addPanel(ctx: ToolCtx, p: { section?: string; panel: PanelKind; name: string; ports?: Array<Omit<Port, "id"> & { id?: string }>; w?: number; h?: number; logic?: NodeDoc }): PanelDoc;
  touch(ctx: ToolCtx, objectId: string | undefined, text: string): void;
}

export function nodeTools({ addPanel, touch }: Helpers): BoardTool[] {
  return [
    {
      name: "describe_nodes",
      description:
        "The logic nodes you can put on the grid's wires, as a table: each op's name, what it does, its family (a transform computes from what its inputs hold now; an arrival op reacts when an input's value changes), its in and out ports and its params with their defaults. Read it before add_node.",
      schema: z.object({}),
      run: () => ({
        ops: describeNodeOps(),
        how: "add_node puts one in a section; connect wires it (from_port and to_port name a node's ports: in, out, then, else, tick…). A note's end is its text, a table's its rows, a section's `collect` (each change a note card there, up to 50). The server runs the nodes; read_card shows a node's out values and its state (status, why, fired).",
      }),
    },
    {
      name: "add_node",
      description: `Add a logic node to a section: one of ${NODE_OP_LIST.join(", ")} (describe_nodes says what each does and its params). It does nothing until it's wired with connect.`,
      schema: z.object({ section: z.string().optional(), op: z.enum(NODE_OP_LIST as [string, ...string[]]), params: paramsSchema.optional(), name: z.string().max(80).optional(), request_id: z.string().optional() }),
      write: true,
      run: (ctx: ToolCtx, i: { section?: string; op: string; params?: Record<string, string | number>; name?: string }) => {
        const op = i.op as NodeDoc["op"];
        const ports = nodePorts(op);
        // a node's port ids are its port names, so a wire names `in` or `then`
        const card = addPanel(ctx, { section: i.section, panel: "node", name: i.name?.trim() || NODE_OPS[op].label, ports, w: NODE_W, h: NODE_H, logic: { op, params: nodeParams(op, i.params) } });
        touch(ctx, card.id, `added a ${NODE_OPS[op].label.toLowerCase()} node`);
        return { id: card.id, op, params: nodeParams(op, i.params), ports: ports.map((p) => `${p.dir} ${p.name}`) };
      },
    },
    {
      name: "set_node",
      description: "Change a logic node: its params (merged over what it has; numbers are held to their bounds, a timer to at least 10 s), pause or resume it (paused: it passes nothing), or reset: true to empty its memory (collect's list, a count, a timer's ticks). An ordinary change: a person's ⌘Z takes it back.",
      schema: z.object({ card: z.string(), params: paramsSchema.optional(), paused: z.boolean().optional(), reset: z.boolean().optional(), request_id: z.string().optional() }),
      write: true,
      run: (ctx: ToolCtx, i: { card: string; params?: Record<string, string | number>; paused?: boolean; reset?: boolean }) => {
        const out = editBoard(ctx.boardId, "agent", (doc) => {
          const m = boardMaps(doc);
          const o = m.objects.get(i.card);
          if (o?.kind !== "panel" || o.panel !== "node" || !o.logic) throw new HttpError(404, `no node ${i.card} on this board`);
          const logic: NodeDoc = {
            ...o.logic,
            params: nodeParams(o.logic.op, { ...o.logic.params, ...(i.params ?? {}) }),
            ...(i.paused !== undefined ? { paused: i.paused } : {}),
            ...(i.reset ? { reset: Date.now() } : {}),
          };
          if (!logic.paused) delete logic.paused;
          m.objects.set(o.id, { ...o, logic });
          return { id: o.id, name: o.name, logic };
        });
        touch(ctx, out.id, `set the node “${out.name}”`);
        return { id: out.id, ...out.logic };
      },
    },
  ] as unknown as BoardTool[];
}
