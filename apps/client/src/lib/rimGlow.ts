/** The floating meeting window keeps its pointer highlight. Grid primitives
 * draw their own rim exclusively during an active resize. */
const CARD = ".meeting-flight";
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
