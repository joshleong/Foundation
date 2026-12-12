/**
 * The organized grid, drawn (2026-12-11, Josh: "the grid board … should have some visualization of the grid and how
 * it organizes and will organize"; 2026-12-12: "The grid layout can be better visualized in terms of the other rows
 * underneath as well, I don't see a ghost of the place where the object will land or the flow system").
 *
 * In the section's own content, under its cards: each shelf the flow has packed, a faint band across the room it
 * wraps in; the rows still to come below them, ruled down to the section's foot; the thread the flow reads along
 * (left to right, then back to the start of the next row); the edge it wraps at; and the slot the next card will
 * take. While a card is carried in the section, the place it would land is a ghost the others have made room for.
 * All of it is the flow's own answer (store.sectionFlow().lattice), so it can't say anything the layout doesn't do.
 */

import { CONTENT_PAD, FLOW_GAP, NOTE_H, type FlowLattice as Lattice } from "../state/store";

/** the most rows still to come that are ruled (a tall section doesn't draw a ladder) */
const MORE_ROWS = 8;

export function FlowLattice({ lattice, height }: { lattice: Lattice; height: number }) {
  const { x0, limit, shelves, next, carry } = lattice;
  const w = Math.max(0, limit - x0);
  const foot = Math.max(0, height - CONTENT_PAD * 2);
  // the rows: the shelves packed, the next card's own if it starts one, then the rows still to come, a note tall
  const rows = shelves.map((s) => ({ y: s.y, h: s.h, more: false }));
  const last = rows[rows.length - 1];
  if (!carry && (!last || next.y > last.y + 1)) rows.push({ y: next.y, h: next.h, more: true });
  let y = rows.length ? rows[rows.length - 1].y + rows[rows.length - 1].h + FLOW_GAP : 0;
  // down to the section's foot, the last one cut off by it as a card there would be
  for (let i = 0; i < MORE_ROWS && y + FLOW_GAP <= foot; i++) {
    rows.push({ y, h: NOTE_H, more: true });
    y += NOTE_H + FLOW_GAP;
  }
  // the thread: along each row, then back to the start of the one below
  let d = "";
  rows.forEach((r, i) => {
    const mid = r.y + r.h / 2;
    d += `${i ? "L" : "M"}${x0 + 12} ${mid}H${limit - 12}`;
    const n = rows[i + 1];
    if (n) d += `C${limit + 6} ${mid} ${limit + 6} ${r.y + r.h + FLOW_GAP / 2} ${limit - 24} ${r.y + r.h + FLOW_GAP / 2}H${x0 + 24}C${x0 - 6} ${r.y + r.h + FLOW_GAP / 2} ${x0 - 6} ${n.y + n.h / 2} ${x0 + 12} ${n.y + n.h / 2}`;
  });
  return (
    <div className={"flow-lattice" + (carry ? " is-carrying" : "")} aria-hidden data-flow-lattice={shelves.length} data-flow-rows={rows.length}>
      {rows.map((r, i) => (
        <div key={i} className={"flow-shelf" + (r.more ? " is-more" : "")} style={{ left: CONTENT_PAD + x0, top: CONTENT_PAD + r.y, width: w, height: r.h }} />
      ))}
      <svg className="flow-thread" style={{ left: CONTENT_PAD, top: CONTENT_PAD }} width={limit + 24} height={Math.max(foot, y)}>
        <path d={d} />
      </svg>
      <div className="flow-edge" style={{ left: CONTENT_PAD + limit, top: CONTENT_PAD, height: foot }} />
      {carry ? (
        // it glides to each new place (transform only: the compositor's)
        <div className="flow-carry" style={{ width: carry.w, height: carry.h, transform: `translate(${CONTENT_PAD + carry.x}px, ${CONTENT_PAD + carry.y}px)` }} data-flow-carry>
          <span className="flow-next-name">Lands here</span>
        </div>
      ) : (
        <div className="flow-next" style={{ left: CONTENT_PAD + next.x, top: CONTENT_PAD + next.y, width: next.w, height: next.h }} data-flow-next>
          <span className="flow-next-name">Next card</span>
        </div>
      )}
    </div>
  );
}
