/**
 * The agents seated in an open huddle on a grid, as presences on that grid: everyone who can see it sees who is
 * sitting there and whether each is listening, thinking or answering. The server's own word, from the room
 * (huddles.ts `tellSeats`), never a request's.
 *
 * A seat is not a run: it isn't in the crew, counts toward none of its limits and nothing is said about what it heard.
 * When it starts work for someone, the run carries the seat's id (`huddleSeat`) and the browsers keep one cursor for
 * both. Like the crew, each is its own Awareness (it renews itself), and leaving takes it off every screen.
 */

import * as Y from "yjs";
import * as awarenessProtocol from "y-protocols/awareness";
import type { MeetingSeat, SeatPresence } from "@foundation/protocol";
import { getBoard } from "./boards.ts";
import { pickHue } from "./crew.ts";

export const seatPresenceId = (huddle: string, name: string) => `${huddle}/${name}`;

const LOOK: Record<MeetingSeat["state"], SeatPresence["look"]> = { listening: "listening", thinking: "thinking", talking: "answering" };

interface Shown {
  seat: SeatPresence;
  awareness: awarenessProtocol.Awareness;
  doc: Y.Doc;
}
/** by board, then the seat's id */
const shown = new Map<string, Map<string, Shown>>();

function arrive(boardId: string, seat: SeatPresence): Shown {
  const board = getBoard(boardId);
  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  // a seat can outlast everything else the server is doing: its renewal never holds the process open
  (awareness._checkInterval as unknown as NodeJS.Timeout).unref();
  awareness.on("update", ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) =>
    awarenessProtocol.applyAwarenessUpdate(board.awareness, awarenessProtocol.encodeAwarenessUpdate(awareness, added.concat(updated, removed)), "crew"),
  );
  return { seat, awareness, doc };
}

/** the colour a seat wears on the grid */
export const seatHue = (boardId: string, id: string) => shown.get(boardId)?.get(id)?.seat.hue;

/** the seats of one huddle as they are now: new ones arrive, changed ones say so, and any not named leave */
export function showSeats(boardId: string, huddle: string, seats: Array<Pick<MeetingSeat, "name" | "state" | "by">>) {
  const here = shown.get(boardId) ?? new Map<string, Shown>();
  shown.set(boardId, here);
  const now = new Set(seats.map((s) => seatPresenceId(huddle, s.name)));
  for (const [id, s] of here) {
    if (s.seat.huddle !== huddle || now.has(id)) continue;
    here.delete(id);
    s.awareness.setLocalState(null); // removal reaches the board through the bridge
    s.awareness.destroy();
    s.doc.destroy();
  }
  for (const s of seats) {
    const id = seatPresenceId(huddle, s.name);
    const look = LOOK[s.state];
    const was = here.get(id);
    if (was?.seat.look === look) continue;
    const at = was ?? arrive(boardId, { id, hue: pickHue(boardId, id, [...here.values()].map((x) => x.seat.hue)), huddle, look, by: s.by });
    here.set(id, at);
    at.seat = { ...at.seat, look };
    at.awareness.setLocalState({ user: { name: s.name, color: "#6b5bd6", agent: true }, seat: at.seat });
  }
  if (!here.size) shown.delete(boardId);
}
