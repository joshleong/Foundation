/**
 * How a right-click menu is laid out, and how the arrow keys move through it
 * (2026-11-17, Josh: "the right mouse click to open add and live next to each
 * other, and make the grid manipulation buttons in a line on the bottom, with
 * roll-over descriptions, instead of words next to them").
 *
 * A plain menu is a list. A menu whose items name a `group` is laid out in
 * zones:
 *
 *     top    rows across the top (the council)
 *     add    | live | logic   columns side by side, each under its caption (logic: the logic nodes, when listed)
 *     grid   a row of icon buttons across the bottom, under a hairline; no
 *            words (each names itself on roll-over), the dangerous one last
 *            and set apart
 *
 * Pure: the component (ContextMenu.tsx) draws it, the tests read it.
 */

import type { ReactNode } from "react";
import type { MenuMark } from "./menuGlyphs";

export type MenuGroup = MenuCol | "grid";
/**
 * the panels, in order (2026-12-10, Josh: "the names of the categories should be more detailed"): what you add, the
 * people and agents (live), the machines, characters and collections (make), logic on the wires, Vision's tools
 * (lib/formTools.ts)
 */
export type MenuCol = "add" | "live" | "machines" | "make" | "logic" | "tools";
export const COLS: readonly MenuCol[] = ["add", "live", "machines", "make", "logic", "tools"];
/** a panel's caption when its heading gives none */
const CAPTION: Record<MenuCol, string> = { add: "Add", live: "Live", machines: "Machines", make: "Characters", logic: "Logic", tools: "Vision tools" };
export type Zone = "top" | MenuGroup;

export interface MenuItem {
  divider?: true;
  /** a small caption over the group that follows */
  heading?: string;
  /** violet: an agent will act */
  agent?: boolean;
  label?: string;
  icon?: string;
  /** its drawing by name, where the character stands for more than one thing (menuGlyphs.tsx) */
  mark?: MenuMark;
  danger?: boolean;
  disabled?: boolean;
  action?: () => void;
  /** where it sits in a grouped menu: a column ("add", "live", "logic") or the icon row ("grid") */
  group?: MenuGroup;
  /**
   * A plain menu's line of buttons (2026-12-04, Josh: "the formatting right context menu for notes is too long"):
   * items in a row with the same name, one after another, draw as one line of small buttons that name themselves
   * on roll-over, the way a section's grid actions do. Left and right walk along it; up and down leave it.
   */
  row?: string;
  /** in a row: drawn instead of the icon (a word: "Cut") */
  short?: string;
  /** a row's roll-over: what it does, in a sentence (a logic node's about) */
  hint?: string;
  /** a mark that is on here (bold where the selection is bold): the button shows pressed */
  on?: boolean;
  /** in a row: a drawn glyph, instead of the icon */
  glyph?: ReactNode;
  /** in a list: a face drawn where the icon goes (a note's author, shell/CardNotes.tsx) */
  face?: ReactNode;
  /** in a list: a quiet second line under the label (who and when) */
  sub?: string;
  /** in a row: set a little apart from the one before it (the next kind of thing on the line) */
  gap?: boolean;
  /**
   * A plain menu's tiles (2026-12-09, Josh: "the types can be laid out into two columns in the context menu"): items
   * with the same name, one after another, draw as a block two to a line, each with its icon and its words. Left and
   * right move along a line of two; up and down between lines.
   */
  tiles?: string;
}

/**
 * Lines of a plain menu, for the arrow keys: each entry is how many things on that line can take the keyboard
 * (a list row is a line of one; a `row` is a line of its buttons).
 */
export function menuLines(items: readonly MenuItem[]): MenuItem[][] {
  const lines: MenuItem[][] = [];
  let last: string | undefined;
  for (const it of items) {
    if (it.divider || it.heading) {
      last = undefined;
      continue;
    }
    const key = it.row ?? (it.tiles ? `tiles:${it.tiles}` : undefined);
    const prev = lines[lines.length - 1];
    if (key && key === last && !(it.tiles && prev.length >= 2)) prev.push(it);
    else lines.push([it]);
    last = key;
  }
  return lines;
}

/** a place in a plain menu: line `r`, button `c` along it */
export interface LineSpot {
  r: number;
  c: number;
}

/**
 * Where the keyboard goes next in a plain menu, given how many usable things each line has. Down and up move a
 * line (skipping empty ones, round the ends), keeping as near the same place along it as there is; left and right
 * walk along a line; Home and End jump to the first and the last.
 */
