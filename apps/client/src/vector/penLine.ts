/**
 * The pen's line while it is drawn, and what a press of the pen would do where the pointer is: the glyph beside the
 * pointer and the press itself both ask `penSays`, so what it says is what happens. In the sheet's own space.
 */
import type { VectorAnchor, VectorLoop, VectorNode, vectorPlaces } from "@foundation/protocol";
import type { Change } from "./edit";
import { gap, isEnd, legOf, onCubic, reversed, spot, type Cubic, type LegPlace, type Pt } from "./path";
import { change, nearestLeg, nearestPoint, REACH, targetOf, written, type PointAt, type Target } from "./points";

export interface PenLine {
  points: VectorAnchor[];
  /** the open path it carries on, and how many points that had */
  from?: { id: string; loop: number; had: number };
}
export type PenSays =
  | { kind: "new" }
  /** a line is being drawn: back at its start, on its last point, on another open path's end */
  | { kind: "close" }
  | { kind: "corner" }
  | { kind: "join"; to: PointAt }
  /** no line is being drawn: an open path carried on, or a picked path's points */
  | { kind: "carry"; from: PointAt }
  | { kind: "add"; id: string; place: LegPlace }
  | { kind: "remove"; point: PointAt }
  | { kind: "convert"; point: PointAt };

/** `picked` are the paths whose points can be changed, `all` every path a line can end on; `k` px to a unit */
export function penSays(p: Pt, line: PenLine | null, picked: readonly Target[], all: readonly Target[], k: number, alt = false): PenSays {
  const reach = REACH.point / k;
  const end = nearestPoint(all, p, reach, (l, i) => isEnd(l, i));
  if (line) {
    const [first, last] = [line.points[0]!, line.points[line.points.length - 1]!];
    if (gap(spot(last), p) <= reach) return { kind: "corner" };
    if (line.points.length > 1 && gap(spot(first), p) <= reach) return { kind: "close" };
    const own = end && line.from && end.id === line.from.id && end.loop === line.from.loop;
    return end && !own ? { kind: "join", to: end } : { kind: "new" };
  }
  const point = nearestPoint(picked, p, reach);
  if (point && alt) return { kind: "convert", point };
  if (end) return { kind: "carry", from: end };
  if (point) return { kind: "remove", point };
  const leg = nearestLeg(picked, p, REACH.leg / k);
  return leg ? { kind: "add", ...leg } : { kind: "new" };
}

/** an open path's end, taken up again: its points in the order that ends there */
export function carryOn(all: readonly Target[], from: PointAt): PenLine | null {
  const l = all.find((t) => t.id === from.id)?.loops[from.loop];
  if (!l) return null;
  return { points: from.point === 0 ? reversed(l).points : [...l.points], from: { id: from.id, loop: from.loop, had: l.points.length } };
}

/** the curve the next press would draw to `p`: out along the last point's handle, and into what it would meet */
export function legTo(line: PenLine, p: Pt, says: PenSays, all: readonly Target[]): Cubic | null {
  const last = line.points[line.points.length - 1];
  if (!last) return null;
  if (says.kind === "close") return legOf({ points: line.points, closed: true }, line.points.length - 1);
  if (says.kind === "join") {
    const q = all.find((t) => t.id === says.to.id)?.loops[says.to.loop]?.points[says.to.point];
    if (q) return [spot(last), last.out ?? spot(last), spot(q), spot(q)];
  }
  return [spot(last), last.out ?? spot(last), p, p];
}
export const midOf = (c: Cubic) => onCubic(c, 0.5);

/**
 * A finished line as what to write: a new shape in `look`, more of the path it carried on, or either joined to another
 * path (`into`, whose own shape goes where it was only that line). null when there is nothing to it.
 */
export function finish(nodes: readonly VectorNode[], places: ReturnType<typeof vectorPlaces>, line: PenLine, end: { closed?: boolean; into?: PointAt & { handle?: Pt } }, look: (closed: boolean) => VectorNode): { change: Change; id: string } | null {
  const target = (id: string) => {
    const n = nodes.find((k) => k.id === id);
    return n && places.has(id) ? targetOf(n, places.get(id)!.m) : null;
  };
  const { into, closed = false } = end;
  if (line.points.length < 2 && !into) return null;
  if (line.from && !into && !closed && line.points.length === line.from.had) return null;
  const from = line.from && target(line.from.id);
  // someone took the path away meanwhile: what was drawn is a path of its own
  const other = into && target(into.id);
  let loop: VectorLoop = { points: line.points, closed };
  if (into && other) {
    const l = other.loops[into.loop]!;
    const on = into.point === 0 ? l : reversed(l);
    const [meet, ...rest] = on.points;
    loop = { closed: false, points: [...line.points, { ...meet!, ...(into.handle ? { in: into.handle } : {}) }, ...rest] };
  }
  const without = (t: Target, i: number) => t.loops.filter((_, k) => k !== i);
  if (from) {
    const mine = from.loops.map((l, i) => (i === line.from!.loop ? loop : l));
    if (!into || !other) return { change: { put: [written(from, mine)] }, id: from.id };
    if (other.id === from.id) return { change: { put: [written(from, mine.filter((_, i) => i !== into.loop))] }, id: from.id };
    const left = change(other, without(other, into.loop));
    return { change: { put: [written(from, mine), ...left.put], drop: left.drop }, id: from.id };
  }
  if (into && other) return { change: { put: [written(other, other.loops.map((l, i) => (i === into.loop ? loop : l)))] }, id: other.id };
  const n = look(closed);
  return { change: { put: [written({ id: n.id, node: n, m: [1, 0, 0, 1, 0, 0], loops: [] }, [loop])] }, id: n.id };
}
