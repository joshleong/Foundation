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

/**
 * How a section shows what it holds (2026-12-14, Josh: "three modes … all views of the content of a section"):
 * **grid**, the lattice of cells above, where a card placed makes the others move out of its way; **flow**, where the
 * cards wrap one after another like the words of a page and the section scrolls, and a card can be pinned to the
 * section's left or right side (`ObjectBaseDoc.side`, read only here); **free**, where each card stands where it
 * was put and they may overlap. One field on the section, `SectionDoc.mode`: unset is grid.
 *
 * A build from before the field wrote `free: true` for a Free section and nothing for a Grid one. `sectionModeFrom`
 * reads either, and a writer keeps `free` in step with `mode` (`sectionModeFields`), so an older build still opens a
 * Free section free and shows a Flow one as its grid.
 */
export const SECTION_MODES = ["grid", "flow", "free"] as const;
export type SectionMode = (typeof SECTION_MODES)[number];

/** a section's mode as the document carries it (untrusted: any device writes it); anything else is grid */
export function sectionModeFrom(v: unknown): SectionMode {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "grid";
  const r = v as Record<string, unknown>;
  if (typeof r.mode === "string" && (SECTION_MODES as readonly string[]).includes(r.mode)) return r.mode as SectionMode;
  return r.free === true ? "free" : "grid";
}

/** the fields a section carries for its mode: `mode` unless grid, and `free` beside it for builds from before the field */
export function sectionModeFields(mode: SectionMode): { mode?: "flow" | "free"; free?: true } {
  return mode === "free" ? { mode, free: true } : mode === "flow" ? { mode } : {};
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

/**
 * Where a card stood in each mode of its section, kept while the section shows another (2026-12-14, Josh: "Free
 * should remember the positions in free, flow should remember the positions in flow, and grid should remember it's
 * positions respectively"). The fields the mode in force reads (`cell`, `flowAt`, `side`, `x`, `y`, `float`) stay
 * what they are; this holds the other two modes' copies. `sec`: the section they were kept in (a card moved to
 * another section has no places there).
 */
export interface ModePlaces {
  sec: string;
  /** in Grid: its cell, or where it floated unlocked */
  grid?: { cell?: GridPlace; at?: { x: number; y: number }; free?: true };
  /** in Flow: its place in the order, and the side it was pinned to */
  flow?: { flowAt?: number; side?: "left" | "right" };
  /** in Free: where it stood */
  free?: { x: number; y: number };
}

const spotFrom = (v: unknown): { x: number; y: number } | undefined => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const { x, y } = v as Record<string, unknown>;
  return typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 1e6 && Math.abs(y) < 1e6 ? { x, y } : undefined;
};

/** a card's kept places as the document carries them (untrusted): what is valid in them, else none */
export function modePlacesFrom(v: unknown): ModePlaces | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  if (typeof r.sec !== "string" || !r.sec || r.sec.length > 80) return undefined;
  const out: ModePlaces = { sec: r.sec };
  if (r.grid && typeof r.grid === "object" && !Array.isArray(r.grid)) {
    const g = r.grid as Record<string, unknown>;
    const cell = gridPlaceFrom(g.cell);
    const at = spotFrom(g.at);
    out.grid = { ...(cell ? { cell } : {}), ...(at ? { at } : {}), ...(at && g.free === true ? { free: true as const } : {}) };
  }
  if (r.flow && typeof r.flow === "object" && !Array.isArray(r.flow)) {
    const f = r.flow as Record<string, unknown>;
    out.flow = {
      ...(typeof f.flowAt === "number" && Number.isFinite(f.flowAt) ? { flowAt: f.flowAt } : {}),
      ...(f.side === "left" || f.side === "right" ? { side: f.side } : {}),
    };
  }
  const free = spotFrom(r.free);
  if (free) out.free = free;
  return out.grid || out.flow || out.free ? out : undefined;
}

/** the place fields of a card (protocol ObjectBaseDoc) */
export interface CardPlaceFields {
  x: number;
  y: number;
  float: boolean;
  free?: boolean;
  side?: "left" | "right";
  flowAt?: number;
  cell?: GridPlace;
  modePlace?: ModePlaces;
}

/**
 * A card as its section goes from one mode to another: its place in `from` is kept and its place in `to` brought
 * back. `had` false: it has no place in `to` yet (new since, or the section was never in that mode), and its place
 * fields are left for the caller to set. `now`: where it stands as drawn (a device that lays the section out knows a
 * card's cell or spot even when the card was never put anywhere); without it, what the card itself carries is kept.
 * One function for every writer (the app's switch, the server's arrange_section).
 */
export function modeSwitch<T extends CardPlaceFields>(o: T, sec: string, from: SectionMode, to: SectionMode, now?: { x: number; y: number; cell?: GridPlace }): { card: T; had: boolean } {
  const was = modePlacesFrom(o.modePlace);
  const kept: ModePlaces = was?.sec === sec ? { ...was } : { sec };
  if (from === "grid") {
    const cell = (!o.float && now?.cell) || gridPlaceFrom(o.cell);
    kept.grid = o.float ? { ...(cell ? { cell } : {}), at: { x: now?.x ?? o.x, y: now?.y ?? o.y }, ...(o.free ? { free: true as const } : {}) } : cell ? { cell } : {};
  } else if (from === "flow") {
    kept.flow = { ...(typeof o.flowAt === "number" ? { flowAt: o.flowAt } : {}), ...(o.side ? { side: o.side } : {}) };
  } else if (now || o.float) {
    kept.free = { x: now?.x ?? o.x, y: now?.y ?? o.y };
  }
  const back = kept[to];
  delete kept[to];
  const modePlace = kept.grid || kept.flow || kept.free ? kept : undefined;
  const { modePlace: _was, ...rest } = o;
  if (!back) return { card: { ...rest, ...(modePlace ? { modePlace } : {}) } as T, had: false };
  const { side: _side, free: _free, flowAt: _flowAt, cell: _cell, ...base } = rest as CardPlaceFields;
  const put: Partial<CardPlaceFields> =
    to === "grid"
      ? (() => {
          const g = back as NonNullable<ModePlaces["grid"]>;
          return g.at ? { float: true, x: g.at.x, y: g.at.y, ...(g.free ? { free: true } : {}), ...(g.cell ? { cell: g.cell } : {}) } : { float: false, ...(g.cell ? { cell: g.cell } : {}) };
        })()
      : to === "flow"
        ? { float: false, ...(back as NonNullable<ModePlaces["flow"]>) }
        : { float: true, ...(back as { x: number; y: number }) };
  // the fields the other modes read stay on the card where the mode coming in does not use them
  const carry: Partial<CardPlaceFields> = { ...(to !== "grid" && rest.cell ? { cell: rest.cell } : {}), ...(to !== "flow" && typeof rest.flowAt === "number" ? { flowAt: rest.flowAt } : {}) };
  return { card: { ...base, ...carry, ...put, ...(modePlace ? { modePlace } : {}) } as T, had: true };
}
