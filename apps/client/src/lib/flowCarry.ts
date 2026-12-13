/**
 * A card carried in its organized section stays in the flow (2026-12-12, Josh: "I don't see a ghost of the place where
 * the object will land"; and "show the placement, it should apply to all primitives such as notes and tables"): the
 * place under the pointer is a ghost the others make room for, and letting go puts it there. One path for every
 * primitive: the cards drawn in an ObjectFrame (notes, texts, pictures, videos, piles, panels, CAD), tables
 * (TableView) and maps (MapView).
 */
import { CONTENT_PAD, dropInFlow, effectivePos, flowIndexAt, getObject, getState, sectionById, setFlowCarry } from "../state/store";
import { getUi } from "../state/ui";

/** picked up now, does this card stay in its section's flow while it is carried (rather than float)? */
export function carriesInFlow(id: string): boolean {
  const o = getObject(id);
  const sec = o ? sectionById(o.sectionId) : undefined;
  return !!o && !o.float && !o.side && !o.pinned && !!sec && !sec.free && sec.host !== id && getUi().role !== "viewer";
}

/** a card carried in its organized section: the place in the flow under the pointer (store.flowIndexAt) */
export function flowHover(id: string, clientX: number, clientY: number, anchor: HTMLElement | null) {
  const content = anchor?.closest<HTMLElement>(".section-content");
  if (!anchor || !content) return setFlowCarry(id, null);
  const k = anchor.offsetWidth ? anchor.getBoundingClientRect().width / anchor.offsetWidth : 1;
  const r = content.getBoundingClientRect();
  const at = flowIndexAt(id, (clientX - r.left) / (k || 1) - CONTENT_PAD, (clientY - r.top) / (k || 1) - CONTENT_PAD);
  setFlowCarry(id, at);
}

/** where it was carried to in its flow (null: nowhere), and the flow stops making room */
export function flowCarryEnd(id: string): number | null {
  const c = getState().flowCarry;
  const at = c?.id === id ? c.index : null;
  setFlowCarry(id, null);
  return at;
}

/** let go in the flow at `to` (null: back to its own place): it takes that place; where it now rests, in content px */
export function flowLand(id: string, to: number | null): { x: number; y: number } | null {
  if (to !== null) dropInFlow(id, to);
  const now = getObject(id);
  return now ? effectivePos(now) : null;
}
