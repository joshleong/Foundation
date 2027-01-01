/** The grid's cities as the client reads them: live from the board's `cities` map, which only the server writes. */
import { useCallback, useSyncExternalStore } from "react";
import type * as Y from "yjs";
import { boardMaps, cityTrade, cityWay, reachOf, readCity, type City, type CityEntry, type CityGood, type CityWay, type LinkDoc, type TownReach } from "@foundation/protocol";
import { useActiveBoard } from "../shell/Presence";
import { getState, subscribe } from "../state/store";
import { activeBoard } from "../sync/board";

/** each city read once a change, however many ask */
const read = new WeakMap<Y.Map<CityEntry>, Map<string, City | null>>();
function cached(map: Y.Map<CityEntry>, card: string): City | null {
  let mine = read.get(map);
  if (!mine) {
    const m = new Map<string, City | null>();
    read.set(map, (mine = m));
    map.observe((e) => {
      for (const k of e.keysChanged) m.delete(String(k).split("/")[0]);
    });
  }
  if (!mine.has(card)) mine.set(card, readCity(map, card));
  return mine.get(card)!;
}
export function cityNowOn(card: string): City | null {
  const b = activeBoard();
  return b ? cached(boardMaps(b.doc).cities, card) : null;
}

export function useCity(card: string): City | null {
  const board = useActiveBoard();
  const sub = useCallback(
    (fn: () => void) => {
      if (!board) return () => {};
      const m = boardMaps(board.doc).cities;
      cached(m, card); // its own observer is in place before this one, so the next read is fresh
      const on = (e: { keysChanged: Set<string> }) => {
        for (const k of e.keysChanged) if (k === card || k.startsWith(`${card}/`)) return fn();
      };
      m.observe(on);
      return () => m.unobserve(on);
    },
    [board, card],
  );
  return useSyncExternalStore(sub, () => (board ? cached(boardMaps(board.doc).cities, card) : null));
}

/** both its ends are cities: a way, drawn as a road, a railway or a flight (PortWires) */
export function isCityLink(l: Pick<LinkDoc, "from" | "to">): boolean {
  const p = getState().panels;
  return p[l.from.panel]?.panel === "city" && p[l.to.panel]?.panel === "city";
}

/** what a town has beyond its own ground: `ways` to it, and the towns founded from it */
export function reachOfTown(city: City, ways: number): TownReach {
  return reachOf(city, Object.values(getState().panels).flatMap((p) => (p.panel === "city" ? (cityNowOn(p.id) ?? []) : [])), ways);
}

export interface WayOut {
  link: string;
  to: string;
  name: string;
  way: CityWay;
  sends: CityGood[];
  receives: CityGood[];
}
/** what a way is and carries now, from the city its link leaves */
export function wayOn(l: LinkDoc): { way: CityWay; there: CityGood[]; back: CityGood[] } {
  const a = cityNowOn(l.from.panel);
  const b = cityNowOn(l.to.panel);
  return { way: cityWay(l, a, b), there: a && b ? cityTrade(a, b) : [], back: a && b ? cityTrade(b, a) : [] };
}
export function waysOf(card: string): WayOut[] {
  const st = getState();
  return Object.values(st.links).flatMap((l) => {
    const to = l.from.panel === card ? l.to.panel : l.to.panel === card ? l.from.panel : null;
    if (!to || to === card || !isCityLink(l)) return [];
    const w = wayOn(l);
    const out = l.from.panel === card;
    return [{ link: l.id, to, name: st.panels[to].name, way: w.way, sends: out ? w.there : w.back, receives: out ? w.back : w.there }];
  });
}
/** the ways out of a city, as they change: its links, and what stands at either end */
export function useWays(card: string): WayOut[] {
  const board = useActiveBoard();
  const sub = useCallback(
    (fn: () => void) => {
      const m = board ? boardMaps(board.doc).cities : null;
      m?.observe(fn);
      const off = subscribe(fn);
      return () => {
        m?.unobserve(fn);
        off();
      };
    },
    [board],
  );
  const sig = useSyncExternalStore(sub, () => JSON.stringify(waysOf(card)));
  return JSON.parse(sig) as WayOut[];
}
