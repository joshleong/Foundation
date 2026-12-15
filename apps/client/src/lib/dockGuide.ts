/**
 * Docking a carried card to a side of its section (2026-12-04), at the section's edges only (2026-12-09, Josh: "I'd
 * prefer for it to be something that is really at the edges of a section when dragging items, and only reveals
 * itself when you drag a primitive the edge of the section").
 *
 * A card picked up shows both sides' bands, thin strips at the section's very edges (2026-12-13, Josh: "docking to the
 * left or right should be at the edges of the section. The grid layout should reveal both zones when picking up an
 * image"). Carried into one (the section's margin, outside its cells), that side's place appears, drawn where the card would actually
 * stand (store.dockPreview lays the section out as if it were there: the section's height, scaled to it); letting
 * go there docks it. Out of the band the guide is gone again and the card floats where it is let go. Back into the
 * flow is the card's menu ("Dock into the section"), not a place to aim at.
 *
 * The state is one guide at a time, outside React: the section that owns it draws it (components/DockGuides.tsx).
 */

import { useSyncExternalStore } from "react";
import { CONTENT_PAD, dockPreview, type DockRect } from "../state/store";
import { getUi } from "../state/ui";

export type DockZone = "left" | "right";

export interface DockGuide {
  id: string;
  sectionId: string;
  left: DockRect;
  right: DockRect;
  over: DockZone | null;
  /** the scale the section's content is drawn at on screen (the bands are EDGE_PX on screen) */
  scale: number;
}

let guide: DockGuide | null = null;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

/** the guide a section draws: its own while the card is in an edge's band, else none */
export function useDockGuide(sectionId: string): DockGuide | null {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => (guide && guide.sectionId === sectionId ? guide : null),
  );
}

/**
 * The band along each side: the section's own margin, outside its cells (2026-12-13: a card picked up by its grip and
 * put in the first column had the pointer inside a band drawn over the cells, and docked instead of landing).
 */
export const edgeBand = (_roomW: number, _scale = 1) => CONTENT_PAD;

/** which side a point in the section's content is at the edge of: past the room's left or right edge, in its margin (pure) */
export function zoneAt(g: Pick<DockGuide, "left" | "right">, x: number, _scale = 1): DockZone | null {
  const roomW = g.right.x + g.right.w;
  if (x < 0) return "left";
  if (x > roomW) return "right";
  return null;
}

/** The carried card moved: `anchor` is its own root (inside its section's content). Says which edge it is at (null: none). */
export function dockHover(id: string, clientX: number, _clientY: number, anchor: HTMLElement | null): DockZone | null {
  if (getUi().role === "viewer") return null;
  const content = anchor?.closest<HTMLElement>(".section-content");
  if (!anchor || !content) return (dockClear(), null);
  if (!guide || guide.id !== id) {
    const p = dockPreview(id);
    if (!p) return null;
    guide = { id, sectionId: p.sectionId, left: p.left, right: p.right, over: null, scale: 1 };
  }
  // the scale the content is drawn at on screen: the card's root is laid out in content px
  const s = anchor.offsetWidth ? anchor.getBoundingClientRect().width / anchor.offsetWidth : 1;
  const r = content.getBoundingClientRect();
  const over = zoneAt(guide, (clientX - r.left) / (s || 1) - CONTENT_PAD, s || 1);
  if (over !== guide.over || Math.abs(guide.scale - (s || 1)) > 1e-3) {
    guide = { ...guide, over, scale: s || 1 };
    tell();
  }
  return over;
}

/** the card was let go: the place it was over (null: none), and the guide goes */
export function dockDrop(): DockZone | null {
  const over = guide?.over ?? null;
  dockClear();
  return over;
}

export function dockClear() {
  if (!guide) return;
  guide = null;
  tell();
}
