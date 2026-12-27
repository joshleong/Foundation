/**
 * Who stands in a quiet huddle, in what order, once the row has been drawn (2026-12-26, Josh: "there still some
 * stability issues with it not in a huddles as well"). Who is offered first changes as people come and go; the row does
 * not: whoever stands in it keeps their place while they can still be invited, and a newcomer takes a free place at the
 * end of their kind. `null` for a row not drawn yet: the best offers, as they come.
 */
export interface Lineup { people: string[]; agents: string[] }
export const ROOM = 6;

export function lineup(was: Lineup | null, people: string[], agents: string[], room = ROOM): Lineup {
  const first = Math.min(people.length, Math.max(3, room - agents.length));
  const best = { people: people.slice(0, first), agents: agents.slice(0, room - first) };
  if (!was) return best;
  const stay = { people: was.people.filter((id) => people.includes(id)), agents: was.agents.filter((id) => agents.includes(id)) };
  let free = room - stay.people.length - stay.agents.length;
  const join = (kept: string[], offers: string[]) => {
    const more = offers.filter((id) => !kept.includes(id)).slice(0, Math.max(0, free));
    free -= more.length;
    return more.length ? [...kept, ...more] : kept;
  };
  const next = { people: join(stay.people, best.people), agents: join(stay.agents, best.agents) };
  return { people: join(next.people, people), agents: join(next.agents, agents) };
}
