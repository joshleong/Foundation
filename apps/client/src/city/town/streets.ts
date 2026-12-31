/**
 * A town's streets as solids: a paved path with its thin kerb; a road from the town's edge to its stop, plain, with no
 * lines and no sidewalks, and the broad walk it becomes; a railway of two tracks. Where two of them meet, the corners
 * between are rounded and the kerb goes round with them, so nothing butts into anything.
 */
import { beside, deepOf, distToLine, doorstep, footways, halfOf, lineLength, meets, nearestOnLine, partOfLine, pointAlong, promenades, ROAD, spursOf, type City, type CityLand, type CityStreet, type CityStreetKind, type Pt, type Spur } from "@foundation/protocol";
import { parasol, type Glow } from "./pieces";
import { block, clamp, MAT, rod, type Solid, type Skin } from "./kit";
import { TRAIN } from "./wheels";

type P3 = [number, number, number];
const PAVE: Skin = { mat: MAT.pave, rib: 1.2 };
const KERB: Skin = { mat: MAT.paper };
const TAR: Skin = { mat: MAT.road };
/** from the middle of the railway to the middle of each of its tracks, and half of one track's bed */
export const TRACK_AT = 1.95;
const BED = 1.5;
const GAUGE = 1.435 / 2;
/** from one sleeper to the next, metres */
const SLEEPERS = 0.85;
/** a doorstep's half */
const STEP = 0.75;

