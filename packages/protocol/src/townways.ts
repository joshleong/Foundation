/**
 * Getting about in a town. It is a place for walking: a road comes in from the edge only as far as its stop, where the
 * pods that use it open their doors, and past that the same line is a broad walk (2026-12-30, Josh: "let's have them
 * stop near the edges and make the cities mostly walkable cities"). All of it follows from the lines the town keeps, the same for the
 * server that places a door and the client that draws a kerb, so a town founded with roads right through it is walked too.
 */
import { CITY_STREET_W, type City, type CityLand, type CityStreet, type Pt } from "./cities.ts";
import { TOWN_W } from "./towns.ts";

/** metres: how wide a road is, the walk it turns into, how far in its stop is, how wide and long the stop, and how far from the road's middle people walk beside it */
export const ROAD = { drive: 4, walk: 3.4, in: 27, stop: { half: 3.3, long: 9 }, beside: 4.1 };

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lineLength = (l: readonly Pt[]) => l.reduce((s, p, i) => (i ? s + dist(l[i - 1], p) : 0), 0);
/** a point so far along a line, and the way the line goes there */
export function pointAlong(l: readonly Pt[], s: number): { p: Pt; dir: Pt } {
  let run = 0;
  for (let i = 1; i < l.length; i++) {
    const d = dist(l[i - 1], l[i]);
    if (run + d >= s || i === l.length - 1) {
      const f = d ? Math.max(0, Math.min(1, (s - run) / d)) : 0;
      return { p: [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * f, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * f], dir: d ? [(l[i][0] - l[i - 1][0]) / d, (l[i][1] - l[i - 1][1]) / d] : [1, 0] };
    }
    run += d;
  }
  return { p: l[0], dir: [1, 0] };
}
/** the line that runs beside another, `by` metres to its left as it is walked (y is south) */
export function beside(l: readonly Pt[], by: number): Pt[] {
  const closed = l.length > 3 && dist(l[0], l[l.length - 1]) < 0.3;
  const at = (i: number): Pt => l[i];
  return l.map((p, i) => {
    const a = i > 0 ? at(i - 1) : closed ? at(l.length - 2) : null;
    const b = i < l.length - 1 ? at(i + 1) : closed ? at(1) : null;
    const n = (u: Pt, v: Pt): Pt => {
      const d = dist(u, v) || 1;
      return [(v[1] - u[1]) / d, -(v[0] - u[0]) / d];
    };
    const [m, o] = [a ? n(a, p) : n(p, b!), b ? n(p, b) : n(a!, p)];
    const [x, y] = [m[0] + o[0], m[1] + o[1]];
    const k = Math.max(0.5, (x * x + y * y) / 2);
    return [p[0] + (x * by) / k, p[1] + (y * by) / k];
  });
}

type Way = Pick<CityStreet, "kind" | "line">;
export const isRoad = (s: Pick<CityStreet, "kind">) => s.kind === "road";
export const roadsOf = <T extends Way>(streets: readonly T[]): T[] => streets.filter((s) => s.kind === "road" && s.line.length > 1);

/** the part of a line between two distances along it */
export function partOfLine(l: readonly Pt[], from: number, to: number): Pt[] {
  const out: Pt[] = [pointAlong(l, from).p];
  let run = 0;
  for (let i = 1; i < l.length; i++) {
    run += dist(l[i - 1], l[i]);
    if (run > from + 0.05 && run < to - 0.05) out.push(l[i]);
  }
  out.push(pointAlong(l, to).p);
  return out;
}
/** where two lines meet: the point, and how far along the first it is */
export function meets(a: readonly Pt[], b: readonly Pt[]): Array<{ p: Pt; s: number }> {
  const out: Array<{ p: Pt; s: number }> = [];
  let run = 0;
  for (let i = 1; i < a.length; i++) {
    const [p, q] = [a[i - 1], a[i]];
    const [rx, ry] = [q[0] - p[0], q[1] - p[1]];
    for (let j = 1; j < b.length; j++) {
      const [c, d] = [b[j - 1], b[j]];
      const [sx, sy] = [d[0] - c[0], d[1] - c[1]];
      const k = rx * sy - ry * sx;
      if (Math.abs(k) < 1e-9) continue;
      const t = ((c[0] - p[0]) * sy - (c[1] - p[1]) * sx) / k;
      const u = ((c[0] - p[0]) * ry - (c[1] - p[1]) * rx) / k;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) out.push({ p: [p[0] + rx * t, p[1] + ry * t], s: run + dist(p, q) * t });
    }
    run += dist(p, q);
  }
  return out;
}
/** how near a town's edge a line has to end to lead out of it. `deep` here and below: how deep its ground is (deepOf) */
export const leadsOut = ([x, y]: Pt, deep: number) => Math.min(x, y, TOWN_W - x, deep - y) < 14;

