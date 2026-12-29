/**
 * An agent's own picture on its cursor (2026-12-23, Josh: "When agent cursors are there bring their profile images
 * with them"): the character its council seat wears, as a small round still (characters/AgentIcon.tsx), so who is
 * working where can be told without reading. No character, or a picture that doesn't load: the ✦ in its crew colour.
 *
 * Which character is the council's to say, never worked out again here: `buildSeats` seats every agent at work, and
 * its cursor wears what that seat wears. A cursor in the past wears what was chosen for its name, else what its seat
 * in that meeting, or on the grid as it stood then, wears; a name that sat nowhere keeps the mark.
 *
 * A still only, never the live character. It is drawn once: a cursor moves by its transform, and this renders again
 * only when the character changes. Foundation Beta keeps its cursors as they were (backend/line.ts).
 */

import { memo, useMemo } from "react";
import type * as Y from "yjs";
import { boardMaps, GRID_PLACE, type PostedAgent } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { AgentIcon } from "../characters/AgentIcon";
import { buildSeats } from "../characters/Council";
import { meetingSeats, useRoster, type Roster, type RosterCharacter } from "../characters/roster";
import { facesByRun, readyCharacters, seatNamed } from "../characters/seats";
import { useCapabilities } from "../lib/capabilities";
import type { CouncilScope } from "../lib/councilOpen";
import { boardWhere, crewSection, useCrew } from "../lib/crewWatch";
import { usePosted } from "../lib/posted";
import { sectionChain } from "../lib/sectionCrew";
import { getState } from "../state/store";

/** whether a cursor carries a picture on this line */
export const CREW_FACES = !FLOWFORM;

const NONE: ReadonlyMap<string, RosterCharacter> = new Map();
const scopeOf = (place: string): CouncilScope => (place === GRID_PLACE ? { kind: "board" } : { kind: "section", id: place });

/** every agent at work on the open grid (its crew id) and the character the council shows for it */
export function useCrewFaces(): ReadonlyMap<string, RosterCharacter> {
  const crew = useCrew();
  const posted = usePosted();
  const roster = useRoster();
  const shared = useCapabilities().grids === "sync";
  return useMemo(() => {
    if (!CREW_FACES || !crew.length || !roster.characters.length) return NONE;
    // the grid's council first, then the one of the section each works in (the nearest first), then wherever its seat is
    const places = new Set([GRID_PLACE, ...crew.flatMap((p) => sectionChain(crewSection(p) ?? GRID_PLACE, boardWhere)), ...Object.keys(posted)]);
    const directory = shared ? getState().allSections : undefined;
    return facesByRun([...places].map((place) => buildSeats(scopeOf(place), posted, crew, roster, undefined, {}, directory)));
  }, [crew, posted, roster, shared]);
}

/** the pictures of the agents sitting in huddles here (their presence's id): what their council seat wears, else what the meeting shows */
export function useSeatFaces(seats: ReadonlyArray<{ id: string; name: string }>, doc: Y.Doc | undefined): ReadonlyMap<string, RosterCharacter> {
  const roster = useRoster();
  const key = seats.map((s) => `${s.id}\u0001${s.name}`).join("\u0000");
  return useMemo(() => {
    if (!CREW_FACES || !key || !doc || !roster.characters.length) return NONE;
    const out = new Map<string, RosterCharacter>();
    for (const part of key.split("\u0000")) {
      const [id, name] = part.split("\u0001") as [string, string];
      const face = faceThen(name, doc, roster) ?? meetingSeats(roster, [name])[name];
      if (face) out.set(id, face);
    }
    return out;
  }, [key, doc, roster]);
}

/** the character an agent's cursor wore at a moment in the past (undefined: nothing is known for that name) */
export function faceThen(name: string, doc: Y.Doc, roster: Roster, meeting?: readonly string[]): RosterCharacter | undefined {
  const chosen = roster.avatars[name];
  const own = chosen ? readyCharacters(roster).find((c) => c.id === chosen) : undefined;
  if (own) return own;
  if (meeting?.includes(name)) return meetingSeats(roster, meeting)[name];
  const posted = Object.fromEntries(boardMaps(doc).agents.entries()) as Record<string, PostedAgent[]>;
  for (const place of Object.keys(posted)) {
    if (!Array.isArray(posted[place])) continue;
    const seat = seatNamed(buildSeats(scopeOf(place), posted, [], roster, undefined, {}), name);
    if (seat?.character) return seat.character;
  }
  return undefined;
}

/** the picture itself: round, on the paper, its ring the crew colour of whatever holds it */
export const CrewFace = memo(function CrewFace({ name, character, size = 24, className = "" }: { name: string; character?: RosterCharacter; size?: number; className?: string }) {
  return <AgentIcon name={name} character={character ?? null} size={size} width={size * 3} mark="✦" className={`crew-face ${className}`} />;
});
