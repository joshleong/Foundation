/**
 * How an organized (Grid) section lays its cards out: a lattice of square cells (2026-12-13, Josh: "perhaps I should
 * be able to place them in those grid slots, and re-size them accordingly, but when placing other options they can
 * move things and shift things around as it is an aware grid, although if there is a particularly large item on the
 * right, perhaps a small item can't push a larger item out of the way and cause a re-flow").
 *
 * The section's room is cut into equal columns; rows are as tall as a column is wide. A card covers whole cells: it
 * stands at the cell it was put in (`ObjectBaseDoc.cell`), its span is its own size in cells, and a card never put
 * anywhere takes the first free place that fits it, in the order cards were made. The rules a carry follows are
 * apps/client/src/lib/cellGrid.ts.
 *
 * `columns` unset is Auto (cells 80 wide, as many as the section holds); set, the section is that many cells across.
 * Every field is written by any editor's device: `sectionLayoutFrom` and `gridPlaceFrom` rebuild a value from what is
 * valid in it, and anything else is not there. Fields an older build wrote (`dir`, `justify`, `align`) are dropped.
 */

/** the gaps a section offers between its cells, in content px */
export const LAYOUT_GAPS = [8, 16, 28] as const;
export const LAYOUT_GAP_DEFAULT = 16;
/** the cell an Auto section is cut into, content px */
export const LAYOUT_CELL_AUTO = 80;
export const LAYOUT_COLUMNS_MIN = 2;
export const LAYOUT_COLUMNS_MAX = 24;

export interface SectionLayout {
  /** cells across the section, 2 to 24 (unset: Auto, cells of LAYOUT_CELL_AUTO) */
  columns?: number;
  /** the space between cells, content px (unset: 16) */
  gap?: number;
}

/** where a card stands in its section's cells: its top-left cell, counted from 0 */
export interface GridPlace {
  c: number;
  r: number;
}

/** a section's layout as the document carries it, rebuilt from what is valid in it (untrusted: any device writes it) */
export function sectionLayoutFrom(v: unknown): SectionLayout | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  const out: SectionLayout = {};
  if (typeof r.gap === "number" && Number.isFinite(r.gap) && r.gap >= 0 && r.gap <= 64 && Math.round(r.gap) !== LAYOUT_GAP_DEFAULT) out.gap = Math.round(r.gap);
  if (typeof r.columns === "number" && Number.isInteger(r.columns) && r.columns >= LAYOUT_COLUMNS_MIN && r.columns <= LAYOUT_COLUMNS_MAX) out.columns = r.columns;
  return Object.keys(out).length ? out : undefined;
}

/** two layouts lay out the same (unset and default are one) */
export function sameLayout(a: SectionLayout | undefined, b: SectionLayout | undefined): boolean {
  const x = sectionLayoutFrom(a) ?? {};
  const y = sectionLayoutFrom(b) ?? {};
  return x.gap === y.gap && x.columns === y.columns;
}

/** a card's cell as the document carries it (untrusted): whole, non-negative and within reach, else none */
export function gridPlaceFrom(v: unknown): GridPlace | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const { c, r } = v as Record<string, unknown>;
  if (typeof c !== "number" || typeof r !== "number" || !Number.isInteger(c) || !Number.isInteger(r)) return undefined;
  if (c < 0 || r < 0 || c >= LAYOUT_COLUMNS_MAX * 8 || r > 10_000) return undefined;
  return { c, r };
}
