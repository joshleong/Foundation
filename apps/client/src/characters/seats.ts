import { avatarKey, characterChoosable, meetingHelpers, seatCrew } from "@foundation/protocol";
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
