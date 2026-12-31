/**
 * The points of an outline and what a person does to them, apart from the screen: loops in, loops out, in whatever space
 * they are given in. A loop that an edit doesn't touch comes back as the same object.
 *
 * A leg is named by the point it leaves: leg k goes from point k to the next one. On a straight leg `t` is how far along
 * it is; on a curve it is the curve's own.
 */
import { through, type VectorAnchor, type VectorLoop, type VectorMatrix } from "@foundation/protocol";

export type Pt = [number, number];
/** a point of an outline: which loop, which point in it */
export type Ref = readonly [loop: number, point: number];
export type Cubic = [Pt, Pt, Pt, Pt];
export type PointKind = "corner" | "smooth" | "symmetric";
export interface LegPlace {
  loop: number;
  leg: number;
  t: number;
  at: Pt;
  /** how far it is from where it was asked */
  far: number;
}

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const add = (a: Pt, b: Pt, k = 1): Pt => [a[0] + b[0] * k, a[1] + b[1] * k];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0];
const long = (a: Pt) => Math.hypot(a[0], a[1]);
const unit = (a: Pt): Pt => {
  const l = long(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l] : [0, 0];
};
const mix = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const gap = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const spot = (p: VectorAnchor): Pt => [p.x, p.y];
const anchor = (at: Pt, hin?: Pt, hout?: Pt): VectorAnchor => ({ x: at[0], y: at[1], ...(hin ? { in: hin } : {}), ...(hout ? { out: hout } : {}) });
const swap = <T>(list: readonly T[], i: number, to: T): T[] => list.map((x, k) => (k === i ? to : x));

// ---------- reading a loop

/** the point a leg arrives at; -1 when no leg leaves point k */
export const nextOf = (l: VectorLoop, k: number) => (k + 1 < l.points.length ? k + 1 : l.closed && l.points.length > 1 ? 0 : -1);
export const prevOf = (l: VectorLoop, k: number) => (k > 0 ? k - 1 : l.closed && l.points.length > 1 ? l.points.length - 1 : -1);
export const isEnd = (l: VectorLoop | undefined, k: number) => !!l && !l.closed && (k === 0 || k === l.points.length - 1);
export function legOf(l: VectorLoop, k: number): Cubic | null {
  const [a, b] = [l.points[k], l.points[nextOf(l, k)]];
  return a && b ? [spot(a), a.out ?? spot(a), b.in ?? spot(b), spot(b)] : null;
}
export const straight = (l: VectorLoop, k: number) => !l.points[k]?.out && !l.points[nextOf(l, k)]?.in;

export function onCubic([a, b, c, d]: Cubic, t: number): Pt {
  const u = 1 - t;
  const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [p * a[0] + q * b[0] + r * c[0] + s * d[0], p * a[1] + q * b[1] + r * c[1] + s * d[1]];
}
export const onLeg = (l: VectorLoop, k: number, t: number): Pt => {
  const c = legOf(l, k)!;
  return straight(l, k) ? mix(c[0], c[3], t) : onCubic(c, t);
};
/** one curve as two that draw the same line (de Casteljau) */
export function splitCubic([a, b, c, d]: Cubic, t: number): [Cubic, Cubic] {
  const [p, q, r] = [mix(a, b, t), mix(b, c, t), mix(c, d, t)];
  const [s, u] = [mix(p, q, t), mix(q, r, t)];
  const m = mix(s, u, t);
  return [[a, p, s, m], [m, u, r, d]];
}

function nearOnCubic(c: Cubic, p: Pt): number {
  const STEPS = 24;
  let best = 0;
  let far = Infinity;
  for (let i = 0; i <= STEPS; i++) {
    const d = gap(onCubic(c, i / STEPS), p);
    if (d < far) [best, far] = [i / STEPS, d];
  }
  let [lo, hi] = [Math.max(0, best - 1 / STEPS), Math.min(1, best + 1 / STEPS)];
  for (let i = 0; i < 40; i++) {
    const [a, b] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3];
    if (gap(onCubic(c, a), p) < gap(onCubic(c, b), p)) hi = b;
    else lo = a;
  }
  return (lo + hi) / 2;
}
/** the nearest place on an outline, no further than `reach` */
export function nearestOn(loops: readonly VectorLoop[], p: Pt, reach = Infinity): LegPlace | null {
  let best: LegPlace | null = null;
  let most = reach;
  for (const [loop, l] of loops.entries())
    for (let leg = 0; leg < l.points.length; leg++) {
      const c = legOf(l, leg);
      if (!c) continue;
      // a curve never leaves the box of its four points
      if (Math.min(c[0][0], c[1][0], c[2][0], c[3][0]) - most > p[0] || Math.max(c[0][0], c[1][0], c[2][0], c[3][0]) + most < p[0] || Math.min(c[0][1], c[1][1], c[2][1], c[3][1]) - most > p[1] || Math.max(c[0][1], c[1][1], c[2][1], c[3][1]) + most < p[1]) continue;
      const way = sub(c[3], c[0]);
      const t = straight(l, leg) ? Math.min(1, Math.max(0, dot(sub(p, c[0]), way) / (dot(way, way) || 1))) : nearOnCubic(c, p);
      const at = onLeg(l, leg, t);
      const far = gap(at, p);
      if (best ? far < most : far <= most) [best, most] = [{ loop, leg, t, at, far }, far];
    }
  return best;
}

