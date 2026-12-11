/**
 * Adding a logic node (2026-12-05; the op table is packages/protocol/src/nodes.ts): one way in for the section's
 * menu and ⌘K. A person's own add, an ordinary board change; the server runs it once it's wired.
 */

import { NODE_OP_LIST, NODE_OPS, nodeParams, nodePorts, type NodeOp } from "@foundation/protocol";
import { addPanel, type PanelMeta } from "../state/store";
import type { MenuItem } from "../components/menuLayout";

export function addNode(sectionId: string, op: NodeOp, at: Partial<Pick<PanelMeta, "float" | "x" | "y">> = {}): PanelMeta {
  return addPanel(sectionId, { panel: "node", name: NODE_OPS[op].label, ports: nodePorts(op), logic: { op, params: nodeParams(op, {}) }, ...at });
}

/** the section menu's Logic column: each op, its about on roll-over */
export function logicMenuItems(sectionId: string, at: (w: number, h: number) => Partial<Pick<PanelMeta, "float" | "x" | "y">>): MenuItem[] {
  return [{ heading: "Logic: nodes on the wires", group: "logic" }, ...NODE_OP_LIST.map((op): MenuItem => ({ icon: NODE_OPS[op].glyph, label: NODE_OPS[op].label, hint: NODE_OPS[op].about, group: "logic", action: () => addNode(sectionId, op, at(220, 112)) }))];
}