/** the road in: from the town's edge as far as its stop, where the pods that use it open their doors */
export interface Spur {
  /** its street's place in the list and which end of it this is, so a road through a town has two */
  key: string;
  street: number;
  /** from the edge in to the end of the stop */
  line: Pt[];
  /** where the town's railway goes over it, metres from the edge */
  track: number | null;
}
/** a road as it is used, in parts: the ends of it that lead out are driven, as far as their stops; the rest is a walk */
function partsOf(streets: readonly Way[], i: number, deep: number): { spurs: Spur[]; walk: Pt[] | null } {
  const { line } = streets[i];
  const len = lineLength(line);
  const ends = [leadsOut(line[0], deep), leadsOut(line[line.length - 1], deep)];
  const most = ends[0] && ends[1] ? len / 2 - 5 : len;
  const spurs: Spur[] = [];
  const cut = [0, len];
  for (const e of [0, 1]) {
    if (!ends[e]) continue;
    const l = e ? [...line].reverse() : line;
    const over = streets.flatMap((s) => (s.kind === "track" ? meets(l, s.line).map((x) => x.s) : [])).sort((a, b) => a - b)[0] ?? null;
    const long = Math.min(most, Math.max(ROAD.in, over === null || over > ROAD.in ? 0 : over + 20));
    if (long < 8) continue;
    spurs.push({ key: `${i}${e ? "b" : "a"}`, street: i, line: partOfLine(l, 0, long), track: over !== null && over < long ? over : null });
    cut[e] = e ? len - long : long;
  }
  return { spurs, walk: cut[1] - cut[0] > 2 ? partOfLine(line, cut[0], cut[1]) : null };
}
const roadParts = (streets: readonly Way[], deep: number) => streets.flatMap((s, i) => (isRoad(s) && s.line.length > 1 ? [{ i, ...partsOf(streets, i, deep) }] : []));
/** every road into a town */
export const spursOf = (streets: readonly Way[], deep: number): Spur[] => roadParts(streets, deep).flatMap((r) => r.spurs);
/** the broad walks its roads are, past their stops */
export const promenades = (streets: readonly Way[], deep: number): Array<{ street: number; line: Pt[] }> => roadParts(streets, deep).flatMap((r) => (r.walk ? [{ street: r.i, line: r.walk }] : []));
/** the lines people walk by: the paths, the walks, and the ground either side of a road in, never the road */
export function footways(streets: readonly Way[], deep: number): Pt[][] {
  const parts = roadParts(streets, deep);
  return [
    ...streets.flatMap((s) => (s.kind === "path" && s.line.length > 1 ? [s.line] : [])),
    ...parts.flatMap((r) => (r.walk ? [r.walk] : [])),
    ...parts.flatMap((r) => r.spurs).flatMap((s) => {
      const len = lineLength(s.line);
      // from the edge, or from this side of the railway
      const near = partOfLine(s.line, Math.min(len - 1, s.track === null ? 3 : s.track + 7), len);
      return [1, -1].map((k): Pt[] => [...beside(near, k * ROAD.beside), s.line[s.line.length - 1]]);
    }),
  ];
}
/** the neighbourhood a point is in */
export const quarterAt = (c: Pick<City, "lands">, p: Pt): CityLand | undefined => {
  const mid = (l: CityLand): Pt => [l.shape.reduce((s, q) => s + q[0], 0) / l.shape.length, l.shape.reduce((s, q) => s + q[1], 0) / l.shape.length];
  return c.lands
    .filter((l) => l.kind === "quarter" && l.shape.length > 2)
    .map((l) => ({ l, d: dist(mid(l), p), r: dist(mid(l), l.shape[0]) }))
    .filter((x) => x.d < x.r + 4)
    .sort((x, y) => x.d - y.d)[0]?.l;
};
export const halfOf = (kind: CityStreet["kind"]) => CITY_STREET_W[kind] / 2;