const lined = (p: VectorAnchor) => {
  if (!p.in || !p.out) return false;
  const [a, b] = [sub(p.in, spot(p)), sub(p.out, spot(p))];
  return dot(a, b) < 0 && Math.abs(cross(a, b)) < 0.02 * long(a) * long(b);
};
export const kindOf = (p: VectorAnchor): PointKind => (!lined(p) ? "corner" : Math.abs(gap(p.in!, spot(p)) - gap(p.out!, spot(p))) < 0.01 * gap(p.in!, spot(p)) + 1e-6 ? "symmetric" : "smooth");

/** every loop, carried through a matrix */
export function moved(loops: readonly VectorLoop[], m: VectorMatrix): VectorLoop[] {
  const to = (p: Pt) => through(m, p[0], p[1]);
  return loops.map((l) => ({ ...l, points: l.points.map((p) => anchor(to(spot(p)), p.in && to(p.in), p.out && to(p.out))) }));
}

/** the pointer kept to an eighth of a turn about `from` */
export function eighths(from: Pt, to: Pt): Pt {
  const turn = Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) / (Math.PI / 4)) * (Math.PI / 4);
  const way: Pt = [Math.cos(turn), Math.sin(turn)];
  return add(from, way, dot(sub(to, from), way));
}

// ---------- points

/** each named point as `to` makes it */
export function eachPoint(loops: readonly VectorLoop[], refs: readonly Ref[], to: (p: VectorAnchor, l: VectorLoop, k: number) => VectorAnchor): VectorLoop[] {
  const by = new Map<number, Set<number>>();
  for (const [i, k] of refs) by.set(i, (by.get(i) ?? new Set()).add(k));
  return loops.map((l, i) => {
    const mine = by.get(i);
    return mine ? { ...l, points: l.points.map((p, k) => (mine.has(k) ? to(p, l, k) : p)) } : l;
  });
}
const shifted = (p: VectorAnchor, d: Pt): VectorAnchor => anchor(add(spot(p), d), p.in && add(p.in, d), p.out && add(p.out, d));
export const movePoints = (loops: readonly VectorLoop[], refs: readonly Ref[], dx: number, dy: number) => eachPoint(loops, refs, (p) => shifted(p, [dx, dy]));

/** a handle pulled to `to`. A smooth point stays smooth, its other handle keeping its length, unless it is broken */
export function pullHandle(p: VectorAnchor, side: "in" | "out", to: Pt, broken = false): VectorAnchor {
  const other = side === "in" ? "out" : "in";
  const next: VectorAnchor = { ...p, [side]: to };
  const way = unit(sub(to, spot(p)));
  if (!broken && lined(p) && (way[0] || way[1])) next[other] = add(spot(p), way, -gap(p[other]!, spot(p)));
  // a handle put back in its point is gone
  if (gap(to, spot(p)) < 1e-6) delete next[side];
  return next;
}
export const moveHandle = (loops: readonly VectorLoop[], at: Ref, side: "in" | "out", to: Pt, broken = false) => eachPoint(loops, [at], (p) => pullHandle(p, side, to, broken));

/** a loop's point as another kind. The handles it has say which way it goes; without any, the points beside it do */
export function pointAs(l: VectorLoop, k: number, kind: PointKind): VectorAnchor {
  const p = l.points[k]!;
  const at = spot(p);
  if (kind === "corner") return anchor(at);
  const [a, b] = [l.points[prevOf(l, k)], l.points[nextOf(l, k)]];
  let before = p.in ? gap(p.in, at) : a ? gap(spot(a), at) / 3 : 0;
  let after = p.out ? gap(p.out, at) : b ? gap(spot(b), at) / 3 : 0;
  if (kind === "symmetric") before = after = before && after ? (before + after) / 2 : before + after;
  const [hin, hout] = [p.in && unit(sub(at, p.in)), p.out && unit(sub(p.out, at))];
  let way = hin && hout ? unit(add(hin, hout)) : (hout ?? hin ?? [0, 0]);
  if (!way[0] && !way[1]) way = unit(sub(b ? spot(b) : at, a ? spot(a) : at));
  return anchor(at, a && before ? add(at, way, -before) : undefined, b && after ? add(at, way, after) : undefined);
}
export const convert = (loops: readonly VectorLoop[], refs: readonly Ref[], kind: PointKind) => eachPoint(loops, refs, (_, l, k) => pointAs(l, k, kind));
/** a corner made smooth, anything with a handle made a corner */
export const toggle = (loops: readonly VectorLoop[], at: Ref) => eachPoint(loops, [at], (p, l, k) => pointAs(l, k, p.in || p.out ? "corner" : "smooth"));