/** a rounded corner between two streets: where their edges would meet, and where the curve leaves each */
interface Corner {
  c: Pt;
  a: Pt;
  b: Pt;
}
/** one piece of ground to go by: whole streets, but for a road, which is its ways in and its walks */
export interface Ways {
  of: string;
  kind: CityStreetKind | "step" | "walk";
  line: Pt[];
  half: number;
}
export interface Streets {
  ways: Ways[];
  /** the few steps from each building's door to where people walk */
  steps: Map<string, [Pt, Pt]>;
  /** the roads in */
  spurs: Spur[];
  corners: Corner[];
  rail: boolean;
  /** its railway, a line for each track */
  tracks: Pt[][];
  /** is a point on another way than this one, or where a corner takes over its edge */
  across: (w: Ways) => (p: Pt) => boolean;
  /** is it on a road */
  driven: (p: Pt) => boolean;
}
/** how wide a road is so far from the end of its stop, from its middle: it opens into the stop and closes round */
export function roadHalf(left: number): number {
  const [thin, wide] = [ROAD.drive / 2, ROAD.stop.half];
  if (left < wide) return wide * Math.sqrt(Math.max(0, 1 - (1 - Math.max(0, left) / wide) ** 2));
  const f = Math.max(0, Math.min(1, (left - ROAD.stop.long) / 9));
  return wide + (thin - wide) * f * f * (3 - 2 * f);
}
const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** the corners where walks and paths come together: at every meeting, one between each two arms of it */
function cornersOf(ways: readonly Ways[]): Corner[] {
  const at: Array<{ p: Pt; arms: Array<{ u: Pt; half: number; long: number }> }> = [];
  const arm = (p: Pt, w: Ways, s: number, k: 1 | -1) => {
    const len = lineLength(w.line);
    const long = k > 0 ? len - s : s;
    if (long < 1.2) return;
    const q = pointAlong(w.line, s + k * Math.min(long, 1.6)).p;
    const l = far(p, q) || 1;
    let had = at.find((x) => far(x.p, p) < 0.9);
    if (!had) at.push((had = { p, arms: [] }));
    const u: Pt = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    if (!had.arms.some((x) => x.u[0] * u[0] + x.u[1] * u[1] > 0.985)) had.arms.push({ u, half: w.half, long });
  };
  ways.forEach((w, i) =>
    ways.forEach((o, j) => {
      if (j === i) return;
      if (j > i) for (const { p, s } of meets(w.line, o.line)) {
        const e = meets(o.line, w.line).find((x) => far(x.p, p) < 0.1)?.s ?? 0;
        for (const k of [1, -1] as const) {
          arm(p, w, s, k);
          arm(p, o, e, k);
        }
      }
      // an end that comes to another's side
      for (const [end, s, k] of [[w.line[0], 0, 1], [w.line[w.line.length - 1], lineLength(w.line), -1]] as Array<[Pt, number, 1 | -1]>) {
        const on = nearestOnLine(end, o.line);
        if (on.d > o.half + 0.6) continue;
        const len = lineLength(o.line);
        let t = 0;
        for (let q = 0, best = Infinity; q <= len; q += 0.25) {
          const d = far(pointAlong(o.line, q).p, on.p);
          if (d < best) [best, t] = [d, q];
        }
        arm(on.p, w, s, k);
        arm(on.p, o, t, 1);
        arm(on.p, o, t, -1);
      }
    }),
  );
  return at.flatMap(({ p, arms }) => {
    if (arms.length < 2) return [];
    const round = arms.map((x) => ({ ...x, a: Math.atan2(x.u[1], x.u[0]) })).sort((x, y) => x.a - y.a);
    return round.flatMap((x, i): Corner[] => {
      const y = round[(i + 1) % round.length];
      const turn = (y.a - x.a + Math.PI * 2) % (Math.PI * 2);
      // almost straight on, or the wide side of a bend: there is no corner
      if (turn < 0.3 || turn > 2.75) return [];
      const sin = Math.sin(turn);
      // where x's edge towards y meets y's edge towards x, along each from the middle
      const [sx, sy] = [(y.half + x.half * Math.cos(turn)) / sin, (x.half + y.half * Math.cos(turn)) / sin];
      const c: Pt = [p[0] + x.u[0] * sx - x.u[1] * x.half, p[1] + x.u[1] * sx + x.u[0] * x.half];
      const r = Math.min(2.2 / Math.tan(turn / 2), 3.4, (x.long - sx) * 0.7, (y.long - sy) * 0.7);
      if (r < 0.25) return [];
      return [{ c, a: [c[0] + x.u[0] * r, c[1] + x.u[1] * r], b: [c[0] + y.u[0] * r, c[1] + y.u[1] * r] }];
    });
  });
}
const kept = new WeakMap<City, Streets>();
/** how much of a track there is past where the middle of a train stands, metres */
const PAST = (TRAIN.cars * TRAIN.long) / 2 + 5;
export function streetsOf(c: City): Streets {
  const had = kept.get(c);
  if (had) return had;
  const lines = c.streets.filter((s) => s.line.length > 1);
  const foot = footways(lines, deepOf(c));
  const steps = new Map(c.buildings.flatMap((b) => {
    const s = b.form && b.form.kind !== "well" ? doorstep(b, foot) : null;
    return s ? [[b.id, s] as const] : [];
  }));
  const spurs = spursOf(lines, deepOf(c));
  const walked: Ways[] = [
    ...promenades(lines, deepOf(c)).map(({ street, line }) => ({ of: lines[street].id, kind: "walk" as const, line, half: ROAD.walk / 2 })),
    ...lines.flatMap((s) => (s.kind === "path" ? [{ of: s.id, kind: s.kind, line: s.line, half: halfOf(s.kind) }] : [])),
    ...[...steps].map(([of, line]) => ({ of, kind: "step" as const, line, half: STEP })),
  ];
  const ways: Ways[] = [...walked, ...spurs.map((s) => ({ of: lines[s.street].id, kind: "road" as const, line: s.line, half: ROAD.drive / 2 })), ...lines.flatMap((s) => (s.kind === "track" ? [{ of: s.id, kind: s.kind, line: s.line, half: halfOf(s.kind) }] : []))];
  const corners = cornersOf(walked);
  const seg = corners.flatMap((k) => [[k.c, k.a], [k.c, k.b]] as Pt[][]);
  const driven = (p: Pt) =>
    spurs.some((s) => {
      const len = lineLength(s.line);
      if (distToLine(p, s.line) > ROAD.stop.half + 0.1) return false;
      for (let q = 0; q <= len; q += 0.4) if (far(p, pointAlong(s.line, q).p) < Math.max(ROAD.drive / 2, roadHalf(len - q)) + 0.05) return true;
      return false;
    });
  const out: Streets = {
    ways,
    steps,
    spurs,
    corners,
    rail: lines.some((s) => s.kind === "track"),
    // each goes on past the station by the length of a train; with no station there is nothing to stop for
    tracks: (["e", "w"] as const).flatMap((side) => {
      const l = trackOf(c, side, PAST);
      return l ? [l] : [];
    }),
    across: (w) => {
      const others = walked.filter((o) => o !== w);
      return (p) => others.some((o) => distToLine(p, o.line) < o.half + 0.06) || seg.some((l) => distToLine(p, l) < 0.2) || driven(p);
    },
    driven,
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
export function pieces(line: readonly Pt[], step: number, each: (p: Pt, q: Pt, np: Pt, nq: Pt, run: number, len: number) => void) {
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
export const off = (p: Pt, n: Pt, by: number): Pt => [p[0] + n[0] * by, p[1] + n[1] * by];
/** how high a line is so far along it: a town lies flat, and a way between two rises to its bridges (between.ts) */
type Height = (s: number) => number;
const FLAT: Height = () => 0;
/** a strip of ground between two distances to the left of a line. Up on a bridge it is no longer the ground */
export function strip(m: Solid, line: readonly Pt[], from: number, to: number, z: number, skin: Skin, step: number, skip?: (p: Pt) => boolean, up: Height = FLAT) {
  pieces(line, step, (p, q, np, nq, run, len) => {
    if (skip?.(off([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], np, (from + to) / 2))) return;
    const at = (o: Pt, n: Pt, by: number, u: number) => ({ p: [...off(o, n, by), z + up(u)] as P3, n: [0, 0, 1] as P3, u, v: by, g: 1 - clamp(up(u) / 0.8) });
    m.quad(at(p, np, from, run), at(q, nq, from, run + len), at(q, nq, to, run + len), at(p, np, to, run), skin);
  });
}
/** a thin line of stone along a line, `by` to its left: it stands from z0 to z1 and holds a little shade */
export function kerb(m: Solid, line: readonly Pt[], by: number, wide: number, z0: number, z1: number, skip: (p: Pt) => boolean, up: Height = FLAT) {
  const k = Math.sign(by) || 1;
  pieces(line, 0.6, (p, q, np, nq, run, len) => {
    if (skip(off([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], np, by + (k * wide) / 2))) return;
    const [zp, zq] = [up(run), up(run + len)];
    const e = (o: Pt, n: Pt, d: number, z: number): P3 => [...off(o, n, by + k * d), z + (o === p ? zp : zq)];
    m.flat(e(p, np, 0, z0), e(q, nq, 0, z0), e(q, nq, 0, z1), e(p, np, 0, z1), [-np[0] * k, -np[1] * k, 0], KERB);
    m.flat(e(p, np, 0, z1), e(q, nq, 0, z1), e(q, nq, wide, z1), e(p, np, wide, z1), [0, 0, 1], KERB);
    m.flat(e(p, np, wide, 0), e(q, nq, wide, 0), e(q, nq, wide, z1), e(p, np, wide, z1), [np[0] * k, np[1] * k, 0], KERB);
  });
}
/** a paved way along a line, its joints square across it; its kerb stops where another comes in */
export function pave(m: Solid, w: Ways, z: number, st: Streets) {
  strip(m, w.line, -w.half, w.half, z, PAVE, 1.2, st.driven);
  const across = st.across(w);
  for (const k of [-1, 1]) kerb(m, w.line, k * w.half, 0.14, 0, z + 0.07, across);
}
/** the rounded corners between them, each with its piece of kerb */
export function layCorners(m: Solid, st: Streets) {
  for (const { c, a, b } of st.corners) {
    const at = (t: number): Pt => [0, 1].map((i) => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * c[i] + t * t * b[i]) as Pt;
    const line = Array.from({ length: 9 }, (_, i) => at(i / 8));
    if (line.some(st.driven)) continue;
    const v = (p: Pt) => ({ p: [p[0], p[1], 0.029] as P3, n: [0, 0, 1] as P3, u: p[0], v: p[1], g: 1 });
    for (let i = 1; i < line.length; i++) m.tri(v(c), v(line[i - 1]), v(line[i]), PAVE);
    // its kerb is on the side away from the corner
    const side = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0 ? 1 : -1;
    kerb(m, line, side * 0.005, 0.14, 0, 0.1, () => false);
  }
}

/** a lamp so far to the side of a point on a line (`n`: which side), leaning over it, and the light it throws; a track's is taller and lights less */
export function lampPost(m: Solid, p: Pt, n: Pt, by: number, z = 0, rail = false): Glow {
  const [foot, over] = [off(p, n, by), off(p, n, by - 1.15)];
  const h = rail ? 5.6 : 4.4;
  rod(m, [...foot, z], [...foot, z + h], 0.055, { mat: MAT.frame }, 6, 0.04);
  rod(m, [...foot, z + h - 0.05], [...over, z + h + 0.1], 0.035, { mat: MAT.frame }, 5);
  m.at(over[0], over[1], (Math.atan2(-n[0], n[1]) * 180) / Math.PI);
  block(m, 0, 0, z + h, 0.24, 0.6, 0.08, { mat: MAT.frame });
  m.at(0, 0, 0);
  return { x: over[0], y: over[1], z: z + 0.1, r: rail ? 4.4 : 5.6, k: rail ? 0.3 : 0.42 };
}
/** a road in: one plain strip that widens into its stop and closes round, a thin kerb along it, and at the stop a lamp and somewhere to sit */
export function laySpur(m: Solid, s: Spur, st: Streets): Glow[] {
  const len = lineLength(s.line);
  const z = 0.02;
  const at = (q: number, k: number): Pt => {
    const { p, dir } = pointAlong(s.line, q);
    return off(p, [dir[1], -dir[0]], k * roadHalf(len - q));
  };
  // close together where it turns round
  const qs: number[] = [];
  for (let q = 0; q < len - ROAD.stop.half; q += 1) qs.push(q);
  for (let i = 0; i <= 16; i++) qs.push(len - ROAD.stop.half * (1 - Math.sin((i / 16) * Math.PI * 0.5)));
  const v = (p: Pt, q: number, k: number) => ({ p: [p[0], p[1], z] as P3, n: [0, 0, 1] as P3, u: q, v: k, g: 1 });
  for (let i = 1; i < qs.length; i++) {
    const [q, r] = [qs[i - 1], qs[i]];
    m.quad(v(at(q, -1), q, -2), v(at(r, -1), r, -2), v(at(r, 1), r, 2), v(at(q, 1), q, 2), TAR);
  }
  const rail = (p: Pt) => st.ways.some((w) => w.kind === "track" && distToLine(p, w.line) < w.half + 0.2);
  for (const k of [-1, 1] as const) kerb(m, k > 0 ? qs.map((q) => at(q, k)) : qs.map((q) => at(q, k)), k * 0.005, 0.13, 0, 0.1, rail);
  const glows: Glow[] = [];
  const lamp = (q: number, k: number) => {
    const { p, dir } = pointAlong(s.line, q);
    const n: Pt = [dir[1] * k, -dir[0] * k];
    const by = roadHalf(len - q);
    if (rail(off(p, n, by + 0.55))) return;
    glows.push(lampPost(m, p, n, by + 0.55));
  };
  lamp(len - ROAD.stop.long * 0.62, 1);
  lamp(len - ROAD.stop.long * 0.3, -1);
  const { p, dir } = pointAlong(s.line, len - ROAD.stop.long * 0.5);
  const seat = off(p, [dir[1], -dir[0]], ROAD.stop.half + 1.2);
  if (!rail(seat)) {
    m.at(seat[0], seat[1], (Math.atan2(dir[1], dir[0]) * 180) / Math.PI);
    block(m, 0, 0, 0.3, 2.2, 0.5, 0.14, { mat: MAT.stone, tone: 1.12 });
    for (const x of [-0.8, 0.8]) block(m, x, 0, 0, 0.16, 0.42, 0.3, { mat: MAT.stone });
    m.at(0, 0, 0);
  }
  return glows;
}

/** a town's track towards a side, from so far past where its station's trains stand to the edge: one for each side, so two trains never meet, the southern for what goes east */
export function trackOf(c: Pick<City, "streets" | "buildings">, side: "e" | "w", past = 0): Pt[] | null {
  const track = c.streets.find((s) => s.kind === "track" && s.line.length > 1);
  const hall = c.buildings.find((b) => b.kind === "station");
  if (!track || !hall) return null;
  const east = track.line[0][0] < track.line[track.line.length - 1][0] ? track.line : [...track.line].reverse();
  const mine = beside(east, side === "e" ? -TRACK_AT : TRACK_AT);
  const at = nearestOnLine(hall.pos, mine).p[0];
  const all = side === "e" ? mine : [...mine].reverse();
  const len = lineLength(all);
  // how far along it the station is, told by its x, for a track runs from one side to the other
  let s = 0;
  while (s < len && (side === "e" ? pointAlong(all, s).p[0] < at : pointAlong(all, s).p[0] > at)) s += 0.25;
  const line = partOfLine(all, Math.max(0, s - past), len);
  return line.length > 1 ? line : null;
}
/** a railway: a track in from each side, side by side only where the trains stand. Where a road goes over, the rails lie flush in it */
export function layTrack(m: Solid, line: readonly Pt[], driven: (p: Pt) => boolean, up: Height = FLAT) {
  strip(m, line, -BED, BED, 0.015, TAR, 0.7, driven, up);
  for (const g of [-GAUGE, GAUGE]) {
    kerb(m, line, g, 0.1, 0.02, 0.25, driven, up);
    kerb(m, line, g, 0.1, 0.02, 0.045, (p) => !driven(p), up);
  }
  // it lies on sleepers
  const len = lineLength(line);
  const n = Math.max(1, Math.round(len / SLEEPERS));
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) * len) / n;
    const { p, dir } = pointAlong(line, s);
    if (driven(p)) continue;
    m.at(p[0], p[1], (Math.atan2(dir[1], dir[0]) * 180) / Math.PI);
    block(m, 0, 0, up(s), 0.26, 2.3, 0.12, { mat: MAT.stone, tone: 1.06 });
  }
  m.at(0, 0, 0);
}

