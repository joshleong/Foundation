/**
 * Which of the side menu's lists say their name beside their mark, for the room there is (2026-12-27, Josh: "perhaps we
 * should have a few names by the icons and collapse intelligently the icons and the text depending on the size of the
 * panel"). The one that shows says its name first; then the others from the left, while the next one still fits: so the
 * names are always the first few and never one from the middle, and dragging the menu wider only ever adds to them.
 * Pure (test/pane-names.test.ts); shell/PaneViews.tsx measures.
 */
export interface NameRoom {
  /** the strip's inside width */
  room: number;
  /** a mark on its own */
  mark: number;
  /** each name's width with the gap before it, by id */
  names: Record<string, number>;
}

export function namedViews(ids: readonly string[], now: string, { room, mark, names }: NameRoom): Set<string> {
  const out = new Set<string>();
  let left = room - ids.length * mark;
  const take = (id: string) => {
    if (out.has(id)) return true;
    if ((names[id] ?? 0) > left) return false;
    left -= names[id] ?? 0;
    out.add(id);
    return true;
  };
  if (!ids.includes(now) || !take(now)) return out;
  for (const id of ids) if (!take(id)) break;
  return out;
}
