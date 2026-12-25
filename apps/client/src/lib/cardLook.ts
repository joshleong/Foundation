/**
 * What a card on the grid looks like from one drawing to the next, for the cross-fade between them
 * (components/Settle.tsx): whether it changed size in one step, and where it stood when it is made anew.
 */
import { useEffect, useRef, useState } from "react";
import { expectAgain } from "../components/Settle";
import { getObject, getState, gridSized, liveObjPos, objectPixelSize, sideOf } from "../state/store";

/** a card's size changing by more than this (content px) between two drawings jumped; less follows a hand */
export const JUMP = 24;
type Look = { w: number; h: number; folded: boolean };
/** did it snap, fold or lay out anew, rather than follow the hand that pulls it (or the line of its section)? */
export const jumped = (was: Look, now: Look): boolean => was.folded !== now.folded || Math.abs(was.w - now.w) > JUMP || Math.abs(was.h - now.h) > JUMP;

const standsIn = new Map<string, string>();
const sectionOf = (id: string) => getObject(id)?.sectionId ?? "";

export function useCardLook(id: string): { at: string; live: boolean; again: boolean; from: { x: number; y: number } | null } {
  // already drawn in this section: it is being made anew in it (into a Flow's scroller, or out), so it glides from
  // where it stands and its look fades, with no entrance
  const [{ again, from }] = useState(() => {
    const at = standsIn.get(id) === sectionOf(id) ? liveObjPos.get(id) : undefined;
    if (at) expectAgain(id);
    // docked to a side it stands at its slot's own corner, which is no place to glide from or to
    const o = getObject(id);
    return { again: !!at, from: at && (at.x || at.y) && o && !sideOf(o) ? { ...at } : null };
  });
  const sec = sectionOf(id);
  useEffect(() => {
    standsIn.set(id, sec);
    return () => {
      if (standsIn.get(id) === sec) standsIn.delete(id);
    };
  }, [id, sec]);
  const o = getObject(id);
  const live = getState().resizing === id;
  // a table grows by the row that was added and a Text by the words typed: that is no jump
  const sized = !!o && !("cols" in o) && !("line" in o && o.line);
  const now: Look = { ...(sized ? objectPixelSize(gridSized(o)) : { w: 0, h: 0 }), folded: !!o?.folded };
  const last = useRef({ look: now, n: 0 });
  const was = last.current;
  // let go of, it snaps to its cells: from the size it was pulled to
  last.current = { look: now, n: was.n + (jumped(was.look, now) ? 1 : 0) };
  return { at: String(last.current.n), live, again, from };
}
