/**
 * Docking a carried card to a side of its section (2026-12-04), at the section's edges only (2026-12-09, Josh: "I'd
 * prefer for it to be something that is really at the edges of a section when dragging items, and only reveals
 * itself when you drag a primitive the edge of the section").
 *
 * A card picked up shows nothing. Carried into the thin band along its section's left or right edge (EDGE_PX on
 * screen, never more than an eighth of the section), that side's place appears, drawn where the card would actually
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
    () => (guide && guide.over && guide.sectionId === sectionId ? guide : null),
  );
}

/** how near a side edge, on screen, the pointer has to come */
export const EDGE_PX = 36;

/** the band along each side edge, in content px at the scale the section is drawn at: EDGE_PX on screen, an eighth of the section at most */
export const edgeBand = (roomW: number, scale = 1) => Math.min(EDGE_PX / Math.max(0.05, scale), roomW * 0.125);

/** which side a point in the section's content is at the edge of (pure) */
export function zoneAt(g: Pick<DockGuide, "left" | "right">, x: number, scale = 1): DockZone | null {
  const roomW = g.right.x + g.right.w;
  const band = edgeBand(roomW, scale);
  if (x < band) return "left";
  if (x > roomW - band) return "right";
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
    guide = { id, sectionId: p.sectionId, left: p.left, right: p.right, over: null };
  }
  // the scale the content is drawn at on screen: the card's root is laid out in content px
  const s = anchor.offsetWidth ? anchor.getBoundingClientRect().width / anchor.offsetWidth : 1;
  const r = content.getBoundingClientRect();
  const over = zoneAt(guide, (clientX - r.left) / (s || 1) - CONTENT_PAD, s || 1);
  if (over !== guide.over) {
    guide = { ...guide, over };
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
