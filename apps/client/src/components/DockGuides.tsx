/**
 * The side a carried card would dock to, drawn in the section's own content (so it is the size the card would be
 * there). Only the side whose edge the card is at, and only while it is there (lib/dockGuide.ts).
 */

import { CONTENT_PAD } from "../state/store";
import type { DockGuide, DockZone } from "../lib/dockGuide";

const NAME: Record<DockZone, string> = { left: "Dock left", right: "Dock right" };

export function DockGuides({ guide }: { guide: DockGuide }) {
  const zones: DockZone[] = guide.over ? [guide.over] : [];
  return (
    <div className="dock-guides" aria-hidden data-dock-guides={guide.over ?? ""}>
      {zones.map((z) => {
        const r = guide[z]!;
        return (
          <div key={z} className={`dock-guide is-${z}${guide.over === z ? " is-over" : ""}`} style={{ left: CONTENT_PAD + r.x, top: CONTENT_PAD + r.y, width: r.w, height: r.h }} data-dock-zone={z}>
            <span className="dock-guide-name">{NAME[z]}</span>
          </div>
        );
      })}
    </div>
  );
}
