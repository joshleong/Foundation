/**
 * How an organized section lays its cards out (2026-12-12, Josh: "The grid system I think should be visualized as an
 * actual grid of possible locations where you can place an item … perhaps we can learn from flex box … it would be
 * nice to have a WYSWIG version of that to lay things out and have them auto-layout in the section").
 *
 * A flex-like flow, because a section's cards keep sizes of their own (a wide table beside a small note): cards run
 * along a main axis (`dir`), wrap into the next line when the room ends, sit `gap` apart, and each line is spread
 * along the axis (`justify`) and its cards set across it (`align`). `columns` cuts the room into that many equal
 * tracks: every card starts on a track and spans as many as its width needs, so the places a card can take are a
 * real lattice. Going down (`dir: "column"`) with columns, each card takes the shortest track (a masonry wall).
 *
 * Every field is optional and an unset one is the flow sections always had (left to right, wrapping, 26 apart, from
 * the top left), so a section that never set one lays out as it did. `SectionDoc.layout` is written by every editor's
 * device: `sectionLayoutFrom` rebuilds it from the fields named here, a value out of range is not there, and an empty
 * one is no layout at all.
 */

export const LAYOUT_DIRS = ["row", "column"] as const;
export const LAYOUT_JUSTIFY = ["start", "center", "end", "between"] as const;
export const LAYOUT_ALIGN = ["start", "center", "end"] as const;
/** the gaps a section offers, in content px (26 is the flow's own) */
export const LAYOUT_GAPS = [12, 26, 48] as const;
export const LAYOUT_GAP_DEFAULT = 26;
export const LAYOUT_COLUMNS_MAX = 8;

export interface SectionLayout {
  /** the main axis: "row" (left to right, wrapping down; unset) or "column" (top to bottom, wrapping right) */
  dir?: (typeof LAYOUT_DIRS)[number];
  /** the space between cards and between lines, content px (unset: 26) */
  gap?: number;
  /** each line along the main axis: from its start (unset), centred, to its end, or spread with the space between */
  justify?: (typeof LAYOUT_JUSTIFY)[number];
  /** the cards of a line across it: to its start (unset), centred, or to its end */
  align?: (typeof LAYOUT_ALIGN)[number];
  /** equal tracks the room is cut into, 1 to 8 (unset: none, each card as wide as itself) */
  columns?: number;
}

const isOf = <T extends readonly string[]>(list: T, v: unknown): v is T[number] => typeof v === "string" && (list as readonly string[]).includes(v);

/** a section's layout as the document carries it, rebuilt from what is valid in it (untrusted: any device writes it) */
export function sectionLayoutFrom(v: unknown): SectionLayout | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  const out: SectionLayout = {};
  if (isOf(LAYOUT_DIRS, r.dir) && r.dir !== "row") out.dir = r.dir;
  if (typeof r.gap === "number" && Number.isFinite(r.gap) && r.gap >= 0 && r.gap <= 96 && r.gap !== LAYOUT_GAP_DEFAULT) out.gap = Math.round(r.gap);
  if (isOf(LAYOUT_JUSTIFY, r.justify) && r.justify !== "start") out.justify = r.justify;
  if (isOf(LAYOUT_ALIGN, r.align) && r.align !== "start") out.align = r.align;
  if (typeof r.columns === "number" && Number.isInteger(r.columns) && r.columns >= 1 && r.columns <= LAYOUT_COLUMNS_MAX) out.columns = r.columns;
  return Object.keys(out).length ? out : undefined;
}

/** two layouts lay out the same (unset and default are one) */
export function sameLayout(a: SectionLayout | undefined, b: SectionLayout | undefined): boolean {
  const x = sectionLayoutFrom(a) ?? {};
  const y = sectionLayoutFrom(b) ?? {};
  return x.dir === y.dir && x.gap === y.gap && x.justify === y.justify && x.align === y.align && x.columns === y.columns;
}
