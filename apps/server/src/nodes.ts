/**
 * Logic nodes on the server (2026-12-05; the op table is packages/protocol/src/nodes.ts, the architecture
 * docs/flows.md "Logic nodes").
 *
 * flows.ts `fill` calls `runNodes` inside its own transaction, before the tables: every node on the board is
 * evaluated once, in the order its wires make (a node after the nodes that feed it), so a chain of any length
 * settles in one pass. What a node gives goes on its `outputs` only when it differs, so a table, an app, a
 * machine or a formula downstream takes it as it takes any card's output. A wire from a node to a note writes the
 * note; a wire to a section makes each change a note card there.
 *
 *   - A node's state (status, why, fired) is in the board's `flows` map, which only the server writes.
 *   - Its memory (collect's list, a count, the inputs' last signatures, the timer's next tick) is not on the board:
 *     it is here, in SQLite (`node_memory`), by board and card, so it is kept over a restart and no socket reads or
 *     writes it. Read back on restart, a timer goes on from its stored next tick and fires one tick if that has
 *     passed, never the ticks it missed. Taking the card off forgets it.
 *   - Nodes that feed each other in a loop are not evaluated; each says so. A pass evaluates at most
 *     NODE_PASS_MAX nodes and spends at most NODE_PASS_MS; past that the rest say so, and nothing spins.
 *   - Nothing here calls a model or the network: the ops are pure, and a node reads only the board.
 */

import type * as Y from "yjs";
import {
  arrivalSig,
  boardMaps,
  isNodeOp,
  nodeParams,
  NODE_OPS,
  overBudget,
  putNote,
  sameValue,
  SECTION_COLLECT_MAX,
  SECTION_COLLECT_PORT,
  uid,
  type LinkDoc,
  type NodeCtx,
  type NodeInput,
  type NodeMemory,
  type NodeState,
  type NoteDoc,
  type PanelDoc,
} from "@foundation/protocol";
import { run, one } from "./db.ts";
import { deliver, sourceValue } from "./machineio.ts";

/** the most nodes one pass evaluates, and the longest it may take */
export const NODE_PASS_MAX = 500;
export const NODE_PASS_MS = 250;

run(`create table if not exists node_memory (
  board_id text not null, card_id text not null, op text not null, memory text not null, seen text not null,
  reset integer, at integer not null, primary key (board_id, card_id))`);

interface Kept {
  op: string;
  memory: NodeMemory;
  /** each input's last signature (arrivalSig), by port, or `port#link` for a many-wire input */
  seen: Record<string, string>;
  reset?: number;
}

const cache = new Map<string, Kept>();
const keyOf = (board: string, card: string) => `${board}\u0000${card}`;

function load(board: string, card: string, op: string): Kept {
  const k = keyOf(board, card);
  const hit = cache.get(k);
  if (hit && hit.op === op) return hit;
  const row = one<{ op: string; memory: string; seen: string; reset: number | null }>("select op, memory, seen, reset from node_memory where board_id = ? and card_id = ?", board, card);
  // an op changed on the card starts from nothing: a timer's ticks mean nothing to a collect
  const kept: Kept = row && row.op === op ? { op, memory: JSON.parse(row.memory) as NodeMemory, seen: JSON.parse(row.seen) as Record<string, string>, ...(row.reset !== null ? { reset: row.reset } : {}) } : { op, memory: {}, seen: {} };
  cache.set(k, kept);
  return kept;
}

function save(board: string, card: string, kept: Kept, now: number) {
  cache.set(keyOf(board, card), kept);
  run(
    "insert into node_memory (board_id, card_id, op, memory, seen, reset, at) values (?, ?, ?, ?, ?, ?, ?) on conflict(board_id, card_id) do update set op = excluded.op, memory = excluded.memory, seen = excluded.seen, reset = excluded.reset, at = excluded.at",
    board,
    card,
    kept.op,
    JSON.stringify(kept.memory),
    JSON.stringify(kept.seen),
    kept.reset ?? null,
    now,
  );
}

/** a node card left the board: its memory goes with it */
export function forgetNode(board: string, card: string) {
  cache.delete(keyOf(board, card));
  run("delete from node_memory where board_id = ? and card_id = ?", board, card);
}

/** what the server kept for a node (tests) */
export function nodeMemoryOf(board: string, card: string): NodeMemory | undefined {
  const row = one<{ memory: string }>("select memory from node_memory where board_id = ? and card_id = ?", board, card);
  return row ? (JSON.parse(row.memory) as NodeMemory) : undefined;
}

/** drop what's held in process, as a restart does (tests) */
export function dropNodeCache() {
  cache.clear();
}

export const isNode = (o: unknown): o is PanelDoc & { logic: NonNullable<PanelDoc["logic"]> } => {
  const p = o as PanelDoc | undefined;
  return p?.kind === "panel" && p.panel === "node" && typeof p.logic === "object" && p.logic !== null;
};