/** a point put on a leg; the line keeps its shape */
export function addPoint(loops: readonly VectorLoop[], at: Pick<LegPlace, "loop" | "leg" | "t">): { loops: VectorLoop[]; at: Ref } {
  const l = loops[at.loop]!;
  const n = nextOf(l, at.leg);
  const points = [...l.points];
  if (straight(l, at.leg)) points.splice(at.leg + 1, 0, anchor(onLeg(l, at.leg, at.t)));
  else {
    const [a, b] = splitCubic(legOf(l, at.leg)!, at.t);
    points[at.leg] = { ...points[at.leg]!, out: a[1] };
    points[n] = { ...points[n]!, in: b[2] };
    points.splice(at.leg + 1, 0, anchor(a[3], a[2], b[1]));
  }
  return { loops: swap(loops, at.loop, { ...l, points }), at: [at.loop, at.leg + 1] };
}

/** points taken away: the line between the ones left is fitted to where it went. A loop with one point left is gone */
export function removePoints(loops: readonly VectorLoop[], refs: readonly Ref[]): VectorLoop[] {
  return loops.flatMap((l, i): VectorLoop[] => {
    const gone = new Set(refs.filter((r) => r[0] === i).map((r) => r[1]));
    if (!gone.size) return [l];
    const left = l.points.map((_, k) => k).filter((k) => !gone.has(k));
    if (left.length < 2) return [];
    const points = left.map((k) => ({ ...l.points[k]! }));
    left.forEach((from, x) => {
      const y = x + 1 < left.length ? x + 1 : l.closed ? 0 : -1;
      if (y < 0 || nextOf(l, from) === left[y]) return;
      const legs = walk(l, from, left[y]!);
      delete points[x]!.out;
      delete points[y]!.in;
      if (legs.every((k) => straight(l, k))) return;
      const [first, last] = [legOf(l, legs[0]!)!, legOf(l, legs[legs.length - 1]!)!];
      const leaves = unit(sub([first[1], first[2], first[3]].find((q) => gap(q, first[0]) > 1e-6) ?? first[3], first[0]));
      const arrives = unit(sub([last[2], last[1], last[0]].find((q) => gap(q, last[3]) > 1e-6) ?? last[0], last[3]));
      const c = bestCubic(drawn(l, from, left[y]!, 16), leaves, arrives).curve;
      points[x]!.out = c[1];
      points[y]!.in = c[2];
    });
    if (!l.closed) {
      delete points[0]!.in;
      delete points[points.length - 1]!.out;
    }
    return [{ ...l, points }];
  });
}
/** the legs from one point to another, going forward */
function walk(l: VectorLoop, from: number, to: number): number[] {
  const out: number[] = [];
  for (let k = from; k !== to && k >= 0 && out.length <= l.points.length; k = nextOf(l, k)) out.push(k);
  return out;
}
/** places along the line from one point to another */
const drawn = (l: VectorLoop, from: number, to: number, each: number): Pt[] => [...walk(l, from, to).flatMap((k) => Array.from({ length: each }, (_, s) => onLeg(l, k, s / each))), spot(l.points[to]!)];

/** the named points brought to one place, their handles with them */
export const gather = (loops: readonly VectorLoop[], refs: readonly Ref[], to: Pt) => eachPoint(loops, refs, (p) => shifted(p, sub(to, spot(p))));
export const middleOf = (pts: readonly Pt[]): Pt => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

// ---------- legs

/**
 * A leg pulled at `t` by dx, dy. A curve bends so the place that was pressed follows the pointer, the nearer handle
 * giving more; a smooth point at either end stays smooth. A straight leg goes along whole.
 */