export function layStreet(m: Solid, s: CityStreet, st: Streets): Glow[] {
  if (s.kind === "track") for (const l of st.tracks.length ? st.tracks : [-1, 1].map((k) => beside(s.line, k * TRACK_AT))) layTrack(m, l, st.driven);
  for (const w of st.ways) if (w.of === s.id && (w.kind === "walk" || w.kind === "path")) pave(m, w, 0.03, st);
  return st.spurs.flatMap((x) => (st.ways.find((w) => w.line === x.line)?.of === s.id ? laySpur(m, x, st) : []));
}

/** a yard, from when cars drove through a town and were left there: paved, a low kerb round it, and set with tables */
export function layYard(m: Solid, l: CityLand) {
  const [a, b, c, d] = l.shape;
  if (!d) return;
  const v = (p: Pt) => ({ p: [p[0], p[1], 0.025] as P3, n: [0, 0, 1] as P3, u: p[0], v: p[1], g: 1 });
  m.quad(v(a), v(b), v(c), v(d), PAVE);
  const mid: Pt = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const out = (a[0] - mid[0]) * (b[1] - a[1]) - (a[1] - mid[1]) * (b[0] - a[0]) > 0 ? 1 : -1;
  for (const line of [[a, b], [b, c], [c, d], [d, a]] as Pt[][]) kerb(m, line, out * 0.01, 0.14, 0, 0.1, () => false);
  const long = far(a, b);
  const n = Math.max(1, Math.floor(long / 6));
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    const g = i % 2 ? 0.34 : 0.66;
    const on = (x: 0 | 1) => (a[x] + (b[x] - a[x]) * f) * (1 - g) + (d[x] + (c[x] - d[x]) * f) * g;
    parasol(m, on(0), on(1), i % 3 !== 1);
  }
}

/** here and there along a path, somewhere to sit */
export function benches(solid: Solid, clear: (p: Pt, pad: number) => boolean, { line: l, half }: Ways, roll: () => number) {
  for (let next = 6 + roll() * 12; next < lineLength(l); next += 16 + roll() * 26) {
    const { p: on, dir } = pointAlong(l, next);
    const k = roll() > 0.5 ? 1 : -1;
    const p = off(on, [dir[1], -dir[0]], k * (half + 0.8));
    if (!clear(p, 0.7)) continue;
    solid.at(p[0], p[1], (Math.atan2(dir[1], dir[0]) * 180) / Math.PI);
    block(solid, 0, 0, 0.3, 1.9, 0.5, 0.14, { mat: MAT.stone, tone: 1.12 });
    for (const x of [-0.7, 0.7]) block(solid, x, 0, 0, 0.16, 0.42, 0.3, { mat: MAT.stone });
  }
}