function setState(doc: Y.Doc, id: string, next: NodeState) {
  const m = boardMaps(doc).flows;
  const was = m.get(id);
  if (was && was.status === next.status && was.why === next.why && was.fired === next.fired) return;
  m.set(id, next);
}

const nameOf = (doc: Y.Doc, id: string) => {
  const m = boardMaps(doc);
  return (m.objects.get(id) as { name?: string } | undefined)?.name ?? m.sections.get(id)?.name ?? "a card";
};

/** wires sorted by when they were made (a link id starts with its time) */
const byMade = (a: LinkDoc, b: LinkDoc) => a.id.localeCompare(b.id);

const asText = (v: unknown) => (typeof v === "string" ? v : "```json\n" + JSON.stringify(v, null, 2) + "\n```");

/**
 * Evaluate every node on a board once, in wire order. Call inside a transaction of the flows' own origin.
 * Returns how many nodes' outputs changed, the soonest time one asked to be evaluated again, and whether a node
 * reads a table (a table refilled after the nodes is read by them on the next pass).
 */
export function runNodes(doc: Y.Doc, boardId: string, now: number): { wrote: number; wake?: number } {
  const m = boardMaps(doc);
  const nodes = [...m.objects.values()].filter(isNode).sort((a, b) => a.bornAt - b.bornAt || a.id.localeCompare(b.id));
  if (!nodes.length) return { wrote: 0 };
  const links = [...m.links.values()].sort(byMade);
  const ids = new Set(nodes.map((n) => n.id));

  // the order: a node after every node that feeds it (Kahn), straight or through a note it writes (so the node
  // reading that note sees its new words in the same pass); what is left over is in a loop or after one
  const feeds = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set<string>()]));
  const into = new Map<string, string[]>(); // note id → the nodes that write it
  for (const l of links) if (ids.has(l.from.panel) && m.objects.get(l.to.panel)?.kind === "note") into.set(l.to.panel, [...(into.get(l.to.panel) ?? []), l.from.panel]);
  for (const l of links) {
    if (!ids.has(l.to.panel)) continue;
    if (ids.has(l.from.panel)) feeds.get(l.to.panel)!.add(l.from.panel);
    for (const w of into.get(l.from.panel) ?? []) feeds.get(l.to.panel)!.add(w);
  }
  const fed = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set<string>()]));
  for (const [to, froms] of feeds) for (const f of froms) fed.get(f)!.add(to);
  const order: string[] = [];
  const left = new Map([...feeds].map(([id, s]) => [id, new Set(s)]));
  let ready = nodes.filter((n) => !left.get(n.id)!.size).map((n) => n.id);
  while (ready.length) {
    const id = ready.shift()!;
    order.push(id);
    left.delete(id);
    const next: string[] = [];
    for (const [other, s] of left) if (s.delete(id) && !s.size) next.push(other);
    ready = [...ready, ...next];
  }
  // a node is in a loop when it can reach itself; one only downstream of a loop waits
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean => {
    for (const next of fed.get(from) ?? []) {
      if (!left.has(next) || seen.has(next)) continue;
      if (next === to) return true;
      seen.add(next);
      if (reaches(next, to, seen)) return true;
    }
    return false;
  };
  for (const id of left.keys()) {
    const prev = m.flows.get(id);
    const fired = prev?.fired ?? 0;
    if (reaches(id, id)) setState(doc, id, { status: "error", why: "these nodes feed each other in a loop: take one wire off to run them", fired, at: now });
    else setState(doc, id, { status: "held", why: "waiting on nodes upstream that feed each other in a loop", fired, at: now });
  }

  let wrote = 0;
  let wake: number | undefined;
  const started = performance.now();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (let i = 0; i < order.length; i++) {
    const card = (m.objects.get(order[i]) as PanelDoc | undefined) ?? byId.get(order[i])!;
    if (!isNode(card)) continue;
    const prev = m.flows.get(card.id);
    const fired = prev?.fired ?? 0;
    if (i >= NODE_PASS_MAX || performance.now() - started > NODE_PASS_MS) {
      setState(doc, card.id, { status: "error", why: `this grid has more nodes than one pass runs (${NODE_PASS_MAX}, or ${NODE_PASS_MS} ms): it wasn't evaluated`, fired, at: now });
      continue;
    }
    const logic = card.logic;
    if (!isNodeOp(logic.op)) {
      setState(doc, card.id, { status: "error", why: `“${String(logic.op)}” isn't a node: ${Object.keys(NODE_OPS).join(", ")}`, fired, at: now });
      continue;
    }
    if (logic.paused) {
      setState(doc, card.id, { status: "paused", why: "paused: nothing passes", fired, at: now });
      continue;
    }
    const spec = NODE_OPS[logic.op];
    const outWires = links.filter((l) => l.from.panel === card.id);
    if (logic.op === "timer" && !outWires.length) {
      setState(doc, card.id, { status: "idle", why: "wired to nothing, so it doesn't tick", fired, at: now });
      continue;
    }

    const kept = load(boardId, card.id, logic.op);
    let memory = kept.memory;
    let changedMemory = false;
    if ((logic.reset ?? undefined) !== kept.reset) {
      memory = {};
      changedMemory = true;
    }
    // what arrives: each input's newest wire (a many-wire input: every wire, in the order they were made)
    const seen: Record<string, string> = {};
    const ctx: NodeCtx = { params: nodeParams(logic.op, logic.params), in: {}, wired: new Set(), arrived: new Set(), from: {}, memory, now };
    for (const p of spec.ins) {
      const into = links.filter((l) => l.to.panel === card.id && l.to.port === p.name);
      if (!into.length) continue;
      ctx.wired.add(p.name);
      if (p.many) {
        const list: NodeInput[] = into.map((l) => {
          const value = sourceValue(doc, l.from);
          const k = `${p.name}#${l.id}`;
          seen[k] = arrivalSig(value);
          return { from: nameOf(doc, l.from.panel), value, arrived: value !== undefined && seen[k] !== kept.seen[k] };
        });
        ctx.in[p.name] = list;
        if (list.some((x) => x.arrived)) ctx.arrived.add(p.name);
        ctx.from[p.name] = list.map((x) => x.from).join(", ");
        continue;
      }
      const w = into[into.length - 1];
      const value = sourceValue(doc, w.from);
      seen[p.name] = arrivalSig(value);
      ctx.in[p.name] = value;
      ctx.from[p.name] = nameOf(doc, w.from.panel);
      if (value !== undefined && seen[p.name] !== kept.seen[p.name]) ctx.arrived.add(p.name);
    }

    const res = spec.evaluate(ctx);
    if (res.wake !== undefined) wake = wake === undefined ? res.wake : Math.min(wake, res.wake);
    const nextMemory = res.memory ?? memory;
    if (changedMemory || res.memory || !sameValue(seen, kept.seen)) save(boardId, card.id, { op: logic.op, memory: nextMemory, seen, ...(logic.reset !== undefined ? { reset: logic.reset } : {}) }, now);

    if (res.status === "error") {
      setState(doc, card.id, { status: "error", why: res.why, fired, at: now });
      continue;
    }
    if (res.status === "idle") {
      setState(doc, card.id, { status: "idle", why: res.why, fired, at: now });
      continue;
    }
    // what changed on its out ports, under each port's budget
    const outputs = { ...(card.outputs ?? {}) };
    const changed: string[] = [];
    let over: string | null = null;
    for (const [port, value] of Object.entries(res.out ?? {})) {
      if (!spec.outs.some((p) => p.name === port)) continue;
      over = overBudget(value);
      if (over) break;
      if (value === undefined) {
        if (port in outputs) {
          delete outputs[port];
          changed.push(port);
        }
      } else if (!sameValue(outputs[port], value)) {
        outputs[port] = value;
        changed.push(port);
      }
    }
    if (over) {
      setState(doc, card.id, { status: "error", why: `too much to pass on: ${over}`, fired, at: now });
      continue;
    }
    let why = res.why;
    // a section it collects into that is full says so, for as long as it is
    const inSection = (sec: string) => [...m.objects.values()].filter((o) => o.sectionId === sec).length;
    const fullOf = () => outWires.find((l) => l.to.port === SECTION_COLLECT_PORT && m.sections.has(l.to.panel) && inSection(l.to.panel) >= SECTION_COLLECT_MAX);
    if (changed.length) {
      m.objects.set(card.id, { ...card, outputs });
      wrote++;
      // a note at the other end is written; a section takes each change as a card
      for (const l of outWires) {
        if (!changed.includes(l.from.port) || outputs[l.from.port] === undefined) continue;
        const value = outputs[l.from.port];
        const to = m.objects.get(l.to.panel);
        if (to?.kind === "note") deliver(doc, l.to, typeof value === "number" || typeof value === "boolean" ? String(value) : value);
        else if (!to && l.to.port === SECTION_COLLECT_PORT && m.sections.has(l.to.panel) && inSection(l.to.panel) < SECTION_COLLECT_MAX) {
          const n: NoteDoc & { text: string } = { id: uid("note"), kind: "note", sectionId: l.to.panel, name: `${card.name} · ${fired + 1}`, x: 0, y: 0, float: false, bornAt: now, w: 320, h: 180, text: asText(value), createdBy: card.name };
          putNote(doc, n);
        }
      }
    }
    const full = fullOf();
    if (full) {
      const held = inSection(full.to.panel);
      why = `${nameOf(doc, full.to.panel)} is full: ${Math.min(held, SECTION_COLLECT_MAX)} of ${SECTION_COLLECT_MAX}. Nothing was taken off it`;
    }
    setState(doc, card.id, { status: full ? "held" : res.out ? "ok" : "held", why, fired: fired + (changed.length ? 1 : 0), at: now });
  }
  return { wrote, wake };
}
