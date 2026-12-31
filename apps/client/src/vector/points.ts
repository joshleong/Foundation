/**
 * The points a person can reach in a drawing: the picked shapes' outlines brought into the sheet's own space, what lies
 * under the pointer, and what can be done to the picked points. Every edit is path.ts's; this says which shapes to write.
 */
import { matrixBack, outlineOf, readOutline, vectorWithin, withOutline, writeOutline, type VectorLoop, type VectorMatrix, type VectorNode, type vectorPlaces } from "@foundation/protocol";
import { beside, reachable, type Change } from "./edit";
import type { Engine } from "./tools";
import { convert, cutAt, gap, gather, isEnd, joinEnds, kindOf, middleOf, moved, nearestOn, nextOf, prevOf, removePoints, reverse, setClosed, spot, type LegPlace, type PointKind, type Pt, type Ref } from "./path";

/** a shape whose points can be edited, its outline where it stands on the sheet */
export interface Target {
  id: string;
  node: VectorNode;
  m: VectorMatrix;
  loops: VectorLoop[];
}
export interface PointAt {
  id: string;
  loop: number;
  point: number;
}
/** past this many points an outline is moved and scaled, not edited point by point */
export const POINTS_MAX = 1500;

export const hasPoints = (n: VectorNode) => n.type === "path" || n.type === "rect" || n.type === "ellipse";
export const countOf = (loops: readonly VectorLoop[]) => loops.reduce((s, l) => s + l.points.length, 0);
/** an outline is read once for each shape and place: the board hands out the same shape until it changes */
const known = new WeakMap<VectorNode, { m: VectorMatrix; target: Target | null }>();
export function targetOf(n: VectorNode, m: VectorMatrix): Target | null {
  const was = known.get(n);
  if (was && was.m.every((v, i) => v === m[i])) return was.target;
  const loops = hasPoints(n) ? readOutline(outlineOf(n)) : null;
  const target = loops && countOf(loops) <= POINTS_MAX ? { id: n.id, node: n, m, loops: moved(loops, m) } : null;
  known.set(n, { m, target });
  return target;
}
type Places = ReturnType<typeof vectorPlaces>;
/** the picked shapes' outlines, and those in a picked group; without `ids`, every one a press can reach. Back to front */
export function targetsOf(nodes: readonly VectorNode[], places: Places, ids?: readonly string[]): Target[] {
  const mine = ids && vectorWithin(nodes, ids);
  const out: Target[] = [];
  let count = 0;
  for (const n of reachable(nodes)) {
    if (!hasPoints(n) || (mine && !mine.has(n.id))) continue;
    const t = targetOf(n, places.get(n.id)!.m);
    if (!t) continue;
    count += countOf(t.loops);
    // a whole logo picked: as many as can be drawn, not none
    if (mine && count > POINTS_MAX) break;
    out.push(t);
  }
  return out;
}
/** a target's shape with these loops (the sheet's space) */
export const written = (t: Target, loops: readonly VectorLoop[]): VectorNode => withOutline(t.node, moved(loops, matrixBack(t.m)));
/** the same, or the shape gone when nothing is left of it */
export const change = (t: Target, loops: readonly VectorLoop[]): Change => (loops.some((l) => l.points.length > 1) ? { put: [written(t, loops)] } : { put: [], drop: [t.id] });
const together = (all: readonly Change[]): Change => ({ put: all.flatMap((c) => c.put), drop: all.flatMap((c) => c.drop ?? []) });

export const same = (a: PointAt, b: PointAt) => a.id === b.id && a.loop === b.loop && a.point === b.point;
export const refsOf = (id: string, at: readonly PointAt[]): Ref[] => at.filter((p) => p.id === id).map((p) => [p.loop, p.point]);
export const pointIn = (targets: readonly Target[], p: PointAt) => targets.find((t) => t.id === p.id)?.loops[p.loop]?.points[p.point];
/** the points still there (an undo, or someone else, may have taken some) */
export const alive = (targets: readonly Target[], at: readonly PointAt[]) => at.filter((p) => pointIn(targets, p));

// ---------- under the pointer

