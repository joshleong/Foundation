/**
 * An agent's thoughts over its head (2026-12-10, Josh: "have the thought bubbles come out over the tag, as if it were an
 * iMessage chat chain … collapsing into another history icon … only keeping two or three thoughts out at a time").
 *
 * A seat's run, as the crew's awareness carries it, is one snapshot at a time (its plan, its latest reasoning, what it is
 * doing, what it points at). The council keeps a short log of how those snapshots changed, per seat, and shows the last
 * two or three as bubbles stacked up from the tag; the older ones fold into a history button that opens the full trace.
 * Nothing here reaches the server: it is what this window saw, and the full run is the agent pane's (RunTrace).
 */

import type { CrewAct, CrewPlan } from "@foundation/protocol";

/** what a bubble shows */
export type Thought =
  /** where the run is going: its goal, how far it is, the step under way (pinned: one, updated in place) */
  | { kind: "goal"; key: string; at: number; goal: string; done: number; total: number; step?: string }
  /** what it is doing, with an icon for the kind of work (a read, a write, between steps) */
  | { kind: "work"; key: string; at: number; act: CrewAct | null; text: string }
  /** the card it is working on, as a small look at it */
  | { kind: "media"; key: string; at: number; id: string }
  /** a line of its reasoning */
  | { kind: "think"; key: string; at: number; text: string }
  /** how its run ended, or what it said back (at rest) */
  | { kind: "end"; key: string; at: number; status: "pending" | "done" | "stopped" | "error" }
  | { kind: "answer"; key: string; at: number; text: string; withheld?: boolean };

/** what of a seat's run the log reads */
export interface RunSnap {
  status: "pending" | "idle" | "working" | "done" | "stopped" | "error";
  started?: number;
  plan?: CrewPlan | null;
  thought?: string;
  doing?: string;
  act?: CrewAct | null;
  /** the card it points at */
  on?: string;
  answer?: { text?: string; withheld?: string; at: number };
}

export interface ThoughtLog {
  /** the run it belongs to (a new run starts a new log) */
  run: string;
  goal: Extract<Thought, { kind: "goal" }> | null;
  items: Thought[];
  n: number;
}

/** how many it keeps (the pane has the rest) */
const KEEP = 40;

export const emptyLog = (run = ""): ThoughtLog => ({ run, goal: null, items: [], n: 0 });

/** a thought before the log stamps it */
type Bare = Thought extends infer T ? (T extends Thought ? Omit<T, "key" | "at"> : never) : never;

const last = <K extends Thought["kind"]>(log: ThoughtLog, kind: K) => {
  for (let i = log.items.length - 1; i >= 0; i--) if (log.items[i].kind === kind) return log.items[i] as Extract<Thought, { kind: K }>;
  return undefined;
};

/**
 * The log after this snapshot: the same object when nothing new was seen (so it is safe to call on every render), a
 * new one when the run changed. A thought, a step or a card it had already shown is not shown twice.
 */
export function noteRun(log: ThoughtLog, s: RunSnap, now = Date.now()): ThoughtLog {
  // at rest: only what it said back, if anything (a log of one)
  if (s.status === "idle") {
    if (!s.answer) return log.items.length || log.goal ? emptyLog() : log;
    const run = `answer:${s.answer.at}`;
    if (log.run === run) return log;
    const text = s.answer.withheld ?? s.answer.text ?? "";
    return { run, goal: null, items: [{ kind: "answer", key: run, at: s.answer.at, text, ...(s.answer.withheld ? { withheld: true } : {}) }], n: 1 };
  }
  const run = `run:${s.started ?? "pending"}`;
  // a run that only just started (pending, then its start arrives) is the same run: keep what it showed
  let next: ThoughtLog = log.run === run ? log : log.run === "run:pending" && s.started ? { ...log, run } : emptyLog(run);
  const push = (t: Bare) => {
    const n = next.n + 1;
    const item = { ...t, key: `${t.kind}:${n}`, at: now } as Thought;
    next = { ...next, n, items: [...next.items, item].slice(-KEEP) };
  };

  if (s.plan && s.plan.steps.length) {
    const done = s.plan.steps.filter((x) => x.status === "done").length;
    const step = s.plan.steps.find((x) => x.status === "active")?.text;
    const g = next.goal;
    if (!g || g.goal !== s.plan.goal || g.done !== done || g.total !== s.plan.steps.length || g.step !== step) {
      next = { ...next, goal: { kind: "goal", key: "goal", at: g?.at ?? now, goal: s.plan.goal || "The plan", done, total: s.plan.steps.length, ...(step ? { step } : {}) } };
    }
  }
  if (s.status === "pending") {
    if (last(next, "end")?.status !== "pending") push({ kind: "end", status: "pending" });
  } else if (s.status === "working") {
    // the "Starting" bubble goes once the run is under way
    if (next.items.some((t) => t.kind === "end")) {
      next = { ...next, items: next.items.filter((t) => t.kind !== "end") };
    }
    const doing = s.doing?.trim();
    const w = last(next, "work");
    if (doing && (!w || w.text !== doing || w.act !== (s.act ?? null))) {
      // the same words with a new act: the bubble changes its icon, it isn't a new thought
      if (w && w.text === doing) next = { ...next, items: next.items.map((t) => (t === w ? { ...w, act: s.act ?? null } : t)) };
      else push({ kind: "work", act: s.act ?? null, text: doing });
    }
    if (s.on && last(next, "media")?.id !== s.on) push({ kind: "media", id: s.on });
    const thought = s.thought?.trim();
    if (thought && last(next, "think")?.text !== thought) push({ kind: "think", text: thought });
  } else if (last(next, "end")?.status !== s.status) {
    push({ kind: "end", status: s.status });
  }
  return next;
}

