/**
 * A town's streets as solids: a paved path with its thin kerb; a road with a sidewalk either side, a crossing where a
 * path comes to it and lamps along it; a railway of two tracks on their sleepers; a car park with its bays marked. Where
 * two meet, the kerbs of each stop at the other's carriageway.
 */
import { BAY, baysOf, crossingsOf, distToLine, doorstep, footways, halfOf, isRoad, lineLength, pointAlong, ROAD, type City, type CityLand, type CityStreet, type CityStreetKind, type Crossing, type Pt } from "@foundation/protocol";
import type { Glow } from "./forms";
import { block, MAT, rod, type Solid, type Skin } from "./kit";

type P3 = [number, number, number];
const PAVE: Skin = { mat: MAT.pave, rib: 1.2 };
const KERB: Skin = { mat: MAT.paper };
const TAR: Skin = { mat: MAT.road };
const LINE: Skin = { mat: MAT.road, tone: 2 };
/** how far a sidewalk stands above its road */
const STEP = 0.13;
/** from the middle of the railway to the middle of each of its tracks */
export const TRACK_AT = 1.95;
const GAUGE = 1.435 / 2;

export interface Streets {
  ways: Array<{ of: string; kind: CityStreetKind | "step"; line: Pt[]; half: number }>;
  /** the few steps from each building's door to where people walk */
  steps: Map<string, [Pt, Pt]>;
  crossings: Crossing[];
  rail: boolean;
  /** is a point on another street than this one */
  across: (of: string) => (p: Pt) => boolean;
  /** is it on a carriageway: any, or any but this one's */
  driven: (but?: string) => (p: Pt) => boolean;
}
const kept = new WeakMap<City, Streets>();
export function streetsOf(c: City): Streets {
  const had = kept.get(c);
  if (had) return had;
  const lines = c.streets.filter((s) => s.line.length > 1);
  const foot = footways(lines);
  const steps = new Map(c.buildings.flatMap((b) => {
    const s = b.form && b.form.kind !== "well" ? doorstep(b, foot) : null;
    return s ? [[b.id, s] as const] : [];
  }));
  const ways: Streets["ways"] = [...lines.map((s) => ({ of: s.id, kind: s.kind, line: s.line, half: halfOf(s.kind) })), ...[...steps].map(([of, line]) => ({ of, kind: "step" as const, line, half: 0.75 }))];
  const roads = lines.filter(isRoad);
  const out: Streets = {
    ways,
    steps,
    crossings: crossingsOf(lines),
    rail: lines.some((s) => s.kind === "track"),
    across: (of) => {
      const others = ways.filter((w) => w.of !== of);
      return (p) => others.some((w) => distToLine(p, w.line) < w.half + 0.1);
    },
    driven: (but) => {
      const others = roads.filter((r) => r.id !== but);
      return (p) => others.some((r) => distToLine(p, r.line) < ROAD.drive / 2 + 0.05);
    },
  };
  kept.set(c, out);
  return out;
}