export interface HandleAt extends PointAt {
  side: "in" | "out";
}
/** the handles that show: a picked point's own, and the ones its neighbours turn to it */
export function handlesShown(targets: readonly Target[], at: readonly PointAt[]): HandleAt[] {
  const out = new Map<string, HandleAt>();
  const put = (id: string, loop: number, point: number, side: "in" | "out") => {
    if (point >= 0 && pointIn(targets, { id, loop, point })?.[side]) out.set(`${id} ${loop} ${point} ${side}`, { id, loop, point, side });
  };
  for (const { id, loop, point } of at) {
    const l = targets.find((t) => t.id === id)?.loops[loop];
    if (!l) continue;
    put(id, loop, point, "in");
    put(id, loop, point, "out");
    put(id, loop, prevOf(l, point), "out");
    put(id, loop, nextOf(l, point), "in");
  }
  return [...out.values()];
}
export type Hit = { kind: "point"; at: PointAt } | { kind: "handle"; at: HandleAt } | { kind: "leg"; id: string; place: LegPlace };
/** how near a press must be, in px on the screen */
export const REACH = { point: 8, handle: 7, leg: 6 };

export function nearestPoint(targets: readonly Target[], p: Pt, reach: number, which: (l: VectorLoop, k: number) => boolean = () => true): PointAt | null {
  let best: PointAt | null = null;
  let most = reach;
  for (const t of targets)
    for (const [loop, l] of t.loops.entries())
      for (const [point, q] of l.points.entries()) {
        const far = Math.hypot(q.x - p[0], q.y - p[1]);
        if (far <= most && which(l, point)) [best, most] = [{ id: t.id, loop, point }, far];
      }
  return best;
}
export function nearestLeg(targets: readonly Target[], p: Pt, reach: number): { id: string; place: LegPlace } | null {
  let best: { id: string; place: LegPlace } | null = null;
  // the front one wins where two lie together
  for (const t of [...targets].reverse()) {
    const place = nearestOn(t.loops, p, best?.place.far ?? reach);
    if (place && (!best || place.far < best.place.far - 1e-9)) best = { id: t.id, place };
  }
  return best;
}
/** what a press at `p` is on, `k` px to a unit: a point before a handle before the line */
export function hitOf(targets: readonly Target[], at: readonly PointAt[], p: Pt, k: number): Hit | null {
  const point = nearestPoint(targets, p, REACH.point / k);
  const off = point ? gap(spot(pointIn(targets, point)!), p) : Infinity;
  let handle: HandleAt | null = null;
  let most = REACH.handle / k;
  for (const h of handlesShown(targets, at)) {
    const far = gap(pointIn(targets, h)![h.side]!, p);
    // a handle close by its own point is still reached from its far side
    if (far < most && far < off) [handle, most] = [h, far];
  }
  if (handle) return { kind: "handle", at: handle };
  if (point) return { kind: "point", at: point };
  const leg = nearestLeg(targets, p, REACH.leg / k);
  return leg && { kind: "leg", ...leg };
}
export function pointsInside(targets: readonly Target[], b: { x: number; y: number; w: number; h: number }): PointAt[] {
  return targets.flatMap((t) => t.loops.flatMap((l, loop) => l.points.flatMap((p, point) => (p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h ? [{ id: t.id, loop, point }] : []))));
}

// ---------- what can be done to the picked points

export interface PointEdit {
  change: Change;
  /** the points picked after it */
  at: PointAt[];
  /** the shapes picked after it, where that changes */
  ids?: string[];
}
export interface PointAct {
  id: string;
  name: string;
  glyph: string;
  /** what `keys()` prints */
  key: string;
  /** it asks for a number first */
  amount?: { name: string; value: number; min: number; max: number };
  enabled(targets: readonly Target[], at: readonly PointAt[]): boolean;
  run(nodes: readonly VectorNode[], targets: readonly Target[], at: readonly PointAt[], with_: { fresh(): string; engine: Engine; by?: number }): PointEdit | null | Promise<PointEdit | null>;
}

