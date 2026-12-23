/** The rows of the side menu's Huddles (shell/SideHuddles.tsx), from what the server says is live and the open grid's cards. */

import type { ActiveGrid } from "../today/ActiveGrids";

/** a place to meet, as its row says it */
export interface HuddlePlace {
  board: string;
  portal: string;
  name: string;
  /** who is in it, or how many; empty while nobody is */
  who: string;
  live: boolean;
}

/** a Huddle card on the open grid */
export interface HuddleCard {
  id: string;
  name: string;
  people: string[];
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** live calls first (the open grid's before the others), then the open grid's quiet cards */
export function huddlePlaces(live: ActiveGrid[], cards: HuddleCard[], board: string | null): HuddlePlace[] {
  const said = new Map(live.map((g) => [`${g.board}/${g.portal}`, g]));
  const whoOf = (g: ActiveGrid) => g.people?.join(", ") || [count(g.devices, "device"), g.agents > 0 && count(g.agents, "agent")].filter(Boolean).join(" · ");
  const here = cards.map((c): HuddlePlace => {
    const g = said.get(`${board}/${c.id}`);
    if (g) said.delete(`${board}/${c.id}`);
    return { board: board!, portal: c.id, name: c.name, who: c.people.join(", ") || (g ? whoOf(g) : ""), live: c.people.length > 0 || !!g };
  });
  const elsewhere = [...said.values()].map((g): HuddlePlace => ({ board: g.board, portal: g.portal, name: g.name, who: whoOf(g), live: true }));
  return [...here.filter((p) => p.live), ...elsewhere, ...here.filter((p) => !p.live)];
}
