import type { ReactNode } from "react";

/** a tool on the ribbon: its mark in a place as wide as every other's, and its name (shown where there is room for it) */
export function RibbonFace({ glyph, word }: { glyph: ReactNode; word: string }) {
  return (
    <>
      <span className="sec-tool-glyph" aria-hidden>{glyph}</span>
      <span className="sec-tool-word">{word}</span>
    </>
  );
}