const each = (targets: readonly Target[], at: readonly PointAt[], to: (t: Target, refs: Ref[]) => VectorLoop[]): Change => together(targets.flatMap((t) => {
  const refs = refsOf(t.id, at);
  return refs.length ? [change(t, to(t, refs))] : [];
}));
/** the loops meant: the ones with a picked point, or every one when none is picked */
function loopsMeant(targets: readonly Target[], at: readonly PointAt[]): Array<{ t: Target; which: Set<number> }> {
  return targets.map((t) => ({ t, which: new Set(at.length ? refsOf(t.id, at).map((r) => r[0]) : t.loops.keys()) })).filter((x) => x.which.size);
}
/** the two ends a join means: the two picked; or, with no point picked, an open path's own, or the nearest of two paths' */
export function endsToJoin(targets: readonly Target[], at: readonly PointAt[]): [PointAt, PointAt] | null {
  const loopOf = (p: PointAt) => targets.find((t) => t.id === p.id)?.loops[p.loop];
  if (at.length) return at.length === 2 && at.every((p) => isEnd(loopOf(p), p.point)) ? [at[0]!, at[1]!] : null;
  const open = targets.flatMap((t) => t.loops.flatMap((l, loop) => (l.closed || l.points.length < 2 ? [] : [[{ id: t.id, loop, point: 0 }, { id: t.id, loop, point: l.points.length - 1 }] as [PointAt, PointAt]])));
  if (open.length === 1) return open[0]!;
  if (open.length !== 2) return null;
  const far = ([a, b]: readonly [PointAt, PointAt]) => gap(spot(pointIn(targets, a)!), spot(pointIn(targets, b)!));
  return open[0]!.flatMap((a) => open[1]!.map((b) => [a, b] as [PointAt, PointAt])).sort((x, y) => far(x) - far(y))[0]!;
}
function join(targets: readonly Target[], at: readonly PointAt[]): PointEdit | null {
  const ends = endsToJoin(targets, at);
  if (!ends) return null;
  // the front one's look is the look of both
  const [a, b] = targets.findIndex((t) => t.id === ends[0].id) >= targets.findIndex((t) => t.id === ends[1].id) ? ends : [ends[1], ends[0]];
  const [t, u] = [targets.find((x) => x.id === a.id)!, targets.find((x) => x.id === b.id)!];
  const got = joinEnds(t === u ? t.loops : [...t.loops, u.loops[b.loop]!], [a.loop, a.point], [t === u ? b.loop : t.loops.length, b.point]);
  if (!got) return null;
  const rest = t === u ? [] : [change(u, u.loops.filter((_, i) => i !== b.loop))];
  return { change: together([change(t, got.loops), ...rest]), at: got.at.map(([loop, point]) => ({ id: t.id, loop, point })), ids: [t.id] };
}

/** a shape cut at some of its points. The pieces of a shape that was one line are shapes of their own; the first keeps its place */
export function cut(nodes: readonly VectorNode[], t: Target, refs: readonly Ref[], fresh: () => string): PointEdit | null {
  let loops: VectorLoop[] = t.loops;
  let last: Ref | null = null;
  const by = [...new Set(refs.map((r) => r[0]))].sort((a, b) => b - a);
  for (const i of by) {
    const closed = loops[i]!.closed;
    const ks = refs.filter((r) => r[0] === i).map((r) => r[1]).sort((a, b) => a - b);
    // a closed loop opens at the first, which becomes its start; the rest are cut from the far end back, so places hold
    const first = closed ? ks.shift()! : 0;
    if (closed) {
      loops = cutAt(loops, [i, first])!;
      last = [i, loops[i]!.points.length - 1];
    }
    for (const k of ks.reverse()) {
      const next = cutAt(loops, [i, k - first]);
      if (!next) continue;
      loops = next;
      last = [i + 1, 0];
    }
  }
  if (!last) return null;
  if (t.loops.length > 1 || loops.length === 1) return { change: change(t, loops), at: [{ id: t.id, loop: last[0], point: last[1] }], ids: [t.id] };
  const ids = loops.map((_, i) => (i ? fresh() : t.id));
  const put = loops.map((l, i) => ({ ...written(t, [l]), id: ids[i]!, ...(i ? { at: beside(nodes, t.node, "front", i, loops.length) } : {}) }));
  return { change: { put }, at: [{ id: ids[last[0]]!, loop: 0, point: last[1] }], ids };
}