export function nextLine(lens: readonly number[], at: LineSpot | null, key: NavKey): LineSpot | null {
  const lines = lens.map((n, r) => ({ n, r })).filter((l) => l.n > 0);
  if (!lines.length) return null;
  const first = lines[0];
  const last = lines[lines.length - 1];
  if (key === "Home") return { r: first.r, c: 0 };
  if (key === "End") return { r: last.r, c: last.n - 1 };
  if (!at || !lens[at.r]) return key === "ArrowUp" ? { r: last.r, c: 0 } : { r: first.r, c: 0 };
  if (key === "ArrowLeft") return { r: at.r, c: clamp(at.c - 1, lens[at.r]) };
  if (key === "ArrowRight") return { r: at.r, c: clamp(at.c + 1, lens[at.r]) };
  const i = lines.findIndex((l) => l.r === at.r);
  const to = lines[(i + (key === "ArrowDown" ? 1 : -1) + lines.length) % lines.length];
  return { r: to.r, c: clamp(at.c, to.n) };
}

export interface MenuLayout {
  /** false: a plain list, drawn in order with its dividers and headings */
  grouped: boolean;
  top: MenuItem[];
  add: MenuItem[];
  live: MenuItem[];
  machines: MenuItem[];
  make: MenuItem[];
  logic: MenuItem[];
  tools: MenuItem[];
  grid: MenuItem[];
  /** add and live always; the others only when they have anything */
  captions: { add: string; live: string } & Partial<Record<MenuCol, string>>;
}

const isRow = (it: MenuItem) => !it.divider && !it.heading;

export function layoutMenu(items: readonly MenuItem[]): MenuLayout {
  const grouped = items.some((it) => it.group);
  const of = (g: MenuGroup) => items.filter((it) => it.group === g && isRow(it));
  const caption = (g: MenuGroup, fallback: string) => items.find((it) => it.group === g && it.heading)?.heading ?? fallback;
  return {
    grouped,
    top: grouped ? items.filter((it) => !it.group && isRow(it)) : items.filter(isRow),
    add: of("add"),
    live: of("live"),
    machines: of("machines"),
    make: of("make"),
    logic: of("logic"),
    tools: of("tools"),
    // the dangerous one goes last
    grid: [...of("grid").filter((it) => !it.danger), ...of("grid").filter((it) => it.danger)],
    captions: Object.assign({ add: caption("add", CAPTION.add), live: caption("live", CAPTION.live) }, ...COLS.filter((c) => c !== "add" && c !== "live" && of(c).length).map((c) => ({ [c]: caption(c, CAPTION[c]) }))),
  };
}

// ---------- pages ----------

/**
 * how many rows a page of a grouped menu holds (2026-12-09, Josh: "too large and long, it should be shortened";
 * 2026-12-11: "too large, try to keep it to the size of the context menu on table": four, as a cell's tiles)
 */
export const PAGE_ROWS = 4;
/** and how many columns of them (2026-12-10, Josh: "two columns of items per panel") */
export const PAGE_COLS = 2;

export interface MenuPage {
  col: MenuCol;
  caption: string;
  /** its rows are one to a line: a panel with a name too long for a tile (Vision's tools) */
  cols: 1 | 2;
  items: MenuItem[];
  /** which page of its column this is, and of how many (1 of 1 when the column fits one page) */
  part: number;
  parts: number;
}

/**
 * A grouped menu's columns as pages, one shown at a time with an index of dots under it: each column in order, a
 * long one over as many pages as it needs. A menu is then never longer than its top rows, one page and its icon row.
 */
export function menuPages(lay: MenuLayout): MenuPage[] {
  const pages: MenuPage[] = [];
  for (const col of COLS) {
    const items = lay[col];
    const cols = col === "tools" ? 1 : PAGE_COLS;
    const per = PAGE_ROWS * cols;
    const parts = Math.ceil(items.length / per);
    for (let p = 0; p < parts; p++) pages.push({ col, cols, caption: lay.captions[col] ?? col, items: items.slice(p * per, (p + 1) * per), part: p + 1, parts });
  }
  return pages;
}

// ---------- the arrow keys ----------

export interface Spot {
  zone: Zone;
  i: number;
}
export type NavKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight" | "Home" | "End";
export const NAV_KEYS: readonly string[] = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"];

/** how many things can take the keyboard in each zone (disabled ones left out) */
export type Counts = Record<"top" | "add" | "live" | "grid", number> & Partial<Record<MenuCol, number>>;

const ORDER: Zone[] = ["top", ...COLS, "grid"];
const clamp = (i: number, n: number) => Math.max(0, Math.min(n - 1, i));

/**
 * Where the keyboard goes next. `at` is where it is (null: nowhere yet);
 * `col` is the column it was last in, so coming back up from the icon row
 * returns to it. Up and down move within a column and on to the zone above or
 * below; left and right cross between the two columns (keeping the row) and
 * walk the icon row. Returns null when there's nothing to go to.
 */
