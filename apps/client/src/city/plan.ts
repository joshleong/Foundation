/**
 * A city's ground and masses, from what its citizens made (protocol cities.ts). Pure and deterministic: the same
 * entries give the same city on every screen, and both drawings (from above, draw.ts; standing in it, scene3d.ts)
 * read this one plan. A district's houses are worked out here from its planner's numbers, each block from a seed of
 * its own, so a new street or a landmark clears the lots it needs and leaves every other house where it was.
 */

import { buildingHeight, CITY_H, CITY_STREET_W, CITY_W, distToLine, inPolygon, onLand, partAt, rectAt, type City, type CityBuilding, type CityDistrict, type CityLand, type CityPartShape, type CityStreet, type Pt } from "@foundation/protocol";

export interface Mass {
  shape: CityPartShape;
  x: number;
  y: number;
  w: number;
  d: number;
  /** degrees clockwise */
  turn: number;
  z: number;
  h: number;
  /** 0 to 1: its own dice, for its roof's tone, its plant, its lit windows */
  seed: number;
  /** what it is part of: masses of one building are drawn together, lowest first */
  group: number;
  /** a citizen's landmark (its id); absent, a district's house */
  mark?: string;
  use: CityDistrict["use"] | "mark";
}
export interface Road {
  line: Pt[];
  width: number;
  kind: CityStreet["kind"] | "street";
  length: number;
}
export interface Tree {
  x: number;
  y: number;
  r: number;
  tone: number;
}
export interface CityPlan {
  id: string;
  lands: CityLand[];
  districts: CityDistrict[];
  buildings: CityBuilding[];
  masses: Mass[];
  roads: Road[];
  trees: Tree[];
  lamps: Pt[];
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const onPlate = (p: Pt) => p[0] > 0 && p[1] > 0 && p[0] < CITY_W && p[1] < CITY_H;
/** a drawn line's corners eased (Chaikin, twice): shores and roads curve as they do on the ground. One off the plate stays */
export function eased(l: readonly Pt[], closed: boolean): Pt[] {
  let p = [...l];
  for (let n = 0; n < 2 && p.length > 2 && p.length < 70; n++)
    p = p.flatMap((b, i): Pt[] => {
      if ((!closed && (i === 0 || i === p.length - 1)) || !onPlate(b)) return [b];
      const a = p[(i + p.length - 1) % p.length];
      const c = p[(i + 1) % p.length];
      return [[b[0] * 0.75 + a[0] * 0.25, b[1] * 0.75 + a[1] * 0.25], [b[0] * 0.75 + c[0] * 0.25, b[1] * 0.75 + c[1] * 0.25]];
    });
  return p;
}
interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const boundsOf = (l: readonly Pt[], pad: number): Bounds => ({ x0: Math.min(...l.map((p) => p[0])) - pad, y0: Math.min(...l.map((p) => p[1])) - pad, x1: Math.max(...l.map((p) => p[0])) + pad, y1: Math.max(...l.map((p) => p[1])) + pad });
const within = (b: Bounds, p: Pt) => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1;

/** the width of a district's own streets, by what it is */
const STREET: Record<CityDistrict["use"], number> = { homes: 9, mixed: 11, work: 14, industry: 15, garden: 7 };
export const lineLength = (l: readonly Pt[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);

/** a point `t` metres along a line, and the way it runs there */
export function along(l: readonly Pt[], t: number): { x: number; y: number; a: number } {
  let left = t;
  for (let i = 1; i < l.length; i++) {
    const dx = l[i][0] - l[i - 1][0];
    const dy = l[i][1] - l[i - 1][1];
    const len = Math.hypot(dx, dy);
    if (left <= len || i === l.length - 1) {
      const f = len ? Math.min(1, left / len) : 0;
      return { x: l[i - 1][0] + dx * f, y: l[i - 1][1] + dy * f, a: Math.atan2(dy, dx) };
    }
    left -= len;
  }
  return { x: l[0][0], y: l[0][1], a: 0 };
}

/** the whole plan at once (tests, and the 3D view) */
export function planCity(city: City): CityPlan {
  const g = planSteps(city);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** the plan a step at a time: a great city takes a tenth of a second, which a card on the grid spends in slices */
export function* planSteps(city: City): Generator<void, CityPlan> {
  const masses: Mass[] = [];
  const lands = city.lands.map((l) => (l.kind === "water" || l.width ? { ...l, shape: eased(l.shape, !l.width) } : l));
  const roads: Road[] = city.streets.map((s) => {
    const line = eased(s.line, false);
    return { line, width: CITY_STREET_W[s.kind], kind: s.kind, length: lineLength(line) };
  });
  const ways = [...roads];
  // each asked only near itself: a house a kilometre off needn't measure to a river
  const FAR = 24;
  const landBounds = lands.map((l) => boundsOf(l.shape, (l.width ?? 0) / 2 + FAR));
  const wayBounds = ways.map((w) => boundsOf(w.line, w.width / 2 + FAR));
  const landAt = (p: Pt, pad: number) => lands.some((l, i) => within(landBounds[i], p) && onLand(l, p, pad));
  const wayAt = (p: Pt, pad: number) => ways.some((w, i) => within(wayBounds[i], p) && distToLine(p, w.line) < w.width / 2 + pad);
  const trees: Tree[] = [];
  let group = 0;

  // landmarks first: they keep their ground
  const kept = city.buildings.map((b) => {
    const r = Math.max(...b.parts.map((p) => Math.hypot(p.x, p.y) + Math.hypot(p.w, p.d) / 2));
    return { b, r, feet: b.parts.map((p) => partAt(b, p).foot) };
  });
  const onMark = (p: Pt, pad: number) => kept.some((k) => Math.hypot(p[0] - k.b.pos[0], p[1] - k.b.pos[1]) < k.r + pad && k.feet.some((f) => inPolygon(p, f) || distToLine(p, [...f, f[0]]) < pad));
  for (const { b } of kept) {
    group++;
    const roll = dice(hash(b.id));
    for (const p of [...b.parts].sort((x, y) => x.z - y.z)) {
      const q = partAt(b, p);
      masses.push({ shape: p.shape, x: q.x, y: q.y, w: p.w, d: p.d, turn: q.turn, z: p.z, h: p.h, seed: roll(), group, mark: b.id, use: "mark" });
    }
  }

  const free = (p: Pt, pad: number) =>
    p[0] > 2 && p[1] > 2 && p[0] < CITY_W - 2 && p[1] < CITY_H - 2 && !landAt(p, pad) && !wayAt(p, pad) && !onMark(p, pad + 2);

  for (const [n, d] of city.districts.entries()) {
    yield;
    const before = city.districts.slice(0, n);
    const mine = (p: Pt) => inPolygon(p, d.shape) && !before.some((e) => inPolygon(p, e.shape));
    const cx = d.shape.reduce((s, p) => s + p[0], 0) / d.shape.length;
    const cy = d.shape.reduce((s, p) => s + p[1], 0) / d.shape.length;
    const reach = Math.max(...d.shape.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
    const peak = d.peak ?? [cx, cy];
    const a = (d.angle * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const world = (u: number, v: number): Pt => [cx + u * cos - v * sin, cy + u * sin + v * cos];
    const road = STREET[d.use];
    const [bw, bd] = d.block;
    const pu = bw + road;
    const pv = bd + road;
    const nu = Math.ceil(reach / pu) + 1;
    const nv = Math.ceil(reach / pv) + 1;

    // its streets: the grid's lines, kept where they run on its own open ground
    const runs = (fixed: number, vertical: boolean) => {
      let run: Pt[] = [];
      const end = () => {
        if (run.length > 1) {
          const line: Pt[] = [run[0], run[run.length - 1]];
          const length = lineLength(line);
          if (length > 24) roads.push({ line, width: road, kind: "street", length });
        }
        run = [];
      };
      for (let t = -reach - 20; t <= reach + 20; t += 6) {
        const p = vertical ? world(fixed, t) : world(t, fixed);
        if (mine(p) && !landAt(p, 2) && !onMark(p, road / 2)) run.push(p);
        else end();
      }
      end();
    };
    for (let i = -nu; i <= nu; i++) runs(i * pu + pu / 2, true);
    for (let j = -nv; j <= nv; j++) runs(j * pv + pv / 2, false);

    const rise = (p: Pt) => Math.max(0, 1 - Math.hypot(p[0] - peak[0], p[1] - peak[1]) / (reach * 1.15));
    const lot = (u: number, v: number, w: number, dd: number, roll: () => number, alongV: boolean) => {
      const at = world(u, v);
      const seed = roll();
      const skip = roll() > d.density;
      const lift = roll();
      const tall = roll();
      const foot = rectAt(at[0], at[1], w, dd, d.angle);
      if (!mine(at) || !foot.every((p) => mine(p) && free(p, 3)) || !free(at, 3)) return;
      if (skip) {
        if (d.use !== "industry") trees.push({ x: at[0], y: at[1], r: 3 + seed * 3, tone: lift });
        return;
      }
      const near = rise(at);
      const h = d.height[0] + (d.height[1] - d.height[0]) * Math.pow(near, 1.9) * (0.35 + 0.65 * lift) * (tall > 0.94 ? 1.25 : 1);
      group++;
      const base = { x: at[0], y: at[1], turn: d.angle, group, use: d.use, seed } as const;
      const small = (d.use === "homes" || d.use === "garden") && h < 13;
      if (small) return void masses.push({ ...base, shape: "gable", w: alongV ? dd : w, d: alongV ? w : dd, turn: d.angle + (alongV ? 90 : 0), z: 0, h });
      if (h < 42 || d.use === "industry") return void masses.push({ ...base, shape: "box", w, d: dd, z: 0, h });
      // a tower steps back as it climbs, more the taller it is
      const podium = Math.min(h * 0.28, 22);
      masses.push({ ...base, shape: "box", w, d: dd, z: 0, h: podium });
      const s1 = 0.62 + 0.2 * tall;
      const mid = h > 90 ? podium + (h - podium) * (0.55 + 0.2 * seed) : h;
      masses.push({ ...base, shape: seed > 0.93 ? "round" : "box", w: w * s1, d: dd * s1, z: podium, h: mid - podium });
      if (mid < h) masses.push({ ...base, shape: "box", w: w * s1 * 0.62, d: dd * s1 * 0.62, z: mid, h: h - mid });
    };

    for (let i = -nu; i <= nu; i++)
      for (let j = -nv; j <= nv; j++) {
        if (j === -nv) yield;
        const u0 = i * pu;
        const v0 = j * pv;
        if (Math.hypot(u0, v0) > reach + Math.hypot(pu, pv)) continue;
        const roll = dice(hash(`${d.id}:${i}:${j}`));
        const wide = d.use === "industry" ? 46 : d.use === "work" ? 24 : d.use === "garden" ? 20 : 15;
        const deep = d.use === "industry" ? 40 : d.use === "work" ? 21 : d.use === "garden" ? 12 : 13;
        const row = (length: number, place: (t: number, w: number) => void) => {
          let t = -length / 2;
          while (t < length / 2 - 6) {
            let w = wide * (0.72 + 0.62 * roll());
            if (length / 2 - (t + w) < wide * 0.55) w = length / 2 - t;
            place(t + w / 2, w);
            t += w;
          }
        };
        const gap = d.use === "homes" || d.use === "mixed" ? 0.35 : d.use === "garden" ? 7 : 3;
        if (bd < deep * 2 + 14) {
          // two rows, back to back
          const dd = Math.min(deep, bd / 2 - 1);
          for (const s of [-1, 1]) row(bw, (t, w) => lot(u0 + t, v0 + s * (bd / 2 - dd / 2 - 1), w - gap, dd - 0.6, roll, false));
        } else {
          // four sides round a court, the court planted
          for (const s of [-1, 1]) row(bw, (t, w) => lot(u0 + t, v0 + s * (bd / 2 - deep / 2 - 1), w - gap, deep, roll, false));
          const side = bd - 2 * deep - 4;
          for (const s of [-1, 1]) row(side, (t, w) => lot(u0 + s * (bw / 2 - deep / 2 - 1), v0 + t, deep, w - gap, roll, true));
          if (d.use !== "industry" && d.use !== "work")
            for (let k = 0; k < 5; k++) {
              const p = world(u0 + (roll() - 0.5) * (bw - 2 * deep - 10), v0 + (roll() - 0.5) * (side - 6));
              if (mine(p) && free(p, 2)) trees.push({ x: p[0], y: p[1], r: 2.4 + roll() * 2.6, tone: roll() });
            }
        }
      }
  }

  const wet = (p: Pt, pad = 0) => lands.some((l, i) => l.kind === "water" && within(landBounds[i], p) && onLand(l, p, pad));
  yield;
  // parks: a wood with clearings, thicker toward its edges
  for (const l of lands) {
    // a square drawn as a line is paving (a quay, a runway): nothing grows on it
    if (l.kind === "water" || (l.kind === "square" && l.width)) continue;
    const pad = l.width ? l.width / 2 : 0;
    const x0 = Math.max(0, Math.min(...l.shape.map((p) => p[0])) - pad);
    const x1 = Math.min(CITY_W, Math.max(...l.shape.map((p) => p[0])) + pad);
    const y0 = Math.max(0, Math.min(...l.shape.map((p) => p[1])) - pad);
    const y1 = Math.min(CITY_H, Math.max(...l.shape.map((p) => p[1])) + pad);
    const roll = dice(hash(l.id));
    const step = l.kind === "park" ? 9 : 16;
    const px = roll() * 9;
    for (let x = x0; x < x1; x += step)
      for (let y = y0; y < y1; y += step) {
        const p: Pt = [x + roll() * step, y + roll() * step];
        const keep = roll();
        const r = roll();
        const clearing = Math.sin(p[0] / 34 + px) + Math.sin(p[1] / 27 + px * 2);
        if (l.kind === "park" ? clearing > 0.7 || keep > 0.8 : keep > 0.42) continue;
        const edge = l.width ? l.width / 2 - distToLine(p, l.shape) : distToLine(p, [...l.shape, l.shape[0]]);
        if (edge < 3 || !onLand(l, p) || (l.kind === "square" && edge > 16)) continue;
        if (wet(p, 2) || wayAt(p, 2) || onMark(p, 3)) continue;
        trees.push({ x: p[0], y: p[1], r: 2.6 + r * 3.4, tone: keep });
      }
  }

  // an avenue is planted down both sides; every street is lit
  const lamps: Pt[] = [];
  for (const r of roads) {
    if (r.kind === "rail") continue;
    const every = r.kind === "street" ? 17 : 13;
    let side = 1;
    for (let t = every / 2; t < r.length; t += every) {
      const q = along(r.line, t);
      side = -side;
      const off = r.width / 2 - 0.6;
      lamps.push([q.x - Math.sin(q.a) * off * side, q.y + Math.cos(q.a) * off * side]);
      if (r.kind !== "avenue" || Math.round(t / every) % 2) continue;
      for (const s of [-1, 1]) {
        const p: Pt = [q.x - Math.sin(q.a) * (r.width / 2 + 2.4) * s + 4, q.y + Math.cos(q.a) * (r.width / 2 + 2.4) * s];
        if (!wet(p) && !onMark(p, 1)) trees.push({ x: p[0], y: p[1], r: 2.8, tone: (t * 0.37) % 1 });
      }
    }
  }
  return { id: city.id, lands, districts: city.districts, buildings: city.buildings, masses, roads, trees, lamps };
}

export const tallest = (c: City) => [...c.buildings].sort((a, b) => buildingHeight(b) - buildingHeight(a))[0];
