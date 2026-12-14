/**
 * The sides a carried card can dock to, drawn in the section's own content (lib/dockGuide.ts): while it is carried,
 * both bands at the section's very edges, thin and quiet; at one, that side's place, the size the card would be there.
 */

import { CONTENT_PAD } from "../state/store";
import { edgeBand, type DockGuide, type DockZone } from "../lib/dockGuide";

const NAME: Record<DockZone, string> = { left: "Dock left", right: "Dock right" };

export function DockGuides({ guide }: { guide: DockGuide }) {
  const zones: DockZone[] = guide.over ? [guide.over] : [];
  const roomW = guide.right.x + guide.right.w;
  const band = edgeBand(roomW, guide.scale);
  const tall = Math.max(guide.left.h, guide.right.h);
  return (
    <div className="dock-guides" aria-hidden data-dock-guides={guide.over ?? ""}>
      {(["left", "right"] as const)
        .filter((z) => z !== guide.over)
        .map((z) => (
          <div key={"band-" + z} className={`dock-band is-${z}`} style={{ left: z === "left" ? 0 : CONTENT_PAD + roomW, top: CONTENT_PAD, width: band, height: tall }} data-dock-band={z}>
            <span className="dock-band-name">{NAME[z]}</span>
          </div>
        ))}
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