export function bendLeg(loops: readonly VectorLoop[], loop: number, leg: number, t: number, dx: number, dy: number): VectorLoop[] {
  const l = loops[loop]!;
  const n = nextOf(l, leg);
  if (straight(l, leg)) return movePoints(loops, [[loop, leg], [loop, n]], dx, dy);
  const at = Math.min(0.95, Math.max(0.05, t));
  const share = at <= 1 / 6 ? 0 : at <= 0.5 ? ((6 * at - 1) / 2) ** 3 / 2 : at <= 5 / 6 ? (1 - ((6 * (1 - at) - 1) / 2) ** 3) / 2 + 0.5 : 1;
  const [a, b] = [(1 - share) / (3 * at * (1 - at) ** 2), share / (3 * at * at * (1 - at))];
  const c = legOf(l, leg)!;
  const points = [...l.points];
  points[leg] = pullHandle({ ...points[leg]!, out: c[1] }, "out", add(c[1], [dx, dy], a));
  points[n] = pullHandle({ ...points[n]!, in: c[2] }, "in", add(c[2], [dx, dy], b));
  return swap(loops, loop, { ...l, points });
}

// ---------- loops

export const reversed = (l: VectorLoop): VectorLoop => ({ ...l, points: [...l.points].reverse().map((p) => anchor(spot(p), p.out, p.in)) });
export const reverse = (loops: readonly VectorLoop[], which: ReadonlySet<number>) => loops.map((l, i) => (which.has(i) ? reversed(l) : l));
/** ends nearer than this are one point */
const TOUCH = 0.01;
export function setClosed(loops: readonly VectorLoop[], which: ReadonlySet<number>, closed: boolean): VectorLoop[] {
  return loops.map((l, i) => {
    if (!which.has(i) || l.closed === closed || l.points.length < 2) return l;
    const [a, b] = [l.points[0]!, l.points[l.points.length - 1]!];
    if (closed && l.points.length > 2 && gap(spot(a), spot(b)) < TOUCH) return { closed, points: [anchor(spot(a), b.in, a.out), ...l.points.slice(1, -1)] };
    return { ...l, closed };
  });
}

/** two open ends as one line: of one loop, it closes; of two, the first carries on along the second. Answers where they met */
export function joinEnds(loops: readonly VectorLoop[], a: Ref, b: Ref): { loops: VectorLoop[]; at: Ref[] } | null {
  const [p, q] = [loops[a[0]], loops[b[0]]];
  if (!p || !q || !isEnd(p, a[1]) || !isEnd(q, b[1])) return null;
  if (a[0] === b[0]) {
    if (a[1] === b[1]) return null;
    const next = setClosed(loops, new Set([a[0]]), true);
    return { loops: next, at: next[a[0]]!.points.length < p.points.length ? [[a[0], 0]] : [[a[0], 0], [a[0], p.points.length - 1]] };
  }
  const [from, to] = [a[1] === 0 ? reversed(p) : p, b[1] === 0 ? q : reversed(q)];
  const [end, start] = [from.points[from.points.length - 1]!, to.points[0]!];
  const touch = gap(spot(end), spot(start)) < TOUCH;
  const seam = touch ? [anchor(spot(end), end.in, start.out)] : [anchor(spot(end), end.in), anchor(spot(start), undefined, start.out)];
  const points = [...from.points.slice(0, -1), ...seam, ...to.points.slice(1)];
  const loop = b[0] < a[0] ? a[0] - 1 : a[0];
  const k = from.points.length - 1;
  return { loops: loops.map((l, i) => (i === a[0] ? { points, closed: false } : l)).filter((_, i) => i !== b[0]), at: seam.map((_, i) => [loop, k + i]) };
}

/** cut at a point: a closed loop opens there, an open one becomes two (the second right after the first). null at an end */
export function cutAt(loops: readonly VectorLoop[], [i, k]: Ref): VectorLoop[] | null {
  const l = loops[i];
  const p = l?.points[k];
  if (!l || !p || isEnd(l, k)) return null;
  const [start, end] = [anchor(spot(p), undefined, p.out), anchor(spot(p), p.in)];
  if (l.closed) return swap(loops, i, { closed: false, points: [start, ...l.points.slice(k + 1), ...l.points.slice(0, k), end] });
  return [...loops.slice(0, i), { closed: false, points: [...l.points.slice(0, k), end] }, { closed: false, points: [start, ...l.points.slice(k + 1)] }, ...loops.slice(i + 1)];
}

