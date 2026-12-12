/**
 * The organized grid, drawn (2026-12-11, Josh: "the grid board … should have some visualization of the grid and how
 * it organizes and will organize"): in the section's own content, under its cards, each shelf the flow has packed as
 * a faint band across the room it wraps in, the edge it wraps at, and the slot the next card will take. Derived from
 * the flow itself (store.sectionFlow().lattice), so it can't say anything the layout doesn't do.
 */

import { CONTENT_PAD, type FlowLattice as Lattice } from "../state/store";

export function FlowLattice({ lattice, height }: { lattice: Lattice; height: number }) {
  const { x0, limit, shelves, next } = lattice;
  const w = Math.max(0, limit - x0);
  return (
    <div className="flow-lattice" aria-hidden data-flow-lattice={shelves.length}>
      {shelves.map((s, i) => (
        <div key={i} className="flow-shelf" style={{ left: CONTENT_PAD + x0, top: CONTENT_PAD + s.y, width: w, height: s.h }} />
      ))}
      <div className="flow-edge" style={{ left: CONTENT_PAD + limit, top: CONTENT_PAD, height: Math.max(0, height - CONTENT_PAD * 2) }} />
      <div className="flow-next" style={{ left: CONTENT_PAD + next.x, top: CONTENT_PAD + next.y, width: next.w, height: next.h }} data-flow-next>
        <span className="flow-next-name">Next card</span>
      </div>
    </div>
  );
}
