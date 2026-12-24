/** The grid at send time, from the same camera and geometry that frame its cards.
 * Nothing is polled. The request has no card contents, titles, URLs or screen pixels. */
import { AGENT_VIEW_LIMIT, type AgentGridView } from "@foundation/protocol";
import { camera, toWorld } from "./camera";
import { tableRange } from "./tablePick";
import { allObjects, getObject, getState, hostOf, objectWorldRect, sectionBodyRect, sectionCardRect } from "./store";

type Insets = { left: number; top: number; right: number; bottom: number };
type Rect = { x: number; y: number; w: number; h: number };

function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

function gridView(insets: Insets, scope?: string): AgentGridView | undefined {
  const { width, height, scale } = camera;
  const w = (width - insets.left - insets.right) / scale;
  const h = (height - insets.top - insets.bottom) / scale;
  if (!(w > 0 && h > 0 && scale > 0)) return;
  const view = { ...toWorld(insets.left, insets.top), w, h };
  const items: Array<{ id: string; x: number; y: number; area: number }> = [];
  function add(id: string, part: Rect) {
    const x = Math.round(100 * (part.x + part.w / 2 - view.x) / w);
    const y = Math.round(100 * (part.y + part.h / 2 - view.y) / h);
    items.push({ id, x, y, area: part.w * part.h });
  }

  const s = getState();
  const bodies = new Map<string, Rect>();
  for (const section of Object.values(s.sections)) {
    if (scope && section.id !== scope) continue;
    const part = intersect(view, sectionCardRect(s.grid, section));
    if (!part) continue;
    add(section.id, part);
    const body = intersect(view, sectionBodyRect(s.grid, section));
    if (body) bodies.set(section.id, body);
  }
  for (const card of allObjects()) {
    const body = bodies.get(card.sectionId);
    if (!body || ("about" in card && card.about && getObject(card.about))) continue;
    const host = hostOf(card.sectionId);
    if (host && host.id !== card.id) continue;
    const rect = objectWorldRect(card);
    const part = rect && intersect(body, rect);
    if (part) add(card.id, part);
  }
  // Keep prominent items first on a crowded grid. Selections travel separately, even when off screen.
  const visible = items.sort((a, b) => b.area - a.area).slice(0, AGENT_VIEW_LIMIT).map(({ id, x, y }) => ({ id, x, y }));
  return { zoom: Math.round(scale * 100), visible };
}

/** A section council addresses its own section. A grid council can see a Shift selection across sections. */
export function gridContext(insets: Insets, scope?: string) {
  const s = getState();
  const section = scope ?? (s.focusLevel !== "grid" && s.sections[s.activeSectionId] ? s.activeSectionId : undefined);
  const card = s.focusLevel === "object" && s.activeObjectId ? getObject(s.activeObjectId) : null;
  const picked = scope ? [] : s.pickedSections.filter(id => id !== section && s.sections[id]);
  if (card && card.sectionId === section) picked.unshift(card.id);
  const view = gridView(insets, scope);
  if (view && card && card.sectionId === section && s.tables[card.id]) {
    const range = tableRange(card.id);
    if (range) view.cells = { table: card.id, ...range };
  }
  return { section, picked: picked.length ? picked.slice(0, AGENT_VIEW_LIMIT) : undefined, view };
}