const flat = (l: VectorLoop): Pt[] => l.points.flatMap((p, k) => (nextOf(l, k) < 0 || straight(l, k) ? [spot(p)] : Array.from({ length: 12 }, (_, s) => onLeg(l, k, s / 12))));
const areaOf = (pts: readonly Pt[]) => Math.abs(pts.reduce((s, p, i) => s + cross(p, pts[(i + 1) % pts.length]!), 0)) / 2;
export const areaIn = (l: VectorLoop) => areaOf(flat(l));
const holds = (pts: readonly Pt[], p: Pt) => {
  let odd = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = [pts[i]!, pts[j]!];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
};
/** an outline read with the even-odd rule, as its separate pieces: each an outer edge with its own holes. Slivers under `least` are left out */
export function islands(loops: readonly VectorLoop[], least = 0): VectorLoop[][] {
  const all = loops.map((l) => ({ l, pts: flat(l) })).map((x) => ({ ...x, area: areaOf(x.pts) })).filter((x) => x.area > least).sort((a, b) => b.area - a.area);
  const out: Array<{ pts: Pt[]; loops: VectorLoop[] }> = [];
  all.forEach((x, i) => {
    // most of its points, not one: loops that touch share some
    const round = all.slice(0, i).filter((y) => x.pts.filter((p) => holds(y.pts, p)).length > x.pts.length / 2);
    if (round.length % 2 === 0) out.push({ pts: x.pts, loops: [x.l] });
    else out.find((o) => o.pts === round[round.length - 1]!.pts)?.loops.push(x.l);
  });
  return out.map((o) => o.loops);
}

// ---------- a curve fitted to a line of points (P. J. Schneider, "An Algorithm for Automatically Fitting Digitized Curves", 1990)

const alongOf = (pts: readonly Pt[]): number[] => {
  const u = [0];
  for (let i = 1; i < pts.length; i++) u.push(u[i - 1]! + gap(pts[i]!, pts[i - 1]!));
  const all = u[u.length - 1]! || 1;
  return u.map((v) => v / all);
};
/** the curve with these ends and directions that lies nearest the points, each at its own `u` */
function nearestCubic(pts: readonly Pt[], u: readonly number[], t1: Pt, t2: Pt): Cubic {
  const [a, d] = [pts[0]!, pts[pts.length - 1]!];
  let [c00, c01, c11, x0, x1] = [0, 0, 0, 0, 0];
  pts.forEach((p, i) => {
    const t = u[i]!;
    const v = 1 - t;
    const [b0, b1, b2, b3] = [v * v * v, 3 * v * v * t, 3 * v * t * t, t * t * t];
    const [p1, p2]: [Pt, Pt] = [[t1[0] * b1, t1[1] * b1], [t2[0] * b2, t2[1] * b2]];
    const rest: Pt = [p[0] - a[0] * (b0 + b1) - d[0] * (b2 + b3), p[1] - a[1] * (b0 + b1) - d[1] * (b2 + b3)];
    c00 += dot(p1, p1);
    c01 += dot(p1, p2);
    c11 += dot(p2, p2);
    x0 += dot(p1, rest);
    x1 += dot(p2, rest);
  });
  const det = c00 * c11 - c01 * c01;
  const span = gap(a, d);
  let [l, r] = Math.abs(det) > 1e-12 ? [(x0 * c11 - x1 * c01) / det, (c00 * x1 - c01 * x0) / det] : [0, 0];
  if (!(l > 1e-6 * span) || !(r > 1e-6 * span)) l = r = span / 3;
  return [a, add(a, t1, l), add(d, t2, r), d];
}
/** a point's `u` moved to where the curve comes nearest it (one Newton step) */
function closerU(c: Cubic, p: Pt, u: number): number {
  const v = 1 - u;
  const [d0, d1, d2] = [sub(c[1], c[0]), sub(c[2], c[1]), sub(c[3], c[2])];
  const off = sub(onCubic(c, u), p);
  const once: Pt = [3 * (v * v * d0[0] + 2 * v * u * d1[0] + u * u * d2[0]), 3 * (v * v * d0[1] + 2 * v * u * d1[1] + u * u * d2[1])];
  const twice: Pt = [6 * (v * (d1[0] - d0[0]) + u * (d2[0] - d1[0])), 6 * (v * (d1[1] - d0[1]) + u * (d2[1] - d1[1]))];
  const below = dot(once, once) + dot(off, twice);
  return Math.abs(below) < 1e-12 ? u : Math.min(1, Math.max(0, u - dot(off, once) / below));
}
interface Fitted {
  curve: Cubic;
  far: number;
  /** the point it is furthest from */
  at: number;
}
function bestCubic(pts: readonly Pt[], t1: Pt, t2: Pt, enough = 0): Fitted {
  let u = alongOf(pts);
  let best: Fitted | null = null;
  for (let i = 0; i < 12; i++) {
    const curve = nearestCubic(pts, u, t1, t2);
    let [far, at] = [0, pts.length >> 1];
    for (let k = 0; k < pts.length; k++) {
      const d = gap(onCubic(curve, u[k]!), pts[k]!);
      if (d > far) [far, at] = [d, k];
    }
    if (!best || far < best.far) best = { curve, far, at };
    // far off, no amount of sliding makes one curve do
    if (far <= enough || (enough && far > enough * 6)) break;
    u = u.map((v, k) => closerU(curve, pts[k]!, v));
  }
  return best!;
}
/** which way a line sets off from `i`, read a little way along so a shaking hand doesn't say it */
function heading(pts: readonly Pt[], i: number, step: 1 | -1, reach: number): Pt {
  let k = i;
  while (pts[k + step] && gap(pts[k]!, pts[i]!) < reach) k += step;
  return unit(sub(pts[k]!, pts[i]!));
}
const SHARP = Math.PI / 3.2;
/** how far a line turns between arriving (looking back) and leaving */
const turnOf = (back: Pt, on: Pt) => Math.acos(Math.min(1, Math.max(-1, -dot(back, on))));

