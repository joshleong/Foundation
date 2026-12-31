/**
 * Getting about in a town: a road is a carriageway with a sidewalk on either side, people cross it at its crossings,
 * and cars stand in the bays of a car park beside it. All of it follows from the lines the town keeps, the same for the
 * server that places a door and the client that draws a kerb.
 */
import { CITY_STREET_W, distToLine, type City, type CityLand, type CityStreet, type Pt } from "./cities.ts";

/** a road's carriageway and each of its sidewalks, metres (CITY_STREET_W.road is all three) */
export const ROAD = { drive: 5.4, walk: 1.8 };
/** from a road's middle to the middle of a sidewalk */
export const WALK_AT = ROAD.drive / 2 + ROAD.walk / 2;
/** a car's bay: across and along */
export const BAY = { w: 2.7, d: 5.4 };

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
/** the lines people walk by: a path's own, and a road's two sidewalks */
export const footways = (streets: readonly Way[]): Pt[][] =>
  streets.flatMap((s) => (s.line.length < 2 || s.kind === "track" ? [] : isRoad(s) ? [beside(s.line, WALK_AT), beside(s.line, -WALK_AT)] : [s.line]));

/** where people cross: the point in the middle of the road, and the way the road goes there */
export interface Crossing {
  p: Pt;
  dir: Pt;
}
/** a road is crossed where a path comes to it, and at least every so often; never on another road's carriageway */
export function crossingsOf(streets: readonly Way[]): Crossing[] {
  const roads = roadsOf(streets);
  const out: Crossing[] = [];
  for (const r of roads) {
    const len = lineLength(r.line);
    const at: number[] = [];
    const clear = (s: number) => {
      const { p } = pointAlong(r.line, s);
      return s > 5 && s < len - 5 && at.every((x) => Math.abs(x - s) > 9) && roads.every((o) => o === r || distToLine(p, o.line) > ROAD.drive + 3) && streets.every((o) => o.kind !== "track" || distToLine(p, o.line) > 8);
    };
    const step = 1;
    for (const s of streets) {
      if (s.kind !== "path" || s.line.length < 2) continue;
      let best = { d: Infinity, s: 0 };
      for (let q = 0; q <= len; q += step) {
        const d = distToLine(pointAlong(r.line, q).p, s.line);
        if (d < best.d) best = { d, s: q };
      }
      if (best.d < 1.2 && clear(best.s)) at.push(best.s);
    }
    for (let q = 22; q < len - 14; q += 6) if (clear(q) && at.every((x) => Math.abs(x - q) > 38)) at.push(q);
    for (const s of at) out.push(pointAlong(r.line, s));
  }
  return out;
}

export interface Bay {
  /** the middle of it, and the way a car in it faces, radians from east towards south */
  p: Pt;
  a: number;
  /** where a car turns in from the road */
  mouth: Pt;
}
/** a car park's bays, side by side along its first edge, which lies on its road */
export function baysOf(l: Pick<CityLand, "shape">): Bay[] {
  const [a, b, c] = l.shape;
  if (!a || !b || !c) return [];
  const long = dist(a, b);
  const deep = dist(b, c);
  const n = Math.floor(long / BAY.w + 0.05);
  const u: Pt = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  const v: Pt = [(c[0] - b[0]) / (deep || 1), (c[1] - b[1]) / (deep || 1)];
  return Array.from({ length: n }, (_, i) => {
    const s = (i + 0.5) * (long / n);
    const mouth: Pt = [a[0] + u[0] * s, a[1] + u[1] * s];
    return { mouth, p: [mouth[0] + (v[0] * deep) / 2, mouth[1] + (v[1] * deep) / 2], a: Math.atan2(v[1], v[0]) };
  });
}
export const parkingOf = (c: Pick<City, "lands">) => c.lands.filter((l) => l.kind === "parking");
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
