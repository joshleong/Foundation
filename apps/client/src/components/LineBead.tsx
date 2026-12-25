/**
 * The + on a section line (2026-12-23, the owner: "a section should be put between sections"): a section goes right
 * there, between the two neighbours, and what is past the line slides along (store.ts addSectionOnLine).
 *
 * One bead stands on the lit line a little way from the pointer and stays put while the pointer comes to it, clear of
 * the knob that drags the line. Where the line runs on past these two neighbours a second one puts a low section
 * across all of it: a band between one part of the grid and the next. Resting on either lights the stretch of road
 * the new section would open in, so what it does is seen before it's pressed.
 *
 * It is drawn in the line's own grab area (GridGutters), in screen px at any zoom. Never drawn for a viewer.
 */

import { useState, type CSSProperties } from "react";
import "./line-bead.css";

type Axis = "col" | "row";
type What = "here" | "across";

export function LineBead({
  axis,
  at,
  zoom,
  road,
  here,
  across,
  kept,
  onAdd,
}: {
  axis: Axis;
  /** along the grab area, world px */
  at: number;
  zoom: number;
  /** the room between the sections either side, world px */
  road: number;
  /** what each would take, along the grab area, world px; `across` only where it is more than `here` */
  here: { from: number; size: number };
  across: { from: number; size: number } | null;
  /** its line is picked: it stays, and the keys work */
  kept: boolean;
  onAdd: (what: What) => void;
}) {
  const [over, setOver] = useState<What | null>(null);
  const col = axis === "col";
  const ghost = over === "across" ? across : over === "here" ? here : null;
  const bead = (what: What, label: string, keys: string) => (
    <button
      type="button"
      className={`line-bead-add is-${what}`}
      data-line-add={what}
      aria-label={label}
      title={kept ? `${label} · ${keys}` : label}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerEnter={() => setOver(what)}
      onPointerLeave={() => setOver(null)}
      onFocus={() => setOver(what)}
      onBlur={() => setOver(null)}
      onClick={(e) => {
        e.stopPropagation();
        onAdd(what);
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden>
        {what === "here" ? <path d="M8 3.5v9M3.5 8h9" /> : <path d={col ? "M8 2v12M5.5 4.5 8 2l2.5 2.5M5.5 11.5 8 14l2.5-2.5" : "M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5"} />}
      </svg>
    </button>
  );
  return (
    <>
      {ghost && (
        <div
          className="line-bead-ghost"
          style={col ? { top: ghost.from, height: ghost.size, width: road, left: `calc(50% - ${road / 2}px)` } : { left: ghost.from, width: ghost.size, height: road, top: `calc(50% - ${road / 2}px)` }}
        />
      )}
      <div className={`line-bead line-bead-${axis}${kept ? " is-kept" : ""}`} style={{ [col ? "top" : "left"]: at, "--px": `${1 / zoom}px` } as CSSProperties}>
        {bead("here", col ? "Add a section between these two columns" : "Add a section between these two rows", "Enter")}
        {across && bead("across", col ? "Add a section the whole height of this line" : "Add a section the whole width of this line", "Shift+Enter")}
      </div>
    </>
  );
}
