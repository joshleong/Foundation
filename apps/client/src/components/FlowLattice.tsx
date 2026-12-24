/**
 * A Grid section's cells, drawn (2026-12-12, Josh: "The grid system I think should be visualized as an actual grid of
 * possible locations where you can place an item, and show the placement"; 2026-12-13: "perhaps I should be able to
 * place them in those grid slots, and re-size them accordingly").
 *
 * In the section's own content, under its cards, and cut at its body (2026-12-15, Josh: "it should be more part of the
 * section"). While a card is carried or pulled larger, where it will land: its outline, held by threads drawn between
 * the paper's own dots (DotThreads.tsx; 2026-12-22, Josh: "drawing the lines in an animated way between the dots as you
 * move around, instead of creating the new grid"). The cells themselves show only while they are being chosen: the
 * lines between them, down to the section's foot, and where a new note goes. All of it is the section's own
 * answer (store.sectionFlow, lib/cellGrid.ts), so it can't say anything the cells don't do. It shows only while a card
 * is carried, the layout is being set or the pointer is on Grid (App.css .flow-lattice).
 */

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { CONTENT_PAD, type FlowLattice as Lattice } from "../state/store";
import { DotThreads } from "./DotThreads";
import "./section-layout.css";

export function FlowLattice({ lattice, height, width, shown }: {
  lattice: Lattice;
  height: number;
  /** the section body's width in content px: given, the lattice is cut there and at `height`, landing and all */
  width?: number;
  /** drawn whatever the section is doing (#/design) */
  shown?: boolean;
}) {
  const { grid, carry } = lattice;
  // only a Grid section has cells to draw and a next place; Flow and Free show where the carried card lands, alone
  const cells = lattice.mode === "grid";
  const next = cells ? lattice.next : null;
  const pitch = grid.cell + grid.gap;
  const foot = Math.max(0, height - CONTENT_PAD * 2);
  // whole rows of cells down to the foot (the last one cut by it, as a card there would be)
  const rows = Math.max(1, Math.ceil((foot + grid.gap) / pitch));
  return (
    <div
      className={"flow-lattice is-" + lattice.mode + (carry ? " is-carrying" : "") + (lattice.sizing ? " is-sizing" : "") + (shown ? " is-shown" : "") + (width ? " is-cut" : "")}
      style={width ? { width, height } : undefined}
      aria-hidden
      data-flow-cols={grid.cols}
      data-flow-cell={Math.round(grid.cell)}
    >
      <DotThreads land={carry && { x: CONTENT_PAD + carry.x, y: CONTENT_PAD + carry.y, w: carry.w, h: carry.h }} />
      {cells && !carry && (
        // a line down the middle of every gap, the outer ones half a gap outside the cells
        <div
          className="flow-lines"
          style={{
            left: CONTENT_PAD + grid.x0 - grid.gap / 2,
            top: CONTENT_PAD - grid.gap / 2,
            width: grid.cols * pitch + 1,
            height: Math.min(rows * pitch, foot + grid.gap) + 1,
            maskSize: `${pitch}px ${pitch}px`,
            WebkitMaskSize: `${pitch}px ${pitch}px`,
          }}
        />
      )}
      {carry ? (
        <Landing carry={carry} from={!lattice.sizing}>
          {(!cells || lattice.sizing) && <span className="flow-next-name">{lattice.sizing ? "Snaps to these cells" : "Lands here"}</span>}
        </Landing>
      ) : (
        next &&
        next.y < foot && cells && (
          <div key="next" className="flow-next" style={{ left: CONTENT_PAD + next.x, top: CONTENT_PAD + next.y, width: next.w, height: Math.min(next.h, foot - next.y) }} data-flow-next>
            <span className="flow-next-name">Next card</span>
          </div>
        )
      )}
    </div>
  );
}

/**
 * Where the carried card lands. It starts as the outline of the card in the hand and goes from there to the place
 * (2026-12-14, Josh: "it should animate from the object that i'm lifting up, as it telegraphs it's movement to the
 * spot"); after that it glides from each place to the next (App.css .flow-carry). Its own element, never the next
 * card's reused: that one sat at the section's corner and the outline flew in from there.
 */
function Landing({ carry, children, from }: { carry: NonNullable<Lattice["carry"]>; children: ReactNode; from: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    // the card in the hand: its copy when it is carried between sections (lib/carry.ts), else the card itself
    const held = from ? document.querySelector<HTMLElement>(".carry-ghost") ?? document.querySelector<HTMLElement>(".section-content .dragging") : null;
    if (!el || !host || !held || typeof el.animate !== "function") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const h = host.getBoundingClientRect();
    const r = held.getBoundingClientRect();
    // screen px to the section's own (it may be drawn smaller than it is)
    const k = host.offsetWidth ? h.width / host.offsetWidth : 1;
    if (!k || !r.width || !r.height) return;
    const css = getComputedStyle(el);
    // from a keyframe only: it ends on the outline's own transform, wherever that has gone by then
    el.animate([{ transform: `translate(${(r.left - h.left) / k}px, ${(r.top - h.top) / k}px) scale(${r.width / k / Math.max(1, el.offsetWidth)}, ${r.height / k / Math.max(1, el.offsetHeight)})`, opacity: 0.4 }], {
      duration: parseFloat(css.getPropertyValue("--dur-land")) || 240,
      easing: css.getPropertyValue("--ease-land").trim() || "ease-out",
    });
  }, [from]);
  return (
    <div ref={ref} className="flow-carry" style={{ width: carry.w, height: carry.h, transform: `translate(${CONTENT_PAD + carry.x}px, ${CONTENT_PAD + carry.y}px)` }} data-flow-carry>
      {children}
    </div>
  );
}
