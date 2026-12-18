/**
 * Resizing reads as a glow in the card's own rim (2026-12-13, Josh: "the re-size handles I want to be ephemeral
 * highlights of the light grey area it's close to instead of the just faded in fade out ones, I want it to be more
 * part of that dark grey area so that it's an elegant extension of that visual").
 *
 * With the pointer on a card's edge (its .frame-edge bands, a table's or a map's corner) the carrier rim round the card
 * lights a step brighter where the pointer is, fading out along the rim either way; it follows the pointer, stays
 * while the edge is pulled, and goes when the pointer leaves the edge. One listener for every card: it sets the
 * pointer's place on the card (--rim-x, --rim-y, card px) and `is-rim-lit`; components/rim-glow.css draws it.
 */

const CARD = ".frame-card, .table-card, .map-card, .meeting-flight";
const EDGE = ".frame-edge, .map-resize";
let lit: HTMLElement | null = null;

const cardAt = (t: EventTarget | null) => {
  const edge = (t as Element | null)?.closest?.(EDGE);
  return edge ? edge.closest<HTMLElement>(CARD) : null;
};

function light(card: HTMLElement | null) {
  if (card === lit) return;
  lit?.classList.remove("is-rim-lit");
  lit = card;
  lit?.classList.add("is-rim-lit");
}

function move(e: PointerEvent) {
  // while an edge is pulled, the card it belongs to stays lit wherever the pointer goes
  const card = cardAt(e.target) ?? (e.buttons && lit ? lit : null);
  light(card);
  if (!card) return;
  const r = card.getBoundingClientRect();
  const k = card.offsetWidth ? r.width / card.offsetWidth : 1;
  card.style.setProperty("--rim-x", `${((e.clientX - r.left) / (k || 1)).toFixed(1)}px`);
  card.style.setProperty("--rim-y", `${((e.clientY - r.top) / (k || 1)).toFixed(1)}px`);
}

function up(e: PointerEvent) {
  if (!cardAt(e.target)) light(null);
}

if (typeof document !== "undefined") {
  document.addEventListener("pointermove", move, { capture: true, passive: true });
  document.addEventListener("pointerup", up, { capture: true, passive: true });
  document.addEventListener("pointercancel", () => light(null), { capture: true, passive: true });
}

export {};