const kind = (id: PointKind, name: string, key: string, glyph: string): PointAct => ({
  id, name, key, glyph,
  enabled: (targets, at) => at.some((p) => { const q = pointIn(targets, p); return !!q && (id === "corner" ? !!(q.in || q.out) : kindOf(q) !== id); }),
  run: (_, targets, at) => ({ change: each(targets, at, (t, refs) => convert(t.loops, refs, id)), at: [...at] }),
});
export const pointActs: PointAct[] = [
  kind("corner", "Corner", "1", "M2.5 13 8 5l5.5 8M6.5 2h3v3h-3z"),
  kind("smooth", "Smooth", "2", "M2.5 13C3 6.5 5 4.5 8 4.5s5 2 5.5 8.5M6.5 3h3v3h-3z"),
  kind("symmetric", "Symmetric", "3", "M3 13.5C3.5 9 5.5 7 8 7s4.5 2 5 6.5M2 5.5h12M2 4v3M14 4v3M6.5 4h3v3h-3z"),
  {
    id: "round", name: "Round the corner", key: "4", glyph: "M3 13V8a5 5 0 0 1 5-5h5M3 5.5V3h2.5",
    amount: { name: "Radius", value: 8, min: 0.1, max: 10_000 },
    enabled: (targets, at) => at.some((p) => { const l = targets.find((t) => t.id === p.id)?.loops[p.loop]; return !!l?.points[p.point] && !isEnd(l, p.point) && kindOf(l.points[p.point]!) === "corner"; }),
    async run(_, targets, at, { engine, by = 8 }) {
      const put: VectorNode[] = [];
      for (const t of targets) {
        const only = refsOf(t.id, at).map(([i, k]): [number, number] => [i, k]);
        if (!only.length) continue;
        const got = readOutline((await engine.outline({ do: "round", a: writeOutline(t.loops), by, only })).d);
        if (got?.length) put.push(written(t, got));
      }
      return put.length ? { change: { put }, at: [] } : null;
    },
  },
  { id: "join", name: "Join two ends", key: "mod+J", glyph: "M2 11.5 6 8M14 4.5 10 8M6.5 6.5h3v3h-3z", enabled: (targets, at) => !!endsToJoin(targets, at), run: (_, targets, at) => join(targets, at) },
  {
    id: "average", name: "Bring together", key: "mod+alt+J", glyph: "M8 2v3M8 14v-3M2 8h3M14 8h-3M6.5 6.5h3v3h-3z",
    enabled: (_, at) => at.length > 1,
    run(_, targets, at) {
      const to = middleOf(at.map((p) => spot(pointIn(targets, p)!)));
      return { change: each(targets, at, (t, refs) => gather(t.loops, refs, to)), at: [...at] };
    },
  },
  {
    id: "cut", name: "Cut the path here", key: "5", glyph: "M2 12.5 6 9M14 3.5 10 7M5.5 5.5l5 5",
    enabled: (targets, at) => at.some((p) => { const l = targets.find((t) => t.id === p.id)?.loops[p.loop]; return !!l && !isEnd(l, p.point); }),
    run(nodes, targets, at, { fresh }) {
      const all = targets.flatMap((t) => cut(nodes, t, refsOf(t.id, at), fresh) ?? []);
      return all.length ? { change: together(all.map((c) => c.change)), at: all.length === 1 && at.length === 1 ? all[0]!.at : [], ids: [...new Set([...targets.map((t) => t.id), ...all.flatMap((c) => c.ids ?? [])])] } : null;
    },
  },
  {
    id: "reverse", name: "Reverse direction", key: "6", glyph: "M13 5H3.5M6 2.5 3.5 5 6 7.5M3 11h9.5M10 8.5l2.5 2.5-2.5 2.5",
    enabled: (targets, at) => loopsMeant(targets, at).length > 0,
    run: (_, targets, at) => ({
      change: together(loopsMeant(targets, at).map(({ t, which }) => change(t, reverse(t.loops, which)))),
      at: at.map((p) => ({ ...p, point: targets.find((t) => t.id === p.id)!.loops[p.loop]!.points.length - 1 - p.point })),
    }),
  },
  ...([true, false] as const).map((closed): PointAct => {
    const meant = (targets: readonly Target[], at: readonly PointAt[]) => loopsMeant(targets, at).map(({ t, which }) => ({ t, which: new Set([...which].filter((i) => t.loops[i]!.closed !== closed && t.loops[i]!.points.length > (closed ? 2 : 1))) })).filter((x) => x.which.size);
    return {
      id: closed ? "close" : "open", name: closed ? "Close the path" : "Open the path", key: "7",
      glyph: closed ? "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z" : "M5.5 3.1a5.5 5.5 0 1 0 5 0M4.5 2h2v2h-2zM9.5 2h2v2h-2z",
      enabled: (targets, at) => meant(targets, at).length > 0,
      run: (_, targets, at) => ({ change: together(meant(targets, at).map(({ t, which }) => change(t, setClosed(t.loops, which, closed)))), at: [...at] }),
    };
  }),
  {
    id: "remove", name: "Remove the point", key: "Delete", glyph: "M2 12.5C4 6 12 6 14 12.5M5.5 4h5",
    enabled: (_, at) => at.length > 0,
    run: (_, targets, at) => ({ change: each(targets, at, (t, refs) => removePoints(t.loops, refs)), at: [] }),
  },
];
