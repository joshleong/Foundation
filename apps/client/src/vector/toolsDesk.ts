/** What a tool is handed: the sheet as it stands on the screen, and the ways to follow a pointer and to write. */
import { useEffect, useRef, useState, type PointerEvent as Press, type RefObject } from "react";
import type { VectorBox, VectorNode, vectorPlaces } from "@foundation/protocol";
import type { Change } from "./edit";
import type { Pt } from "./path";

export interface View {
  k: number;
  x: number;
  y: number;
}
/** what a gesture shows before it is written */
export interface Draft {
  put: VectorNode[];
  /** shapes not there while it shows (a dial turned down draws fewer) */
  drop?: string[];
  lines?: Array<{ x?: number; y?: number }>;
}
export interface Desk {
  /** the board's shapes, without what a gesture is showing */
  nodes: VectorNode[];
  /** the board's shapes at this moment, for what ends after the screen has moved on */
  live(): VectorNode[];
  places: ReturnType<typeof vectorPlaces>;
  view: View;
  sheet: VectorBox;
  stage: RefObject<HTMLDivElement | null>;
  /** Space is held: what is being placed moves instead */
  space: RefObject<boolean>;
  /** a press, in the sheet's own space, and back to the screen */
  at(e: { clientX: number; clientY: number }): Pt;
  screen(p: Pt): Pt;
  /** follow the pointer until it lets go; `done(false)` when the press was taken away */
  drag(e: Press, move: (e: PointerEvent) => void, done: (kept: boolean) => void): void;
  /** a gesture on shapes, from 3 px on; written once, on release */
  gesture(e: Press, make: (to: Pt, e: PointerEvent) => Draft | null, after?: (moved: boolean) => void): void;
  write(c: Change): boolean;
  pick(ids: string[]): void;
}

export interface Hover {
  p: Pt;
  alt: boolean;
  /** a button is down: a gesture has the pointer */
  down: boolean;
}
/** where the pointer is over the sheet. It is the caller's own state, so a move draws that alone and never the drawing */
export function useHover(desk: Desk): Hover | null {
  const [hover, setHover] = useState<Hover | null>(null);
  const at = useRef(desk.at);
  at.current = desk.at;
  const { stage } = desk;
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const move = (e: PointerEvent) => setHover({ p: at.current(e), alt: e.altKey, down: e.buttons !== 0 });
    const leave = () => setHover(null);
    const key = (e: KeyboardEvent) => e.key === "Alt" && setHover((h) => h && { ...h, alt: e.type === "keydown" });
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", move);
    el.addEventListener("pointerup", move);
    el.addEventListener("pointerleave", leave);
    // heard first: the editor keeps its keys from the grid under it
    addEventListener("keydown", key, true);
    addEventListener("keyup", key, true);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", move);
      el.removeEventListener("pointerup", move);
      el.removeEventListener("pointerleave", leave);
      removeEventListener("keydown", key, true);
      removeEventListener("keyup", key, true);
    };
  }, [stage]);
  return hover;
}
