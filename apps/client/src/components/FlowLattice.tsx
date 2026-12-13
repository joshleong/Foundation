/**
 * The organized grid, drawn (2026-12-11, Josh: "the grid board … should have some visualization of the grid and how
 * it organizes and will organize"; 2026-12-12: "The grid layout can be better visualized in terms of the other rows
 * underneath as well, I don't see a ghost of the place where the object will land or the flow system").
 *
 * In the section's own content, under its cards: each shelf the flow has packed, a faint band across the room it
 * wraps in; the slot the next card will take, and the slots the cards after it would take, numbered in the order
 * they fill, the rest of the row and then the rows below, down to the section's foot (Josh, 2026-12-12: "I'd like to
 * see the other rows where it can flow into as well"); the thread the flow reads along (left to right, then back to
 * the start of the next row); and the edge it wraps at. While a card is carried in the section, the place it would
 * land is a ghost the others have made room for. All of it is the flow's own answer (store.sectionFlow().lattice), so it can't say anything the layout doesn't do.
 */

import { CONTENT_PAD, FLOW_GAP, type FlowLattice as Lattice } from "../state/store";

export function FlowLattice({ lattice, height }: { lattice: Lattice; height: number }) {
  const { x0, limit, shelves, next, slots, carry } = lattice;
  const w = Math.max(0, limit - x0);
  const foot = Math.max(0, height - CONTENT_PAD * 2);
  // the slots that start above the foot (the last row cut off by it, as a card there would be)
  const open = [next, ...slots].filter((p) => p.y < foot);
  // the rows the thread runs along: the shelves packed, then each row of slots that starts one
  const rows = shelves.map((s) => ({ y: s.y, h: s.h }));
  for (const p of open) {
    const last = rows[rows.length - 1];
    if (!last || p.y > last.y + 1) rows.push({ y: p.y, h: next.h });
  }
  let d = "";
  rows.forEach((r, i) => {
    const mid = r.y + r.h / 2;
    const gap = r.y + r.h + FLOW_GAP / 2;
    d += `${i ? "L" : "M"}${x0 + 12} ${mid}H${limit - 12}`;
    const n = rows[i + 1];
    if (n) d += `C${limit + 6} ${mid} ${limit + 6} ${gap} ${limit - 24} ${gap}H${x0 + 24}C${x0 - 6} ${gap} ${x0 - 6} ${n.y + n.h / 2} ${x0 + 12} ${n.y + n.h / 2}`;
  });
  const bottom = rows.length ? Math.min(foot, rows[rows.length - 1].y + rows[rows.length - 1].h) : 0;
  return (
    <div className={"flow-lattice" + (carry ? " is-carrying" : "")} aria-hidden data-flow-lattice={shelves.length} data-flow-rows={rows.length} data-flow-slots={open.length}>
      {shelves.map((r, i) => (
        <div key={i} className="flow-shelf" style={{ left: CONTENT_PAD + x0, top: CONTENT_PAD + r.y, width: w, height: r.h }} />
      ))}
      {/* where the cards after the next one go, numbered in the order they fill */}
      {open.slice(carry ? 0 : 1).map((p, i) => (
        <div key={i} className="flow-slot" style={{ left: CONTENT_PAD + p.x, top: CONTENT_PAD + p.y, width: next.w, height: Math.min(next.h, foot - p.y) }} data-flow-slot>
          <span className="flow-slot-n">{i + (carry ? 1 : 2)}</span>
        </div>
      ))}
      <svg className="flow-thread" style={{ left: CONTENT_PAD, top: CONTENT_PAD }} width={limit + 24} height={Math.max(foot, bottom)}>
        <path d={d} />
      </svg>
      <div className="flow-edge" style={{ left: CONTENT_PAD + limit, top: CONTENT_PAD, height: foot }} />
      {carry ? (
        // it glides to each new place (transform only: the compositor's)
        <div className="flow-carry" style={{ width: carry.w, height: carry.h, transform: `translate(${CONTENT_PAD + carry.x}px, ${CONTENT_PAD + carry.y}px)` }} data-flow-carry>
          <span className="flow-next-name">Lands here</span>
        </div>
      ) : (
        next.y < foot && (
          <div className="flow-next" style={{ left: CONTENT_PAD + next.x, top: CONTENT_PAD + next.y, width: next.w, height: Math.min(next.h, foot - next.y) }} data-flow-next>
            <span className="flow-next-name">Next card</span>
          </div>
        )
      )}
    </div>
  );
}