/** a drawn line as few curves as keep within `off` of it. `from` and `to` are the ways it must leave its start and look back from its end */
export function fitLine(line: readonly Pt[], off: number, ends: { from?: Pt; to?: Pt; closed?: boolean } = {}): VectorLoop {
  const pts: Pt[] = [];
  for (const p of line) if (!pts.length || gap(p, pts[pts.length - 1]!) > off * 0.1) pts.push([...p]);
  if (pts.length > 1) pts[pts.length - 1] = [...line[line.length - 1]!];
  if (pts.length < 2) return { closed: false, points: pts.map((p) => anchor(p)) };
  const closed = !!ends.closed && pts.length > 3;
  if (closed) pts.push([...pts[0]!]);
  const reach = off * 5;
  const end = pts.length - 1;
  // a sharp turn is a corner: the curves on either side are fitted apart
  const turns = pts.map((_, i) => ({ i, turn: i === 0 || i === end ? 0 : turnOf(heading(pts, i, -1, reach), heading(pts, i, 1, reach)) })).filter((x) => x.turn > SHARP);
  const corners = turns.filter((x) => gap(pts[x.i]!, pts[0]!) > off && gap(pts[x.i]!, pts[end]!) > off && !turns.some((y) => (y.turn > x.turn || (y.turn === x.turn && y.i < x.i)) && gap(pts[x.i]!, pts[y.i]!) < reach)).map((x) => x.i);
  return fitted(pts, corners, off, { ...ends, closed });
}
/** curves through a line, sharp at the named places and nowhere else. A closed one ends on its first point */
function fitted(pts: readonly Pt[], corners: readonly number[], off: number, ends: { from?: Pt; to?: Pt; closed?: boolean }): VectorLoop {
  const { closed = false } = ends;
  const end = pts.length - 1;
  let [first, close] = [ends.from ?? heading(pts, 0, 1, off * 2), ends.to ?? heading(pts, end, -1, off * 2)];
  if (closed && turnOf(close, first) < SHARP) {
    first = unit(sub(first, close));
    close = [-first[0], -first[1]];
  }
  const points: VectorAnchor[] = [anchor(pts[0]!)];
  const stops = [0, ...corners, end];
  for (let i = 0; i + 1 < stops.length; i++) {
    const run = pts.slice(stops[i]!, stops[i + 1]! + 1);
    const curves: Cubic[] = [];
    const fit = (a: number, b: number, t1: Pt, t2: Pt) => {
      if (b - a === 1) {
        const third = gap(run[a]!, run[b]!) / 3;
        return void curves.push([run[a]!, add(run[a]!, t1, third), add(run[b]!, t2, third), run[b]!]);
      }
      const got = bestCubic(run.slice(a, b + 1), t1, t2, off);
      if (got.far <= off) return void curves.push(got.curve);
      const mid = a + Math.min(b - a - 1, Math.max(1, got.at));
      const [back, on] = [heading(run, mid, -1, off * 2), heading(run, mid, 1, off * 2)];
      const both = unit(sub(back, on));
      const way = both[0] || both[1] ? both : back;
      fit(a, mid, t1, way);
      fit(mid, b, [-way[0], -way[1]], t2);
    };
    fit(0, run.length - 1, i === 0 ? first : heading(run, 0, 1, off * 2), i + 2 === stops.length ? close : heading(run, run.length - 1, -1, off * 2));
    const base = unit(sub(run[run.length - 1]!, run[0]!));
    // a straight stretch between two corners is a straight leg
    if (curves.length === 1 && run.every((p) => Math.abs(cross(sub(p, run[0]!), base)) < off * 0.75)) points.push(anchor(run[run.length - 1]!));
    else
      for (const c of curves) {
        points[points.length - 1]!.out = c[1];
        points.push(anchor(c[3], c[2]));
      }
  }
  if (!closed) return { closed, points };
  const over = points.pop()!;
  if (over.in) points[0]!.in = over.in;
  return { closed, points };
}

