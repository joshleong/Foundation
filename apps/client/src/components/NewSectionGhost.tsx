/**
 * What a + on the grid would make, shown before it is pressed (2026-12-28, Josh: "project a little bit better as to
 * what it's going to do"): the new section itself, at its own size where it would stand, opening out of the line or
 * the edge the + is on, with its place, its size and what it starts with, and which way the ones past it move.
 *
 * Drawn on the grid in the grid's px, its words at one size on the screen (`--px`, one screen px at this zoom). It
 * takes no pointer. The + on a section line (LineBead.tsx) and the four on a section's edges (SectionView.tsx) share it.
 */
import type { CSSProperties } from "react";
import { colName } from "../lib/gridLines";
import type { AddSide } from "./SectionStartPicker";
import "./new-section-ghost.css";

export interface GhostSpan { c0: number; c1: number; r0: number; r1: number }

/** where a section is, as its header says it: "B2", or "B2:C3" */
export function sectionPlace(s: GhostSpan): string {
  const one = `${colName(s.c0)}${s.r0 + 1}`;
  return s.c1 !== s.c0 || s.r1 !== s.r0 ? `${one}:${colName(s.c1)}${s.r1 + 1}` : one;
}

const MOVES: Record<AddSide, string> = { right: "→", below: "↓", left: "→", above: "↓" };

export function NewSectionGhost({ side, box, zoom, span, name = "New section", starts, pushes }: {
  /** the way it opens out */
  side: AddSide;
  /** its face, in the px of whatever it is drawn in */
  box: { left: number; top: number; width: number; height: number };
  zoom: number;
  span: GhostSpan;
  name?: string;
  /** what it starts with ("empty", "a table") */
  starts: string;
  /** there are sections past it, and they slide along */
  pushes: boolean;
}) {
  const seen = { w: box.width * zoom, h: box.height * zoom };
  // a low band has room for one line, a sliver for none
  // (beside a section the words stand clear above its +, which takes height)
  const room = seen.h < 24 || seen.w < 70 ? "none" : seen.h < (side === "right" || side === "left" ? 240 : 84) || seen.w < 210 ? "line" : "all";
  const face = { ...box, "--px": `${1 / zoom}px` } as CSSProperties;
  return (
    <div className="new-section-ghost" data-new-section={side} data-room={room} aria-hidden style={face}>
      {room !== "none" && (
        <span className="nsg-words">
          <b>{name}</b>
          <span className="nsg-place">{sectionPlace(span)}</span>
          {room === "all" && (
            <span className="nsg-more">
              {Math.round(box.width)} × {Math.round(box.height)}, starts {starts}
            </span>
          )}
        </span>
      )}
      {pushes && room === "all" && <span className="nsg-moves">The rest moves along {MOVES[side]}</span>}
    </div>
  );
}
