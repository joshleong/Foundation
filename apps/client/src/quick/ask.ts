/**
 * The spoken requests the page can't read by itself, put to one small model call on the grid's own Claude API agent
 * (apps/server/src/quickAsk.ts; run.ts sends it): which ones, and what they carry.
 */
import type { QuickAsk } from "@foundation/protocol";
import type { QuickWorld } from "./parse";

/** where or how cards lie, or what to look at; anything else is for an agent, and isn't made to wait for this */
const PLACES = /\b(put|move|bring|get|grab|gather|collect|group|sort|organi[sz]e|arrange|line|lay|stack|pull|take|drop|separate|split|cluster|tidy|clean|straighten|show|find|where|go|zoom|focus|jump|look)\b/i;
const MAKES = /\b(write|draft|summari[sz]e|make|create|add|build|design|draw|delete|remove|rename|send|email|post|buy|research|explain|why|how)\b/i;
const MAX_CARDS = 400;

export const isArranging = (text: string) => PLACES.test(text) && !MAKES.test(text) && text.trim().split(/\s+/).length <= 60;

export function askBody(text: string, seat: string, w: QuickWorld): Omit<QuickAsk, "request_id"> | null {
  // part of a grid would be sorted as if it were all of it
  if (w.cards.length > MAX_CARDS || w.sections.length > 100 || !w.sections.length) return null;
  return {
    seat,
    text: text.slice(0, 600),
    cards: w.cards.map((c) => ({ id: c.id, name: c.name.slice(0, 80), words: c.words.replace(/\s+/g, " ").trim().slice(0, 160), kind: c.kind, section: c.section })),
    sections: w.sections.map((s) => ({ id: s.id, name: s.name.slice(0, 120) })),
    these: w.these,
    here: w.here,
  };
}
