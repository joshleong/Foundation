/**
 * Which of a toolbar's tools stay on the bar when it runs out of room, and which
 * fold into its "More" sheet (components/SectionTools.tsx). Pure, so the rule is
 * tested without a browser: the bar is groups of 26 px buttons, 1 px apart, each
 * group padded 2 px a side and set 8 px apart from the one before.
 */

export const TOOL_W = 26;
export const TOOL_GAP = 1;
export const GROUP_PAD = 4;
export const GROUP_RULE = 8;

/** a bar's measures: how many rows its buttons stand in, and the px they take */
export interface Bar {
  rows: number;
  tool: number;
  gap: number;
  /** a group's own padding, both sides together */
  pad: number;
  /** from one group to the next */
  rule: number;
}
export const LINE: Bar = { rows: 1, tool: TOOL_W, gap: TOOL_GAP, pad: GROUP_PAD, rule: GROUP_RULE };
/** the section's ribbon (section-ribbon.css): two rows of marks, and the same with each tool's name beside its mark */
export const RIBBON: Bar = { rows: 2, tool: 32, gap: 2, pad: 0, rule: 16 };
export const RIBBON_WORDS: Bar = { ...RIBBON, tool: 88, rule: 24 };

/** a shape tool with its name beside it ("Own grid" is the longest) */
export const SHAPE_WORD_W = 104;

/**
 * The room a ribbon's own tools have, in marks and with every tool's name out, from what else is on it: `fixed` px in
 * `groups` groups that never fold (as drawn: with names when `named`), one of them the shape tools in `shape` columns
 * (0: folded under their one button, and then no tool has room for a name).
 */
export function ribbonRooms({ width, fixed, groups, shape, named }: { width: number; fixed: number; groups: number; shape: number; named: boolean }): { marks: number; words: number } {
  const names = shape * (SHAPE_WORD_W - RIBBON.tool);
  const bare = fixed - (named ? names : 0);
  return { marks: width - bare - groups * RIBBON.rule, words: shape ? width - bare - names - groups * RIBBON_WORDS.rule : -Infinity };
}
/** the names give way before any tool does: they show only while every tool fits with its name */
export const showsNames = <T extends Foldable>(tools: T[], room: number) => foldedWidth(tools, 0, RIBBON_WORDS) <= room;

/** the width of a group holding `n` buttons (an empty group isn't drawn) */
export function groupWidth(n: number, bar: Bar = LINE): number {
  const across = Math.ceil(n / bar.rows);
  return n > 0 ? bar.pad + across * bar.tool + (across - 1) * bar.gap : 0;
}

export interface Foldable {
  group: string;
  /** higher stays on the bar longer */
  keep: number;
}

/** the width the shown tools take, plus the More button when anything is folded */
export function foldedWidth<T extends Foldable>(shown: T[], folded: number, bar: Bar = LINE): number {
  const counts = new Map<string, number>();
  for (const t of shown) counts.set(t.group, (counts.get(t.group) ?? 0) + 1);
  let w = 0;
  for (const n of counts.values()) w += groupWidth(n, bar) + bar.rule;
  if (folded > 0) w += groupWidth(1, bar) + bar.rule;
  return w;
}

/**
 * Fold the fewest tools that make the bar fit `room` px. The ones that stay keep
 * their order on the bar; the folded ones come back in the same order too.
 */
export function foldTools<T extends Foldable>(tools: T[], room: number, bar: Bar = LINE): { shown: T[]; folded: T[] } {
  if (foldedWidth(tools, 0, bar) <= room) return { shown: tools, folded: [] };
  // drop the lowest keep first; ties drop from the end of the bar
  const byKeep = tools.map((t, i) => ({ t, i })).sort((a, b) => b.t.keep - a.t.keep || a.i - b.i);
  for (let k = tools.length - 1; k >= 0; k--) {
    const stay = new Set(byKeep.slice(0, k).map((x) => x.t));
    const shown = tools.filter((t) => stay.has(t));
    if (foldedWidth(shown, tools.length - k, bar) <= room || k === 0) {
      return { shown, folded: tools.filter((t) => !stay.has(t)) };
    }
  }
  return { shown: [], folded: tools };
}
