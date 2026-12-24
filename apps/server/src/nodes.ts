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
 *   - Nodes that feed each other in a loop are not evaluated; each says so. A pass takes at most NODE_PASS_MAX
 *     nodes (the first made) and spends at most NODE_PASS_MS, its clock started before the graph is built; past
 *     that the rest say so, and nothing spins. Ordering and finding loops are linear and use no recursion.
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

let passMs = NODE_PASS_MS;
/** the time a pass may take (a test's own: a pause of a busy computer isn't a slow pass) */
export function setNodePassMs(ms: number | null) {
  passMs = ms ?? NODE_PASS_MS;
}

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

/** the wires out of a node into a note that have been written once (board|link): a new one is written at once */
const written = new Set<string>();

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

/**
 * The nodes that are in a loop: in a strongly connected component of more than one, or wired back into themselves
 * (Tarjan's algorithm, with a stack of its own instead of recursion, so a long chain or a ring of any length is linear
 * and can't overflow the call stack).
 */
function inLoops(ids: string[], next: (id: string) => string[]): string[] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const out: string[] = [];
  let n = 0;
  for (const root of ids) {
    if (index.has(root)) continue;
    const work: Array<{ id: string; edges: string[]; at: number }> = [];
    const enter = (id: string) => {
      index.set(id, n);
      low.set(id, n++);
      stack.push(id);
      onStack.add(id);
      work.push({ id, edges: next(id), at: 0 });
    };
    enter(root);
    while (work.length) {
      const f = work[work.length - 1];
      if (f.at < f.edges.length) {
        const w = f.edges[f.at++];
        if (!index.has(w)) enter(w);
        else if (onStack.has(w)) low.set(f.id, Math.min(low.get(f.id)!, index.get(w)!));
        continue;
      }
      work.pop();
      if (work.length) {
        const up = work[work.length - 1];
        low.set(up.id, Math.min(low.get(up.id)!, low.get(f.id)!));
      }
      if (low.get(f.id) !== index.get(f.id)) continue;
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== f.id);
      if (comp.length > 1 || f.edges.includes(f.id)) out.push(...comp);
    }
  }
  return out;
}

const asText = (v: unknown) => (typeof v === "string" ? v : "```json\n" + JSON.stringify(v, null, 2) + "\n```");

/**
 * Evaluate every node on a board once, in wire order. Call inside a transaction of the flows' own origin.
 * Returns how many nodes' outputs changed, the soonest time one asked to be evaluated again, and whether a node
 * reads a table (a table refilled after the nodes is read by them on the next pass).
 */
export function runNodes(doc: Y.Doc, boardId: string, now: number): { wrote: number; wake?: number } {
  // the pass's clock starts before anything is built, and the cap is taken before the graph is: the nodes past it
  // (by when they were made) are never ordered, only told
  const started = performance.now();
  const m = boardMaps(doc);
  const all: Array<PanelDoc & { logic: NonNullable<PanelDoc["logic"]> }> = [];
  for (const o of m.objects.values()) if (isNode(o)) all.push(o);
  if (!all.length) return { wrote: 0 };
  all.sort((a, b) => a.bornAt - b.bornAt || a.id.localeCompare(b.id));
  const capped = (id: string) => {
    const fired = m.flows.get(id)?.fired ?? 0;
    setState(doc, id, { status: "error", why: `this grid has more nodes than one pass runs (${NODE_PASS_MAX}, or ${NODE_PASS_MS} ms): it wasn't evaluated`, fired, at: now });
  };
  for (let i = NODE_PASS_MAX; i < all.length; i++) capped(all[i].id);
  const nodes = all.slice(0, NODE_PASS_MAX);
  const ids = new Set(nodes.map((n) => n.id));

  // the wires, each list in the order they were made, by the card at either end (built once: every look-up below is by key)
  const links = [...m.links.values()].sort(byMade);
  const fromCard = new Map<string, LinkDoc[]>();
  const toCard = new Map<string, LinkDoc[]>();
  for (const l of links) {
    (fromCard.get(l.from.panel) ?? fromCard.set(l.from.panel, []).get(l.from.panel)!).push(l);
    (toCard.get(l.to.panel) ?? toCard.set(l.to.panel, []).get(l.to.panel)!).push(l);
  }

  // the order: a node after every node that feeds it (Kahn), straight or through a note it writes (so the node
  // reading that note sees its new words in the same pass); what is left over is in a loop or after one
  const into = new Map<string, Set<string>>(); // note id → the nodes that write it
  for (const l of links) if (ids.has(l.from.panel) && m.objects.get(l.to.panel)?.kind === "note") (into.get(l.to.panel) ?? into.set(l.to.panel, new Set()).get(l.to.panel)!).add(l.from.panel);
  const fed = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set<string>()])); // node → the nodes it feeds
  const waits = new Map<string, number>(nodes.map((n) => [n.id, 0])); // node → how many nodes feed it, not yet ordered
  const edge = (from: string, to: string) => {
    if (fed.get(from)!.has(to)) return;
    fed.get(from)!.add(to);
    waits.set(to, waits.get(to)! + 1);
  };
  for (const l of links) {
    if (!ids.has(l.to.panel)) continue;
    if (ids.has(l.from.panel)) edge(l.from.panel, l.to.panel);
    for (const w of into.get(l.from.panel) ?? []) edge(w, l.to.panel);
  }
  const order: string[] = [];
  for (const n of nodes) if (!waits.get(n.id)) order.push(n.id);
  for (let i = 0; i < order.length; i++) {
    for (const next of fed.get(order[i])!) {
      const w = waits.get(next)! - 1;
      waits.set(next, w);
      if (!w) order.push(next);
    }
  }
  // what is left: a node in a loop (in a cycle of the left-over nodes, its own wire back included) is an error; one
  // only downstream of a loop waits. Loops are found by Tarjan's components, walked with a stack of its own
  const left = nodes.map((n) => n.id).filter((id) => waits.get(id)! > 0);
  for (const id of inLoops(left, (id) => [...fed.get(id)!].filter((x) => waits.get(x)! > 0))) {
    setState(doc, id, { status: "error", why: "these nodes feed each other in a loop: take one wire off to run them", fired: m.flows.get(id)?.fired ?? 0, at: now });
    waits.set(id, -1);
  }
  for (const id of left) if (waits.get(id)! > 0) setState(doc, id, { status: "held", why: "waiting on nodes upstream that feed each other in a loop", fired: m.flows.get(id)?.fired ?? 0, at: now });

  let wrote = 0;
  let wake: number | undefined;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (let i = 0; i < order.length; i++) {
    const card = (m.objects.get(order[i]) as PanelDoc | undefined) ?? byId.get(order[i])!;
    if (!isNode(card)) continue;
    const prev = m.flows.get(card.id);
    const fired = prev?.fired ?? 0;
    if (performance.now() - started > passMs) {
      capped(card.id);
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
    const outWires = fromCard.get(card.id) ?? [];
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
      const into = (toCard.get(card.id) ?? []).filter((l) => l.to.port === p.name);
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
    // a note wired to an output that already holds a value is written now (2026-12-10: wired after the node had
    // passed its value on, it stayed empty until the value next changed); once per wire, so a pass with nothing new
    // writes nothing
    for (const l of outWires) {
      const key = `${boardId}|${l.id}`;
      if (written.has(key)) continue;
      const value = outputs[l.from.port];
      const to = m.objects.get(l.to.panel);
      if (value === undefined || to?.kind !== "note") continue;
      written.add(key);
      if (!changed.includes(l.from.port)) deliver(doc, l.to, typeof value === "number" || typeof value === "boolean" ? String(value) : value);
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