/** the side of a line at each of its points: a unit to its left, mitred */
function sides(line: readonly Pt[]): Pt[] {
  const closed = line.length > 3 && Math.hypot(line[0][0] - line[line.length - 1][0], line[0][1] - line[line.length - 1][1]) < 0.3;
  return line.map((_, i) => {
    const a = line[i > 0 ? i - 1 : closed ? line.length - 2 : 0];
    const b = line[i < line.length - 1 ? i + 1 : closed ? 1 : line.length - 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
}
/** walk a line in pieces no longer than `step`: each end's point and side, and how far along it is */
function pieces(line: readonly Pt[], step: number, each: (p: Pt, q: Pt, np: Pt, nq: Pt, run: number, len: number) => void) {
  const n = sides(line);
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.ceil(len / step));
    const at = (f: number): [Pt, Pt] => [[a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], [n[i - 1][0] + (n[i][0] - n[i - 1][0]) * f, n[i - 1][1] + (n[i][1] - n[i - 1][1]) * f]];
    for (let j = 0; j < k; j++) {
      const [p, np] = at(j / k);
      const [q, nq] = at((j + 1) / k);
      each(p, q, np, nq, run + (len * j) / k, len / k);
    }
    run += len;
  }
}
const off = (p: Pt, n: Pt, by: number): Pt => [p[0] + n[0] * by, p[1] + n[1] * by];
/** a strip of ground between two distances to the left of a line */
function strip(m: Solid, line: readonly Pt[], from: number, to: number, z: number, skin: Skin, step: number, skip?: (p: Pt) => boolean) {
  pieces(line, step, (p, q, np, nq, run, len) => {
    if (skip?.(off([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], np, (from + to) / 2))) return;
    const at = (o: Pt, n: Pt, by: number, u: number) => ({ p: [...off(o, n, by), z] as P3, n: [0, 0, 1] as P3, u, v: by, g: 1 });
    m.quad(at(p, np, from, run), at(q, nq, from, run + len), at(q, nq, to, run + len), at(p, np, to, run), skin);
  });
}
/** a thin line of stone along a line, `by` to its left: it stands from z0 to z1 and holds a little shade */
function kerb(m: Solid, line: readonly Pt[], by: number, wide: number, z0: number, z1: number, skip: (p: Pt) => boolean) {
  const k = Math.sign(by) || 1;
  pieces(line, 0.6, (p, q, np, nq) => {
    if (skip(off([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], np, by + (k * wide) / 2))) return;
    const e = (o: Pt, n: Pt, d: number, z: number): P3 => [...off(o, n, by + k * d), z];
    m.flat(e(p, np, 0, z0), e(q, nq, 0, z0), e(q, nq, 0, z1), e(p, np, 0, z1), [-np[0] * k, -np[1] * k, 0], KERB);
    m.flat(e(p, np, 0, z1), e(q, nq, 0, z1), e(q, nq, wide, z1), e(p, np, wide, z1), [0, 0, 1], KERB);
    m.flat(e(p, np, wide, 0), e(q, nq, wide, 0), e(q, nq, wide, z1), e(p, np, wide, z1), [np[0] * k, np[1] * k, 0], KERB);
  });
}
/** a paved way along a line, its joints square across it; its kerb stops where another comes in */
export function pave(m: Solid, line: readonly Pt[], w: number, z: number, across: (p: Pt) => boolean, driven: (p: Pt) => boolean) {
  strip(m, line, -w / 2, w / 2, z, PAVE, 1.2, driven);
  for (const k of [-1, 1]) kerb(m, line, (k * w) / 2, 0.14, 0, z + 0.07, across);
}

/** a road: its carriageway, its two sidewalks, its lines, its crossings and its lamps */
function layRoad(m: Solid, s: CityStreet, st: Streets): Glow[] {
  const half = ROAD.drive / 2;
  const edge = half + ROAD.walk;
  const other = st.driven(s.id);
  const near = (p: Pt, by: number) => st.crossings.some((x) => Math.hypot(x.p[0] - p[0], x.p[1] - p[1]) < by);
  strip(m, s.line, -half, half, 0.02, TAR, 4);
  const comes = st.across(s.id);
  for (const k of [-1, 1]) {
    const [a, b] = k > 0 ? [half + 0.16, edge] : [-edge, -half - 0.16];
    strip(m, s.line, a, b, STEP, PAVE, 0.6, other);
    kerb(m, s.line, k * half, 0.16, 0.02, STEP + 0.02, other);
    kerb(m, s.line, k * edge, 0.1, 0, STEP + 0.03, comes);
  }
  const len = lineLength(s.line);
  const flat = (p: Pt, dir: Pt, along: number, wide: number, z = 0.03) => {
    const n: Pt = [dir[1], -dir[0]];
    const c = (u: number, v: number): P3 => [p[0] + dir[0] * u + n[0] * v, p[1] + dir[1] * u + n[1] * v, z];
    const v = (q: P3) => ({ p: q, n: [0, 0, 1] as P3, u: 0, v: 0, g: 1 });
    m.quad(v(c(-along / 2, -wide / 2)), v(c(along / 2, -wide / 2)), v(c(along / 2, wide / 2)), v(c(-along / 2, wide / 2)), LINE);
  };
  for (let q = 4; q < len - 3; q += 4.6) {
    const { p, dir } = pointAlong(s.line, q);
    if (!other(p) && !near(p, 3.4)) flat(p, dir, 2, 0.13);
  }
  for (const x of st.crossings) {
    if (distToLine(x.p, s.line) > 0.2) continue;
    for (let i = 0; i < 6; i++) flat(off(x.p, [x.dir[1], -x.dir[0]], -half + 0.45 + i * 0.9), x.dir, 2.3, 0.46);
  }
  const glows: Glow[] = [];
  let k = 1;
  for (let q = 11; q < len - 6; q += 23) {
    const { p, dir } = pointAlong(s.line, q);
    k = -k;
    const n: Pt = [dir[1] * k, -dir[0] * k];
    const [foot, over] = [off(p, n, half + 0.4), off(p, n, half - 0.8)];
    if (comes(foot) || near(p, 3)) continue;
    rod(m, [...foot, 0], [...foot, 5.2], 0.06, { mat: MAT.frame }, 6, 0.04);
    rod(m, [...foot, 5.15], [...over, 5.35], 0.035, { mat: MAT.frame }, 5);
    m.at(over[0], over[1], (Math.atan2(dir[1], dir[0]) * 180) / Math.PI);
    block(m, 0, 0, 5.24, 0.24, 0.62, 0.09, { mat: MAT.frame });
    m.at(0, 0, 0);
    glows.push({ x: over[0], y: over[1], z: 0.1, r: 6.4, k: 0.42 });
  }
  return glows;
}

function layTrack(m: Solid, s: CityStreet, st: Streets) {
  const over = st.driven();
  strip(m, s.line, -halfOf("track"), halfOf("track"), 0.02, { mat: MAT.road }, 4);
  const len = lineLength(s.line);
  for (const k of [-1, 1]) {
    for (let q = 0.4; q < len; q += 0.72) {
      const { p, dir } = pointAlong(s.line, q);
      const c = off(p, [dir[1], -dir[0]], k * TRACK_AT);
      if (over(c)) continue;
      m.at(c[0], c[1], (Math.atan2(dir[1], dir[0]) * 180) / Math.PI);
      block(m, 0, 0, 0.02, 0.26, 2.5, 0.12, { mat: MAT.stone, tone: 0.92 });
    }
    m.at(0, 0, 0);
    for (const g of [-GAUGE, GAUGE]) kerb(m, s.line, k * TRACK_AT + g, 0.09, 0.08, 0.27, () => false);
  }
}

export function layStreet(m: Solid, s: CityStreet, st: Streets): Glow[] {
  if (s.kind === "road") return layRoad(m, s, st);
  if (s.kind === "track") layTrack(m, s, st);
  else pave(m, s.line, 2 * halfOf(s.kind), 0.03, st.across(s.id), st.driven());
  return [];
}

/** a car park: its ground, its bays, and a low kerb on the three sides that are not the road's */
export function layLot(m: Solid, l: CityLand) {
  const [a, b, c, d] = l.shape;
  if (!d) return;
  const v = (p: Pt) => ({ p: [p[0], p[1], 0.025] as P3, n: [0, 0, 1] as P3, u: 0, v: 0, g: 1 });
  // over its road's sidewalk, down to the carriageway: that is where the cars go in
  const out: Pt = [a[0] - d[0], a[1] - d[1]];
  const deep = Math.hypot(out[0], out[1]) || 1;
  const back = (p: Pt, by: number): Pt => [p[0] + (out[0] / deep) * by, p[1] + (out[1] / deep) * by];
  m.quad(v(a), v(b), v(c), v(d), TAR);
  const bays = baysOf(l);
  for (let i = 0; i <= bays.length; i++) {
    const at = (f: number): Pt => [a[0] + ((b[0] - a[0]) * i) / bays.length - (out[0] / deep) * f, a[1] + ((b[1] - a[1]) * i) / bays.length - (out[1] / deep) * f];
    strip(m, [at(0.3), at(BAY.d - 0.5)], -0.06, 0.06, 0.035, LINE, 9);
  }
  for (const line of [[back(b, 0), c], [c, d], [d, back(a, 0)]] as Pt[][]) kerb(m, line, 0.01, 0.16, 0, 0.15, () => false);
}

/** here and there along a path, somewhere to sit */
export function benches(solid: Solid, clear: (p: Pt, pad: number) => boolean, l: readonly Pt[], roll: () => number) {
  for (let next = 6 + roll() * 12; next < lineLength(l); next += 16 + roll() * 26) {
    const { p: on, dir } = pointAlong(l, next);
    const k = roll() > 0.5 ? 1 : -1;
    const p = off(on, [dir[1], -dir[0]], k * 2);
    if (!clear(p, 0.7)) continue;
    solid.at(p[0], p[1], (Math.atan2(dir[1], dir[0]) * 180) / Math.PI);
    block(solid, 0, 0, 0.3, 1.9, 0.5, 0.14, { mat: MAT.stone, tone: 1.12 });
    for (const x of [-0.7, 0.7]) block(solid, x, 0, 0, 0.16, 0.42, 0.3, { mat: MAT.stone });
  }
}
