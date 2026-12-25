/**
 * Wire chips that would lie on each other (2026-12-17; the swarms' grids of 2026-12-09 at a fitted view): every chip
 * rides its wire at one size on screen, so at a fitted view the chips of wires that run side by side piled up and
 * covered each other's words. Which chip keeps its words is decided here, from every shown chip's box on the paper:
 * the most important first, and a chip whose words would touch one already kept folds to its dot, which keeps the
 * wire's tone and says there is more on roll-over.
 */

export interface ChipBox {
  id: string;
  /** its box on the paper: the words' pill, not the anchor */
  x: number;
  y: number;
  w: number;
  h: number;
  /** what it has to say: a wire pointed at first, then one with news (working, waiting, failed), then a value just in */
  rank: number;
}

const touches = (a: ChipBox, b: ChipBox, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** the chips that fold to their dot: kept in rank order (ties by where they sit, so a pan never swaps them), each kept one owning its box */
export function foldedChips(boxes: ChipBox[], gap = 0): Set<string> {
  const order = [...boxes].sort((a, b) => b.rank - a.rank || a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  const kept: ChipBox[] = [];
  const folded = new Set<string>();
  for (const c of order) {
    if (kept.some((k) => touches(c, k, gap))) folded.add(c.id);
    else kept.push(c);
  }
  return folded;
}

/** a card's face or a section's name row, on the paper */
export interface PaperRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The chips whose words would lie on a card or on a section's name row (2026-12-23, Josh: "fix labels"): a wire
 * runs under the cards between its ends, and the pill riding it covered a note's lines, a table's cells and a
 * section's tools. They fold to their dot too. A chip with news (working, waiting, failed) or under the pointer
 * keeps its words wherever it is: that is what it is for.
 */
export function coveredChips(boxes: ChipBox[], rects: PaperRect[], newsRank = 2): Set<string> {
  const covered = new Set<string>();
  for (const c of boxes) {
    if (c.rank >= newsRank) continue;
    if (rects.some((r) => c.x < r.x + r.w && r.x < c.x + c.w && c.y < r.y + r.h && r.y < c.y + c.h)) covered.add(c.id);
  }
  return covered;
}
