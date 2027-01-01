/**
 * What a quiet huddle remembers of the last one held in it (panels/LastHuddle.tsx): who came and the last words said.
 * Read from the same archive its "Previous huddles" page reads, so it says no more than that page does to this person.
 */
import type { HuddleLine } from "@foundation/protocol";

export interface LastHuddle {
  id: string;
  at: number;
  /** how long it ran */
  ms: number;
  people: string[];
  /** the last turns, oldest first */
  said: { speaker: string; text: string; agent: boolean }[];
  /** lines said in all, and how many huddles came before it */
  lines: number;
  before: number;
}
export type Held = { id: string; started_at: number; ended_at: number | null; people?: string[]; lines?: HuddleLine[] };

const TURNS = 3;

/** the newest huddle that ended and left something: words, or the people who came. None: a new huddle, and nothing to show */
export function lastHuddle(held: Held[]): LastHuddle | null {
  const ended = held.filter((s) => s.ended_at && s.ended_at >= s.started_at).sort((a, b) => b.started_at - a.started_at);
  const spoken = (s: Held) => (s.lines ?? []).filter((l) => l.source !== "system" && typeof l.text === "string" && l.text.trim());
  const at = ended.findIndex((s) => spoken(s).length || s.people?.length);
  if (at < 0) return null;
  const s = ended[at];
  const said: LastHuddle["said"] = [];
  const words = spoken(s);
  // consecutive lines of one speaker are one turn; read from the end until there are enough
  for (let i = words.length - 1; i >= 0; i--) {
    const l = words[i], first = said[0], agent = l.source === "agent";
    if (first && first.speaker === l.speaker && first.agent === agent) first.text = l.text.trim() + " " + first.text;
    else if (said.length === TURNS) break;
    else said.unshift({ speaker: l.speaker, text: l.text.trim(), agent });
  }
  return { id: s.id, at: s.started_at, ms: s.ended_at! - s.started_at, people: [...new Set(s.people ?? [])], said, lines: words.length, before: ended.length - at - 1 };
}