/** what shows: the goal on top (when there is one), then the newest; the rest folded into the history button */
export interface Chain {
  shown: Thought[];
  /** how many older thoughts the history button holds */
  folded: number;
}

/**
 * Two or three out at a time: three bubbles, or two when one of them is a look at a card (it is taller), the goal
 * counting as one. A run that ended shows only how it ended (and the goal it had).
 */
export function chainOf(log: ThoughtLog, room = 3): Chain {
  const items = log.items;
  if (!items.length && !log.goal) return { shown: [], folded: 0 };
  const end = items[items.length - 1];
  if (end && end.kind === "end" && end.status !== "pending") return { shown: [...(log.goal ? [log.goal] : []), end], folded: Math.max(0, items.length - 1) };
  let budget = room - (log.goal ? 1 : 0);
  const newest: Thought[] = [];
  for (let i = items.length - 1; i >= 0 && budget > 0; i--) {
    const t = items[i];
    // a look at a card is two bubbles tall: it takes the last of the room, or waits for a chain that has it
    if (t.kind === "media" && newest.length && budget < 2) break;
    newest.unshift(t);
    budget -= t.kind === "media" ? 2 : 1;
  }
  return { shown: [...(log.goal ? [log.goal] : []), ...newest], folded: items.length - newest.length };
}

/**
 * Agents working together (one called the other in: `leadName`): each helper stands right after its lead, and the two
 * face each other, their thoughts one conversation between them. Returns the seats in that order and, by id, which
 * partner each faces.
 */
export function pairsOf<S extends { id: string; name: string; leadName?: string; status: string }>(seats: S[]): { order: S[]; face: Map<string, { side: "right" | "left"; with: string }> } {
  const face = new Map<string, { side: "right" | "left"; with: string }>();
  const byName = new Map(seats.map((s) => [s.name, s]));
  const helpers = new Map<string, S>();
  for (const s of seats) {
    if (s.status !== "working" || !s.leadName) continue;
    const lead = byName.get(s.leadName);
    // one partner each: a lead with two helpers talks with the first; a helper of a helper isn't paired twice
    if (!lead || lead === s || lead.status !== "working" || helpers.has(lead.id) || face.has(lead.id) || face.has(s.id)) continue;
    helpers.set(lead.id, s);
    face.set(lead.id, { side: "right", with: s.id });
    face.set(s.id, { side: "left", with: lead.id });
  }
  if (!helpers.size) return { order: seats, face };
  const placed = new Set([...helpers.values()].map((h) => h.id));
  const order: S[] = [];
  for (const s of seats) {
    if (placed.has(s.id)) continue;
    order.push(s);
    const h = helpers.get(s.id);
    if (h) order.push(h);
  }
  return { order, face };
}

/**
 * One conversation from two logs (the lead's faces right, its helper's left): each bubble marked with whose it is, in
 * the order they came. Each keeps its newest in it (a conversation has two voices), then the newest of the rest fill the
 * room; a look at a card stands as one line of its words here.
 */
export function talkOf(a: ThoughtLog, b: ThoughtLog, room = 3): { shown: Array<Thought & { side: "right" | "left" }>; folded: number } {
  const ca = chainOf(a, room);
  const cb = chainOf(b, room);
  const all = [...ca.shown.map((t) => ({ ...t, side: "right" as const })), ...cb.shown.map((t) => ({ ...t, side: "left" as const }))].sort((x, y) => x.at - y.at);
  const keep = new Set<Thought & { side: "right" | "left" }>();
  for (const side of ["right", "left"] as const) {
    const newest = all.filter((t) => t.side === side).pop();
    if (newest && keep.size < room) keep.add(newest);
  }
  for (let i = all.length - 1; i >= 0 && keep.size < room; i--) keep.add(all[i]);
  const shown = all.filter((t) => keep.has(t));
  return { shown, folded: ca.folded + cb.folded + (all.length - shown.length) };
}