export function nextSpot(counts: Counts, at: Spot | null, key: NavKey, col: MenuCol = "add"): Spot | null {
  const n = { ...Object.fromEntries(ORDER.map((z) => [z, 0])), ...counts } as Record<Zone, number>;
  const first = ORDER.find((z) => n[z] > 0);
  if (!first) return null;
  const last = [...ORDER].reverse().find((z) => n[z] > 0)!;
  if (key === "Home") return { zone: first, i: 0 };
  if (key === "End") return { zone: last, i: n[last] - 1 };
  if (!at || n[at.zone] === 0) return key === "ArrowUp" ? { zone: last, i: last === "grid" ? 0 : n[last] - 1 } : { zone: first, i: 0 };
  const { zone, i } = at;
  const column = n[col] > 0 ? col : (COLS.find((c) => n[c] > 0) ?? null);
  const isCol = (z: Zone): z is MenuCol => (COLS as readonly Zone[]).includes(z);
  const below = (z: Zone): Spot | null => {
    if (z === "top") return column ? { zone: column, i: 0 } : n.grid ? { zone: "grid", i: 0 } : null;
    if (isCol(z)) return n.grid ? { zone: "grid", i: 0 } : null;
    return null;
  };
  const above = (z: Zone): Spot | null => {
    if (z === "grid") return column ? { zone: column, i: n[column] - 1 } : n.top ? { zone: "top", i: n.top - 1 } : null;
    if (isCol(z)) return n.top ? { zone: "top", i: n.top - 1 } : null;
    return null;
  };
  if (key === "ArrowDown") {
    if (zone !== "grid" && i < n[zone] - 1) return { zone, i: i + 1 };
    return below(zone) ?? { zone: first, i: 0 }; // off the end: round to the top
  }
  if (key === "ArrowUp") {
    if (zone !== "grid" && i > 0) return { zone, i: i - 1 };
    return above(zone) ?? { zone: last, i: last === "grid" ? 0 : n[last] - 1 };
  }
  if (zone === "grid") return { zone, i: clamp(i + (key === "ArrowRight" ? 1 : -1), n.grid) };
  if (isCol(zone)) {
    // across the columns, keeping the row: the next one that has anything, that way
    const k = COLS.indexOf(zone);
    const side = key === "ArrowRight" ? COLS.slice(k + 1) : [...COLS.slice(0, k)].reverse();
    const to = side.find((c) => n[c] > 0);
    if (to) return { zone: to, i: clamp(i, n[to]) };
  }
  return at;
}

// ---------- where it opens ----------

/** how far right of the pointer, and below it, a card's menu opens */
export const MENU_OFF = 16;
/** the air between a small card and its menu */
export const MENU_CLEAR = 12;
/** a card whose foot is no further than this under the pointer is small enough to keep whole: the menu clears it */
export const MENU_NEAR = 120;

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where a menu opens (2026-12-20, Josh: "The new context menus are too close to the primitives, they should be
 * further to the right and down, for images it's ok if they overlap a little bit but for the Text object it's way
 * too close").
 *
 * A menu with no card opens at the point it was asked for, kept inside the window. A card's menu opens right of
 * the pointer and below it. Over a small card (a Text, a line: its foot near under the pointer) it goes clear of
 * the card: under it, or over it, or beside it, whichever the window has room for, in that order. A tall card (a
 * picture, a note) is only stepped away from.
 */
export function placeMenu(at: { x: number; y: number }, size: { w: number; h: number }, view: { w: number; h: number }, card?: Box | null, margin = 8): { x: number; y: number } {
  const fitX = (x: number) => Math.max(margin, Math.min(x, view.w - size.w - margin));
  const fitY = (y: number) => Math.max(margin, Math.min(y, view.h - size.h - margin));
  if (!card) return { x: fitX(at.x), y: fitY(at.y) };
  const x = at.x + MENU_OFF;
  const y = at.y + MENU_OFF;
  if (card.bottom - at.y > MENU_NEAR) return { x: fitX(x), y: fitY(y) };
  const under = card.bottom + MENU_CLEAR;
  if (under + size.h <= view.h - margin) return { x: fitX(x), y: under };
  const over = card.top - MENU_CLEAR - size.h;
  if (over >= margin) return { x: fitX(x), y: over };
  const beside = card.right + MENU_CLEAR;
  if (beside + size.w <= view.w - margin) return { x: beside, y: fitY(y) };
  const before = card.left - MENU_CLEAR - size.w;
  if (before >= margin) return { x: before, y: fitY(y) };
  return { x: fitX(x), y: fitY(y) };
}
