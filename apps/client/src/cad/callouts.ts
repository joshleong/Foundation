/**
 * Labels down the two sides of a view, each with a line to what it names: used by a CAD card's part labels
 * (cad/CadLabels.tsx) and a checklist's lit parts (panels/ChecklistModel.tsx). Pure: pixels in, pixels out.
 *
 * A side's labels stand in the order of the things they name, none over another and all inside the view, so two lines on
 * one side never cross. When a side has more than it holds, the ones that matter most stay and the rest are counted.
 */
export interface CalloutIn<T> {
  key: string;
  it: T;
  /** where the thing is */
  ax: number;
  ay: number;
  /** lower stays first when a side is full */
  rank: number;
}
export interface Callout<T> extends CalloutIn<T> {
  side: "left" | "right";
  /** its label's top */
  ly: number;
}

export function sideCallouts<T>(
  all: ReadonlyArray<CalloutIn<T>>,
  o: { w: number; h: number; labelH: number; perSide: number; gap?: number; top?: number; topRight?: number; bottom?: number; bottomLeft?: number },
): { list: Callout<T>[]; more: number } {
  const gap = o.gap ?? 4;
  const list: Callout<T>[] = [];
  let more = 0;
  for (const side of ["left", "right"] as const) {
    const top = (side === "right" ? o.topRight : undefined) ?? o.top ?? 8;
    const floor = o.h - ((side === "left" ? o.bottomLeft : undefined) ?? o.bottom ?? 8);
    const room = Math.max(0, Math.min(o.perSide, Math.floor((floor - top + gap) / (o.labelH + gap))));
    const mine = all.filter((c) => (c.ax < o.w / 2 ? "left" : "right") === side);
    const kept = mine.length > room ? [...mine].sort((a, b) => a.rank - b.rank).slice(0, room) : [...mine];
    more += mine.length - kept.length;
    kept.sort((a, b) => a.ay - b.ay);
    let y = top;
    kept.forEach((c, i) => {
      const ly = Math.max(y, Math.min(c.ay - o.labelH / 2, floor - (o.labelH + gap) * (kept.length - i) + gap));
      y = ly + o.labelH + gap;
      list.push({ ...c, side, ly });
    });
  }
  return { list, more };
}
