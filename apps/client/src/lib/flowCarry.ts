/**
 * A card carried in a Grid section stays in its cells (2026-12-12, Josh: "I don't see a ghost of the place where the
 * object will land"; 2026-12-13: "place them in those grid slots … it is an aware grid"): the cells it would land in
 * are a ghost, the cards in its way move down out of it as it goes, and letting go puts it there. One path for every
 * primitive: the cards drawn in an ObjectFrame (notes, texts, pictures, videos, piles, panels, CAD), tables
 * (TableView) and maps (MapView). In a Free section a card picked up comes to the front instead.
 */
import { CONTENT_PAD, setObjectSide, dropCarried, effectivePos, getObject, getState, inFlow, inGrid, landingAt, modeOf, raiseCard, sectionById, setFlowCarry, sideOf, stackAimAt } from "../state/store";
import { getUi } from "../state/ui";

/** the pointer in the content px of the section a card's root is in (null outside one) */
export function pointerIn(anchor: HTMLElement | null, clientX: number, clientY: number): { x: number; y: number } | undefined {
  const content = anchor?.closest<HTMLElement>(".section-content");
  if (!anchor || !content) return undefined;
  const k = anchor.offsetWidth ? anchor.getBoundingClientRect().width / anchor.offsetWidth : 1;
  const r = content.getBoundingClientRect();
  return { x: (clientX - r.left) / (k || 1) - CONTENT_PAD, y: (clientY - r.top) / (k || 1) - CONTENT_PAD };
}

/**
 * Picked up now, is this card's landing drawn while it is carried (rather than it floating where the hand is)? In a
 * Grid section's cells and in a Flow section, where a card pinned to a side comes off it as it is picked up.
 */
export function carriesInFlow(id: string): boolean {
  const o = getObject(id);
  return !!o && (inGrid(o) || inFlow(o) || !!sideOf(o)) && getUi().role !== "viewer";
}

/**
 * A card pinned to a side of its Flow section starts to move: it comes off the side, a card of the flow again.
 * Where it now stands (content px), for the caller to carry it from; null when it was not pinned.
 */
export function leaveSide(id: string): { x: number; y: number } | null {
  const o = getObject(id);
  if (!o || !sideOf(o)) return null;
  const p = effectivePos(o);
  setObjectSide(id, null);
  return p;
}

/** picked up where cards lie over each other (a Free section, an unlocked card): it comes to the front */
export function liftToFront(id: string) {
  const o = getObject(id);
  if (!o || getUi().role === "viewer" || inGrid(o)) return;
  const sec = sectionById(o.sectionId);
  if (sec && !sec.host && modeOf(sec) !== "flow") raiseCard(id, "front");
}

/**
 * The carried card's top left is at (x, y) in its section's content px: the cells it would land in. `pointer` (content
 * px): where the pointer is; on another picture's face, a carried picture moves nothing, so the pile can take it.
 */
export function flowHover(id: string, x: number, y: number, pointer?: { x: number; y: number }) {
  const o = getObject(id);
  if (!o || (pointer && stackAimAt(id, pointer.x, pointer.y))) return setFlowCarry(id, null);
  const at = landingAt(id, o.sectionId, x, y, pointer);
  setFlowCarry(id, at ? { ...at, sectionId: o.sectionId } : null);
}

/** was it being carried over cells (and the cells stop making way for it)? */
export function flowCarryEnd(id: string): boolean {
  const c = getState().flowCarry;
  return c?.id === id;
}

/** let go over the cells (`drop`) or not (back to its own place): where it now rests, in content px */
export function flowLand(id: string, drop: boolean): { x: number; y: number } | null {
  if (drop) dropCarried(id);
  else setFlowCarry(id, null);
  const now = getObject(id);
  return now ? effectivePos(now) : null;
}
