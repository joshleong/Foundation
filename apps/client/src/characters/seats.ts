import { avatarKey, characterChoosable, meetingHelpers, seatCrew, type PostedAgent } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import type { Roster, RosterCharacter } from "./roster";

/** the characters an agent can wear: finished and approved (protocol characterChoosable) */
export const readyCharacters = (r: Roster) => r.characters.filter(characterChoosable);

/** each agent name's character, for the agents in a room (protocol's seatCrew, over the ready ones) */
export function seats(r: Roster, names: readonly string[]): Record<string, RosterCharacter | undefined> {
  const ready = readyCharacters(r);
  const byId = new Map(ready.map((c) => [c.id, c]));
  const picked = seatCrew(names, ready.map((c) => c.id), r.avatars);
  return Object.fromEntries(names.map((n) => [n, byId.get(picked[n])]));
}

const helpers = Object.keys(meetingHelpers);

type PortraitSeat = Pick<PostedAgent, "name" | "alias" | "at" | "avatarKey">;

/** Assign shared portraits once across the Grid, independent of which subset appears in a
 * Council, call or replay. Reserve the same helpers as the lobby and honor explicit choices. */
export function sharedAvatars(starters: RosterCharacter[], lists: Iterable<PortraitSeat[]>) {
  const members = Array.from(lists).filter(Array.isArray).flat().filter(s => s?.name);
  members.sort((a, b) => {
    const left = a.alias ?? a.name, right = b.alias ?? b.name;
    return a.at - b.at || (left < right ? -1 : left > right ? 1 : 0);
  });
  const chosen: Record<string, string> = Object.create(null);
  const names = new Set(helpers);
  for (const seat of members) {
    const name = seat.alias ?? seat.name;
    names.add(name);
    if (seat.avatarKey) chosen[name] = seat.avatarKey;
  }
  return seatCrew([...names], starters.filter(characterChoosable).map(c => c.id), chosen);
}

/** Each run at work and the character on its seat, from the first of these councils that seats it. */
export function facesByRun(councils: Iterable<ReadonlyArray<{ crewId?: string; character?: RosterCharacter }>>): Map<string, RosterCharacter> {
  const out = new Map<string, RosterCharacter>();
  for (const seated of councils) for (const s of seated) if (s.crewId && s.character && !out.has(s.crewId)) out.set(s.crewId, s.character);
  return out;
}

/** The seat a cursor's name belongs to: that name, or the name without the number a second run of the seat wears ("Kit 2"). */
export function seatNamed<S extends { name: string }>(seated: readonly S[], name: string): S | undefined {
  const base = name.replace(/\s+\d+$/, "");
  return seated.find((s) => s.name === name) ?? seated.find((s) => s.name === base);
}

/** Reserve both helpers in preview order even if one leaves. A matching mesh has the speaking mouth. */
export function meetingSeats(r: Roster, names: readonly string[]) {
  if (FLOWFORM) return seats(r, names);
  const order = names.some((n) => helpers.includes(n)) ? [...new Set([...helpers, ...names])] : names;
  const picked = seats(r, order);
  for (const helper of helpers) if (!names.includes(helper)) delete picked[helper];
  const taken = new Set(Object.values(picked));
  for (const name of names) {
    const c = picked[name];
    if (c?.form !== "model" || r.avatars[name] === c.id) continue;
    const key = avatarKey({ form: "mesh", set: c.set, name: c.name });
    const mesh = r.characters.find((m) => m.files.mavatar && characterChoosable(m) && !taken.has(m) && avatarKey(m) === key);
    if (!mesh) continue;
    picked[name] = mesh;
    taken.add(mesh);
  }
  return picked;
}
