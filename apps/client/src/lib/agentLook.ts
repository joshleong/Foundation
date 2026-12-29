/**
 * How an agent's cursor shows what its attention is on (the server says which: protocol `CrewLook`). A look over
 * something wide is a trip: the cursor carries its light along `lookPath`, stop by stop, and starts again. Everything
 * else is held where it stands.
 */

import type { CrewLook, SeatPresence } from "@foundation/protocol";
import type { CrewPresence, PeerState } from "../sync/board";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
type P = { x: number; y: number };

/** how long the light rests at each stop, and how long a look lasts once it has begun (a read is over in a moment) */
export const LOOK_STOP_MS = 620;
export const LOOK_HOLD_MS = 1500;
/** a survey's stops: a big grid is looked over, not walked end to end */
const SURVEY_STOPS = 8;

/** looks that carry a light */
export const lit = (look: CrewLook | null | undefined) => look === "reading" || look === "scanning" || look === "surveying";

/**
 * The stops of a look, in world px, all of them inside what is looked at. A card is read down its lines; a section is
 * swept side to side; a grid is seen section by section, spread evenly when there are many.
 */
export function lookPath(look: CrewLook | null | undefined, over: readonly Box[]): P[] {
  if (!over.length) return [];
  const at = (b: Box, fx: number, fy: number): P => ({ x: b.x + b.w * fx, y: b.y + b.h * fy });
  if (look === "reading") return [at(over[0], 0.2, 0.25), at(over[0], 0.62, 0.3), at(over[0], 0.2, 0.55), at(over[0], 0.62, 0.6)];
  if (look === "scanning") return [at(over[0], 0.14, 0.2), at(over[0], 0.78, 0.26), at(over[0], 0.7, 0.62), at(over[0], 0.16, 0.68)];
  if (look !== "surveying") return [];
  const n = Math.min(SURVEY_STOPS, over.length);
  // one section is a grid too: sweep it
  if (n === 1) return lookPath("scanning", over);
  return Array.from({ length: n }, (_, i) => at(over[Math.round((i * (over.length - 1)) / (n - 1))], 0.42, 0.36));
}

/**
 * What the cursor shows now. A look lasts long enough to be seen before thinking replaces it; anything that matters
 * more (writing, answering, a new thing to look at, the end) shows at once.
 */
export function heldLook(shown: { look: CrewLook | null; since: number }, next: CrewLook | null, now: number): CrewLook | null {
  const waits = lit(shown.look) && (next === "thinking" || next === "elsewhere" || next === null);
  return waits && now - shown.since < LOOK_HOLD_MS ? shown.look : next;
}

/** one cursor: an agent at work, or one sitting in a huddle */
export interface CursorAgent {
  /** the same before, during and after a run a seat starts, so the cursor glides off to work and back */
  key: string;
  id: string;
  name: string;
  hue: number;
  look: CrewLook | null;
  doing: string;
  target: CrewPresence["target"];
  /** sitting in a huddle: it stands just under the card, never over the people in it */
  seated: boolean;
  status: CrewPresence["status"];
  asker?: string;
  leadName?: string;
  said: boolean;
}

const SEAT_WORDS: Record<SeatPresence["look"], string> = { listening: "listening", thinking: "thinking", answering: "answering" };

/** every agent with a cursor here: the crew, and each seat that isn't out working (its run has its cursor then) */
export function cursorAgents(peers: readonly PeerState[]): CursorAgent[] {
  const out: CursorAgent[] = [];
  const working = new Set<string>();
  for (const { crew: c, user } of peers) {
    if (!c) continue;
    // two runs for one seat never share a key: the first keeps the seat's
    const seat = c.huddleSeat && !working.has(c.huddleSeat) ? c.huddleSeat : undefined;
    if (seat) working.add(seat);
    out.push({ key: seat ?? c.id, id: c.id, name: user.name, hue: c.hue, look: c.status === "working" ? (c.look ?? null) : null, doing: c.doing, target: c.target, seated: false, status: c.status, asker: c.asker, leadName: c.leadName, said: c.status === "working" && !!c.thought && c.thought === c.doing });
  }
  for (const { seat, user } of peers) {
    if (!seat || working.has(seat.id)) continue;
    out.push({ key: seat.id, id: seat.id, name: user.name, hue: seat.hue, look: seat.look, doing: SEAT_WORDS[seat.look] ?? "listening", target: { id: seat.huddle, kind: "object" }, seated: true, status: "working", said: false });
  }
  return out;
}