/** past this a point is a corner that simplifying keeps */
const KEPT = (35 * Math.PI) / 180;
/** the same line with as few points as keep within `off` of it. Corners stay; a loop that has no point to spare comes back as it is */
export function simpler(loops: readonly VectorLoop[], off: number): VectorLoop[] {
  return loops.map((l) => {
    if (l.points.length < 3) return l;
    const sharp = l.points.flatMap((p, k) => {
      const [before, after] = [legOf(l, prevOf(l, k)), legOf(l, k)];
      if (!before || !after) return [];
      const back = unit(sub([before[2], before[1], before[0]].find((q) => gap(q, spot(p)) > 1e-6) ?? before[0], spot(p)));
      const on = unit(sub([after[1], after[2], after[3]].find((q) => gap(q, spot(p)) > 1e-6) ?? after[3], spot(p)));
      return turnOf(back, on) > KEPT ? [k] : [];
    });
    // a closed loop is read from a corner, so its seam is one
    const n = l.points.length;
    const start = l.closed ? (sharp[0] ?? 0) : 0;
    const turned: VectorLoop = l.closed ? { closed: true, points: [...l.points.slice(start), ...l.points.slice(0, start)] } : l;
    const pts: Pt[] = [];
    const corners: number[] = [];
    for (let k = 0; k < n; k++) {
      if (k && sharp.includes((k + start) % n)) corners.push(pts.length);
      if (nextOf(turned, k) < 0) pts.push(spot(turned.points[k]!));
      else for (let s = 0; s < 12; s++) pts.push(onLeg(turned, k, s / 12));
    }
    if (l.closed) pts.push([...pts[0]!]);
    const got = fitted(pts, corners, off, { closed: l.closed });
    return got.points.length < n && got.points.length > 1 ? got : l;
  });
}

/** the place part of the way along a line */
function part(line: readonly Pt[], share: number): Pt {
  const u = alongOf(line);
  const i = Math.max(1, u.findIndex((v) => v >= share));
  return mix(line[i - 1]!, line[i]!, (share - u[i - 1]!) / (u[i]! - u[i - 1]! || 1));
}
/** points that stand on each other as one */
function merged(points: readonly VectorAnchor[], closed: boolean): VectorAnchor[] {
  const out: VectorAnchor[] = [];
  for (const p of points) {
    const was = out[out.length - 1];
    if (was && gap(spot(was), spot(p)) < 1e-3) out[out.length - 1] = anchor(spot(was), was.in, p.out);
    else out.push(p);
  }
  if (closed && out.length > 2 && gap(spot(out[0]!), spot(out[out.length - 1]!)) < 1e-3) {
    const over = out.pop()!;
    out[0] = anchor(spot(out[0]!), over.in, out[0]!.out);
  }
  return out;
}
/**
 * A stretch of an outline drawn again: a line that starts and ends within `reach` of one loop takes the place of what
 * lies between. Of a closed loop's two ways round, the one the line runs along. null when it isn't near the outline
 */
export function redraw(loops: readonly VectorLoop[], line: readonly Pt[], off: number, reach: number): VectorLoop[] | null {
  if (line.length < 3) return null;
  const a = nearestOn(loops, line[0]!, reach);
  const b = a && nearestOn([loops[a.loop]!], line[line.length - 1]!, reach);
  if (!a || !b || gap(a.at, b.at) < reach) return null;
  const after = b.leg > a.leg || (b.leg === a.leg && b.t >= a.t);
  const [near, far] = after ? [a, b] : [b, a];
  // both places become points, the later first so the earlier keeps its leg
  const cut = addPoint(loops, { ...far, loop: a.loop });
  const l = addPoint(cut.loops, { loop: a.loop, leg: near.leg, t: near.leg === far.leg ? near.t / (far.t || 1) : near.t }).loops[a.loop]!;
  const [i, j] = [near.leg + 1, far.leg + 2];
  const forward: Pt[] = after ? [...line] : [...line].reverse();
  const back = [...forward].reverse();
  const apart = (p: readonly Pt[], q: readonly Pt[]) => [0.25, 0.5, 0.75].reduce((s, v) => s + gap(part(p, v), part(q, v)), 0);
  const round = l.closed && apart(drawn(l, j, i, 8), back) < apart(drawn(l, i, j, 8), forward);
  const [from, to, way] = round ? [j, i, back] : [i, j, forward];
  const [p, q] = [l.points[from]!, l.points[to]!];
  way[0] = spot(p);
  way[way.length - 1] = spot(q);
  // it leaves and arrives the way the outline goes there, where it nearly does
  const along = (said: Pt | undefined, own: Pt) => (said && dot(said, own) > 0.75 ? said : undefined);
  const [prev, next] = [prevOf(l, from), nextOf(l, to)];
  const came = prev < 0 ? undefined : unit(sub(spot(p), p.in ?? spot(l.points[prev]!)));
  const goes = next < 0 ? undefined : unit(sub(spot(q), q.out ?? spot(l.points[next]!)));
  const fresh = fitLine(way, off, { from: along(came, heading(way, 0, 1, off * 4)), to: along(goes, heading(way, way.length - 1, -1, off * 4)) }).points;
  const mid = [anchor(spot(p), p.in, fresh[0]!.out), ...fresh.slice(1, -1), anchor(spot(q), fresh[fresh.length - 1]!.in, q.out)];
  const points = round ? [...mid, ...walk(l, next, from).map((k) => l.points[k]!)] : [...l.points.slice(0, from), ...mid, ...l.points.slice(to + 1)];
  return swap(loops, a.loop, { ...l, points: merged(points, l.closed) });
}

