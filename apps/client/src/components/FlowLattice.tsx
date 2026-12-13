/**
 * The organized grid, drawn (2026-12-11, Josh: "the grid board … should have some visualization of the grid and how
 * it organizes and will organize"; 2026-12-12: "The grid layout can be better visualized in terms of the other rows
 * underneath as well, I don't see a ghost of the place where the object will land or the flow system"; and "The grid
 * system I think should be visualized as an actual grid of possible locations where you can place an item").
 *
 * In the section's own content, under its cards: each line the flow has filled (a shelf across, or a column down), a
 * faint band; the equal tracks the room is cut into, when its layout sets columns; the slot the next card will take,
 * and the slots the cards after it would take, numbered in the order they fill, down to the section's foot; the thread
 * the flow reads along (along a shelf and back to the start of the next, or down a column and up to the top of the
 * next); and the edge it wraps at. While a card is carried in the section, the place it would land is a ghost the
 * others have made room for. All of it is the flow's own answer (store.sectionFlow().lattice, lib/flowLayout.ts), so
 * it can't say anything the layout doesn't do.
 */

import { CONTENT_PAD, type FlowLattice as Lattice } from "../state/store";
import "./section-layout.css";

export function FlowLattice({ lattice, height, shown }: { lattice: Lattice; height: number; /** drawn whatever the section is doing (#/design) */ shown?: boolean }) {
  const { x0, limit, dir, gap, lines, tracks, slot, next, slots, carry } = lattice;
  const down = dir === "column";
  const wall = down && tracks.length > 0;
  const foot = Math.max(0, height - CONTENT_PAD * 2);
  // the places that start above the foot (the last row cut off by it, as a card there would be)
  const open = [...(next ? [{ ...next, n: 1 }] : []), ...slots].filter((p) => p.y < foot);
  // the lines the thread runs along: the ones filled, then each line of places that starts one
  const runs = lines.map((r) => ({ ...r }));
  for (const p of open) {
    const last = runs[runs.length - 1];
    const starts = down ? !last || p.x > last.x + last.w : !last || p.y > last.y + last.h;
    if (starts) runs.push(down ? { x: p.x, y: 0, w: slot.w, h: foot } : { x: x0, y: p.y, w: limit - x0, h: slot.h });
  }
  let d = "";
  runs.forEach((r, i) => {
    const n = runs[i + 1];
    if (down) {
      // down the middle of a column, then over the top to the next
      const mid = r.x + r.w / 2;
      const bottom = Math.min(foot, r.y + r.h) - 12;
      d += `${i ? "L" : "M"}${mid} 12V${bottom}`;
      if (n) {
        const gx = r.x + r.w + gap / 2;
        const nm = n.x + n.w / 2;
        d += `C${mid} ${bottom + 18} ${gx} ${bottom + 18} ${gx} ${bottom - 12}V24C${gx} -6 ${nm} -6 ${nm} 12`;
      }
      return;
    }
    const mid = r.y + r.h / 2;
    const under = r.y + r.h + gap / 2;
    d += `${i ? "L" : "M"}${x0 + 12} ${mid}H${limit - 12}`;
    if (n) d += `C${limit + 6} ${mid} ${limit + 6} ${under} ${limit - 24} ${under}H${x0 + 24}C${x0 - 6} ${under} ${x0 - 6} ${n.y + n.h / 2} ${x0 + 12} ${n.y + n.h / 2}`;
  });
  const reach = runs.reduce((m, r) => Math.max(m, r.x + r.w), limit);
  // while a card is carried its ghost says where it goes: the next card's place is a numbered one like the rest
  const numbered = carry ? open : open.filter((p) => p.n !== 1);
  return (
    <div
      className={"flow-lattice" + (carry ? " is-carrying" : "") + (shown ? " is-shown" : "")}
      aria-hidden
      data-flow-lattice={lines.length}
      data-flow-dir={dir}
      data-flow-tracks={tracks.length}
      data-flow-rows={runs.length}
      data-flow-slots={open.length}
    >
      {/* the equal tracks, when the layout sets columns: the places a card can start */}
      {tracks.map((t, i) => (
        <div key={"t" + i} className="flow-track" style={{ left: CONTENT_PAD + t.x, top: CONTENT_PAD, width: t.w, height: foot }} data-flow-track />
      ))}
      {/* on a wall the lines are its tracks, drawn already */}
      {!wall &&
        lines.map((r, i) => (
          <div key={i} className="flow-shelf" style={{ left: CONTENT_PAD + r.x, top: CONTENT_PAD + r.y, width: r.w, height: Math.min(r.h, Math.max(0, foot - r.y)) }} />
        ))}
      {/* where the cards after the next one go, numbered in the order they fill */}
      {numbered.map((p) => (
        <div key={p.n} className="flow-slot" style={{ left: CONTENT_PAD + p.x, top: CONTENT_PAD + p.y, width: slot.w, height: Math.min(slot.h, foot - p.y) }} data-flow-slot>
          <span className="flow-slot-n">{p.n}</span>
        </div>
      ))}
      {/* a wall fills its shortest track: no line reads through it */}
      {!wall && (
        <svg className="flow-thread" style={{ left: CONTENT_PAD, top: CONTENT_PAD }} width={reach + 24} height={foot}>
          <path d={d} />
        </svg>
      )}
      {down ? (
        <div className="flow-edge is-foot" style={{ left: CONTENT_PAD + x0, top: CONTENT_PAD + foot, width: Math.max(0, reach - x0) }} />
      ) : (
        <div className="flow-edge" style={{ left: CONTENT_PAD + limit, top: CONTENT_PAD, height: foot }} />
      )}
      {carry ? (
        // it glides to each new place (transform only: the compositor's)
        <div className="flow-carry" style={{ width: carry.w, height: carry.h, transform: `translate(${CONTENT_PAD + carry.x}px, ${CONTENT_PAD + carry.y}px)` }} data-flow-carry>
          <span className="flow-next-name">Lands here</span>
        </div>
      ) : (
        next &&
        next.y < foot && (
          <div className="flow-next" style={{ left: CONTENT_PAD + next.x, top: CONTENT_PAD + next.y, width: next.w, height: Math.min(next.h, foot - next.y) }} data-flow-next>
            <span className="flow-next-name">Next card</span>
          </div>
        )
      )}
    </div>
  );
}
