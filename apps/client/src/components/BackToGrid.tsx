/**
 * The way back to the grid, said the same on everything that covers it (DESIGN §5 "Way back", 2026-12-09): a pill
 * with an arrow coming down into a grid and the words, Esc on its tip. What it does is the overlay's own close; the Esc, the keyboard's return
 * and the order overlays leave in are lib/wayBack.ts.
 */

import type { Ref } from "react";
import { MenuGlyph } from "./menuGlyphs";
import "./menu-glyphs.css";
import "./way-back.css";

export function BackToGrid({ onClick, ref, ...data }: { onClick(): void; ref?: Ref<HTMLButtonElement> } & { [k: `data-${string}`]: string | boolean | undefined }) {
  return (
    <button ref={ref} type="button" className="f-pill way-back" onClick={onClick} data-way-back data-tip="Back to the grid, as you left it" data-kbd="Esc" {...data}>
      <MenuGlyph mark="toGrid" /> Back to the grid
    </button>
  );
}
