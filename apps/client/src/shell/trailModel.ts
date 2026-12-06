/** The grid's marks as a person reads them: their ages in steps, their words, a card's chips and a run's path (pure; TrailMarks.tsx draws them) */

import { TRAIL_MARK_MS, type TrailAct, type TrailMark } from "@foundation/protocol";

/** how faded a mark is drawn: by its age, in steps (trailmarks.css sets the opacity of each) */
export type TrailAge = "fresh" | "hour" | "day" | "week";

/** under 5 min fresh, under an hour, under a day, under 7 days; older, gone (null) */
export function ageStep(at: number, now: number): TrailAge | null {
  const d = Math.max(0, now - at);
  if (d < 5 * 60_000) return "fresh";
  if (d < 3600_000) return "hour";
  if (d < 24 * 3600_000) return "day";
  if (d < TRAIL_MARK_MS) return "week";
  return null;
}

/** how long ago, in words a person says */
export function agoWords(at: number, now: number): string {
  const m = Math.floor(Math.max(0, now - at) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

const VERB: Record<TrailAct, string> = { read: "read", write: "changed", made: "made" };

/** a mark in one sentence: its tip, and what a screen reader says ("Wren changed this card 12 min ago") */
export function markWords(m: Pick<TrailMark, "agent" | "act" | "at">, now: number): string {
  return `${m.agent} ${VERB[m.act]} this card ${agoWords(m.at, now)}`;
}

/** the marks one card shows: newest first, one per agent (its newest act), and how many agents beyond `max` */
export function cardChips(marks: TrailMark[], max = 3): { shown: TrailMark[]; more: number } {
  const byAgent = new Map<string, TrailMark>();
  for (const m of marks) {
    const had = byAgent.get(m.agent);
    if (!had || m.at > had.at) byAgent.set(m.agent, m);
  }
  const all = [...byAgent.values()].sort((a, b) => b.at - a.at);
  return { shown: all.slice(0, max), more: Math.max(0, all.length - max) };
}

/**
 * One run's steps in the order it took them: each card once, at the first time that run touched it. A chronology,
 * not a cause: the grid numbers the stops and draws no arrows.
 */
export function runPath(marks: TrailMark[], run: string): string[] {
  const first = new Map<string, number>();
  for (const m of marks) if (m.run === run && (!first.has(m.card) || m.at < first.get(m.card)!)) first.set(m.card, m.at);
  return [...first].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(([card]) => card);
}