// ---------- a line that passes gently through points (J. D. Hobby, "Smooth, Easy to Compute Interpolating Splines", 1986)

export interface CurvePoint {
  at: Pt;
  corner?: boolean;
}
/** handles for one run of points between corners; its ends curve as a circle would */
function hobby(pts: readonly Pt[]): Array<[Pt, Pt]> {
  const n = pts.length - 1;
  const way = pts.slice(1).map((p, i) => sub(p, pts[i]!));
  const d = way.map((v) => long(v) || 1e-6);
  const psi = pts.map((_, i) => (i === 0 || i === n ? 0 : Math.atan2(cross(way[i - 1]!, way[i]!), dot(way[i - 1]!, way[i]!))));
  // three unknowns a row, solved down and back
  const rows = pts.map((_, i): [number, number, number, number] => {
    if (i === 0) return [0, 1, 1, -psi[1]!];
    if (i === n) return [1, 1, 0, 0];
    const [a, b] = [1 / d[i - 1]!, 1 / d[i]!];
    return [a, 2 * a + 2 * b, b, -2 * a * psi[i]! - b * psi[i + 1]!];
  });
  for (let i = 1; i <= n; i++) {
    const k = rows[i]![0] / rows[i - 1]![1];
    rows[i]![1] -= k * rows[i - 1]![2];
    rows[i]![3] -= k * rows[i - 1]![3];
  }
  const theta: number[] = [];
  for (let i = n; i >= 0; i--) theta[i] = (rows[i]![3] - (i < n ? rows[i]![2] * theta[i + 1]! : 0)) / (Math.abs(rows[i]![1]) < 1e-9 ? 1e-9 : rows[i]![1]);
  const reach = (a: number, b: number) => (2 + Math.SQRT2 * (Math.sin(a) - Math.sin(b) / 16) * (Math.sin(b) - Math.sin(a) / 16) * (Math.cos(a) - Math.cos(b))) / (3 * (1 + 0.5 * (Math.sqrt(5) - 1) * Math.cos(a) + 0.5 * (3 - Math.sqrt(5)) * Math.cos(b)));
  const turn = (v: Pt, a: number): Pt => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
  return way.map((v, i) => {
    const [a, b] = [theta[i]!, -psi[i + 1]! - theta[i + 1]!];
    return [add(pts[i]!, turn(v, a), reach(a, b)), add(pts[i + 1]!, turn(v, -b), -reach(b, a))];
  });
}
/** how far past a closed line's seam it is read, so both sides of it agree */
const OVER = 8;
export function curveThrough(points: readonly CurvePoint[], closed: boolean): VectorLoop {
  const n = points.length;
  const out = points.map((p) => anchor(p.at));
  if (n < 3) return { closed, points: out };
  const place = (i: number) => points[((i % n) + n) % n]!.at;
  const put = (from: number, handles: ReadonlyArray<[Pt, Pt]>) =>
    handles.forEach(([a, b], i) => {
      out[(from + i) % n]!.out = a;
      out[(from + i + 1) % n]!.in = b;
    });
  const corners = points.flatMap((p, i) => (p.corner ? [i] : []));
  if (closed && !corners.length) {
    put(0, hobby(Array.from({ length: n + 1 + OVER * 2 }, (_, i) => place(i - OVER))).slice(OVER, OVER + n));
    return { closed, points: out };
  }
  const stops = closed ? [...corners, corners[0]! + n] : [...new Set([0, ...corners, n - 1])];
  for (let i = 0; i + 1 < stops.length; i++) {
    const [a, b] = [stops[i]!, stops[i + 1]!];
    // two corners side by side: a straight leg
    if (b - a > 1) put(a, hobby(Array.from({ length: b - a + 1 }, (_, k) => place(a + k))));
  }
  return { closed, points: out };
}
